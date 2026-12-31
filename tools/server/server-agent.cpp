#include "server-agent.h"
#include "server-qr.h"
#include "server-common.h"
#include "server-http.h"
#include "agent-native-sessions.h"
#include "common.h"
#include "http.h"
#include "hash/hash.h"

#include <cpp-httplib/httplib.h>
#include <algorithm>
#include <cctype>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <mutex>

#ifdef _WIN32
#include <windows.h>
#include <bcrypt.h>
#elif !defined(__ANDROID__)
#include <arpa/inet.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netinet/in.h>
#define AGENT_HAS_IFADDRS
#endif

std::string server_agent_generate_key() {
    unsigned char bytes[32];
#ifdef _WIN32
    if (BCryptGenRandom(nullptr, bytes, sizeof(bytes), BCRYPT_USE_SYSTEM_PREFERRED_RNG) != 0) {
#else
    if (!std::ifstream("/dev/urandom", std::ios::binary).read(reinterpret_cast<char *>(bytes), sizeof(bytes))) {
#endif
        throw std::runtime_error("cannot get random bytes for agent authentication");
    }
    return hash_sha256_hex(bytes, sizeof(bytes));
}

std::filesystem::path server_agent_dir() {
    return fs_get_data_directory() / "agent";
}

bool server_agent_prepare(common_params & params) {
    const bool default_tools = params.server_tools.empty();
    if (params.server_tools.size() == 1 && params.server_tools.front() == "none") {
        params.server_tools.clear();
    }
    const bool local = !params.server_connect && std::all_of(params.hostnames.begin(), params.hostnames.end(), [](const std::string & host) {
        return string_ends_with(host, ".sock") || host == "localhost" || host == "::1" || host == "[::1]" ||
               (string_starts_with(host, "127.") && host.find_first_not_of("0123456789.") == std::string::npos);
    });
    if (params.ui_mcp_proxy && !local && params.api_keys.empty() && !params.server_tools_allow_unauth) {
        SRV_ERR("%s", "MCP proxy requires --api-key on a non-loopback address, or --allow-unauthenticated-tools on a trusted network\n");
        return false;
    }
    if (params.server_agent && params.agent_key.empty()) {
        params.agent_key = server_agent_generate_key();
    }
    if (params.server_agent && default_tools) {
        params.server_tools = {"all"};
    }
    if (params.ui_mcp_proxy && !params.cors_origins_explicit) {
        SRV_WRN("%s", "MCP proxy is enabled, using localhost as default CORS origin (change via --cors-origins)\n");
        params.cors_origins = "localhost";
    }
    return true;
}

namespace {

using message = agent_native_sessions::json;
using namespace std::chrono;

bool matches(const std::string & a, const std::string & b) {
    if (a.size() != b.size()) {
        return false;
    }
    volatile unsigned diff = 0;
    for (size_t i = 0; i < a.size(); ++i) {
        diff = diff | (a[i] ^ b[i]);
    }
    return diff == 0;
}

std::string header_value(const server_http_req & req, const std::string & name) {
    for (const auto & header : req.headers) {
        auto field = header.first;
        std::transform(field.begin(), field.end(), field.begin(), [](unsigned char ch) { return std::tolower(ch); });
        if (field == name) {
            return header.second;
        }
    }
    return {};
}

// IPv4 addresses of this machine that another device can reach: each one the server listens on, or all of them
// TODO: Windows and Android list none for a wildcard, the page then offers its own address only
std::vector<std::string> network_hosts(const std::vector<std::string> & hostnames) {
    std::vector<std::string> hosts;
    const bool wildcard = std::any_of(hostnames.begin(), hostnames.end(), [](const std::string & host) {
        return host == "0.0.0.0" || host == "::" || host == "[::]";
    });
    if (!wildcard) {
        // e.g. --host 127.0.0.1,100.64.1.2: loopback, names and sockets are of no use to another device
        for (const auto & host : hostnames) {
            unsigned a, b, c, d;
            char rest;
            const bool ipv4 = std::sscanf(host.c_str(), "%u.%u.%u.%u%c", &a, &b, &c, &d, &rest) == 4 && a < 256 && b < 256 && c < 256 && d < 256;
            if (ipv4 && a != 127 && a != 0 && std::find(hosts.begin(), hosts.end(), host) == hosts.end()) {
                hosts.push_back(host);
            }
        }
        return hosts;
    }
#ifdef AGENT_HAS_IFADDRS
    struct ifaddrs * list = nullptr;
    if (getifaddrs(&list) != 0) {
        return hosts;
    }
    for (auto ifa = list; ifa; ifa = ifa->ifa_next) {
        if (!ifa->ifa_addr || ifa->ifa_addr->sa_family != AF_INET || !(ifa->ifa_flags & IFF_UP) || (ifa->ifa_flags & IFF_LOOPBACK)) {
            continue;
        }
        char buf[INET_ADDRSTRLEN];
        if (!inet_ntop(AF_INET, &reinterpret_cast<struct sockaddr_in *>(ifa->ifa_addr)->sin_addr, buf, sizeof(buf))) {
            continue;
        }
        const std::string host = buf;
        // 169.254.x.x is link-local, no other device is told to use it
        if (!string_starts_with(host, "169.254.") && std::find(hosts.begin(), hosts.end(), host) == hosts.end()) {
            hosts.push_back(host);
        }
    }
    freeifaddrs(list);
#endif
    return hosts;
}

// Sharing belongs to the desktop workspace, including sessions reached through its relay.
struct session_access {
    const std::filesystem::path path = server_agent_dir() / "session-access.json";
    std::mutex mu;
    message rules = message::object();
    std::atomic<uint64_t> revision{0};

    session_access() {
        if (std::filesystem::exists(path)) {
            rules = message::parse(std::ifstream(path));
            if (!rules.is_object()) {
                throw std::runtime_error("invalid session access settings");
            }
        }
    }

    bool allowed(const std::string & base, const std::string & id) {
        if (id.empty()) {
            return true;
        }
        std::lock_guard<std::mutex> guard(mu);
        return lookup(base, id);
    }

    bool lookup(const std::string & base, const std::string & id) const {
        auto it = rules.find(base);
        return it == rules.end() || it->value(id, true);
    }

    bool update(const message & request) {
        const auto base = request.at("environment").get<std::string>();
        const auto id = request.at("session").get<std::string>();
        if (base.size() > 4096 || id.size() != 32 || id.find_first_not_of("0123456789abcdef") != std::string::npos) {
            throw std::invalid_argument("invalid session");
        }
        std::lock_guard<std::mutex> guard(mu);
        if (request.contains("enabled")) {
            auto next = rules;
            next[base][id] = request.at("enabled").get<bool>();
            fs_write_atomic(path, next.dump(), true);
            rules.swap(next);
            ++revision;
        }
        return lookup(base, id);
    }
};

struct agent_auth {
    session_access access;
    struct environment {
        std::string name;
        std::string token;
    };
    using workspace = std::map<std::string, environment>;

    struct device {
        // Only the owner id is persisted. The local app restores credentials in memory.
        std::string workspace_owner;
        workspace environments;
        std::string id;
        std::string user_agent;
        std::string token_hash;
        int64_t created_at;
        std::atomic<int64_t> last_seen{0};
        int64_t expires_at;
        std::atomic<bool> revoked{false};

        message info() const {
            return {{"id", id}, {"user_agent", user_agent}, {"created_at", created_at},
                    {"last_seen", last_seen.load()}, {"expires_at", expires_at}};
        }
    };
    using device_ptr = std::shared_ptr<device>;
    const std::filesystem::path dir = server_agent_dir() / "devices";
    std::map<std::string, device_ptr> devices;
    const device_ptr cli = std::make_shared<device>();
    std::string key;
    std::string name;
    std::string pairing_url;
    std::string path;
    std::string prefix;
    std::string scheme;
    std::string tail;
    bool secure;
    std::vector<std::string> hostnames;
    std::mutex mu;
    bool paired = false; // status info only: a browser paired since the start
    const std::string startup = server_agent_generate_key().substr(0, 16);
    struct invitation {
        steady_clock::time_point expires;
        std::string owner;
    };
    std::map<std::string, invitation> tokens;

    agent_auth(const common_params & params, const server_http_context & http) :
        key(params.agent_key), name("llama_agent_" + std::to_string(http.port)),
        path(http.path_prefix + "/agent/"), prefix(http.path_prefix), secure(http.is_ssl), hostnames(params.hostnames) {
        if (!std::filesystem::exists(dir)) {
            return;
        }
        for (const auto & entry : std::filesystem::directory_iterator(dir)) {
            const auto file = entry.path();
            if (file.extension() != ".json" || entry.is_symlink() || !entry.is_regular_file()) {
                continue;
            }
            try {
                auto data = message::parse(std::ifstream(file));
                auto d = std::make_shared<device>();
                d->workspace_owner = data.value("workspace_owner", "");
                d->id = data.at("id").get<std::string>();
                if (d->id.size() != 32 || d->id.find_first_not_of("0123456789abcdef") != std::string::npos ||
                        file.stem() != d->id) {
                    throw std::runtime_error("invalid device id");
                }
                d->user_agent = data.at("user_agent").get<std::string>();
                d->token_hash = data.at("token_hash").get<std::string>();
                d->created_at = data.at("created_at").get<int64_t>();
                d->last_seen = data.at("last_seen").get<int64_t>();
                d->expires_at = data.at("expires_at").get<int64_t>();
                if (d->expires_at <= now()) {
                    std::filesystem::remove(file);
                } else {
                    devices.emplace(d->id, d);
                }
            } catch (const std::exception &) {
                SRV_WRN("cannot load paired device: %s\n", file.string().c_str());
            }
        }
    }

    static int64_t now() {
        return duration_cast<seconds>(system_clock::now().time_since_epoch()).count();
    }

    void save(const device & d) {
        auto data = d.info();
        data["workspace_owner"] = d.workspace_owner;
        data["token_hash"] = d.token_hash;
        fs_write_atomic(dir / (d.id + ".json"), data.dump(-1, ' ', false, message::error_handler_t::replace));
    }

    // a device credential `<id>.<secret>` from /agent/auth, held as a cookie or sent as a bearer token
    device_ptr find(const std::string & credential) {
        const auto pos = credential.find('.');
        if (pos == std::string::npos) {
            return {};
        }
        auto it = devices.find(credential.substr(0, pos));
        auto secret = credential.substr(pos + 1);
        if (it == devices.end() || it->second->expires_at <= now() ||
                !matches(it->second->token_hash, hash_sha256_hex(secret.data(), secret.size()))) {
            return {};
        }
        touch(it->second, now());
        return it->second;
    }

    device_ptr lookup(const std::string & auth, const std::string & cookies) {
        static const std::string bearer = "Bearer ";
        if (matches(auth, bearer + key)) {
            return cli;
        }
        if (string_starts_with(auth, bearer)) {
            return find(auth.substr(bearer.size()));
        }
        for (auto part : string_split<std::string>(cookies, ';')) {
            part = string_strip(part);
            if (string_starts_with(part, name + "=")) {
                return find(part.substr(name.size() + 1));
            }
        }
        return {};
    }

    device_ptr authenticate(const std::string & auth, const std::string & cookies) {
        std::lock_guard<std::mutex> lock(mu);
        return lookup(auth, cookies);
    }

    void touch(const device_ptr & d, int64_t time) {
        if (!d->revoked && time - d->last_seen >= 300) {
            d->last_seen = time;
            try {
                save(*d);
            } catch (const std::exception & e) {
                SRV_WRN("cannot update device: %s\n", e.what());
            }
        }
    }

    bool active(const device_ptr & d) {
        if (d == cli) {
            return true;
        }
        const auto time = now();
        if (!d || d->revoked || time >= d->expires_at) {
            return false;
        }
        if (time - d->last_seen >= 300) {
            std::lock_guard<std::mutex> lock(mu);
            touch(d, time);
        }
        return !d->revoked;
    }

    void revoke(device_ptr d) {
        std::filesystem::remove(dir / (d->id + ".json"));
        d->revoked = true;
        devices.erase(d->id);
    }

    // a page of another origin: it gets a token, as the browser keeps the cookie from it
    static bool cross_origin(const server_http_req & req) {
        return server_http_is_cross_origin(header_value(req, "origin"), header_value(req, "host"));
    }

    device_ptr owner_of(const device_ptr & d) {
        auto it = devices.find(d->workspace_owner);
        return it != devices.end() && it->second->expires_at > now() ? it->second : nullptr;
    }

    bool resolve(const device_ptr & d, const std::string & base, std::string & token) {
        std::lock_guard<std::mutex> lock(mu);
        auto owner = owner_of(d);
        if (!owner) {
            return false;
        }
        auto it = owner->environments.find(base);
        if (it == owner->environments.end()) {
            return false;
        }
        token = it->second.token;
        return true;
    }

    // Only the paired desktop can publish its own workspace. No arbitrary paths or headers.
    static bool publish(const server_http_req & req, const device_ptr & d) {
        if (!req.from_loopback || cross_origin(req) || d->id.empty() || !d->workspace_owner.empty() ||
                req.body.size() > 65536 || !header_value(req, "authorization").empty()) {
            return false;
        }
        const auto entries = message::parse(req.body, nullptr, false);
        if (!entries.is_array() || entries.size() > 64) {
            return false;
        }
        workspace next;
        for (const auto & entry : entries) {
            if (!entry.is_object() || !entry.contains("base") || !entry["base"].is_string() ||
                    !entry.contains("token") || !entry["token"].is_string()) {
                return false;
            }
            const auto base = entry["base"].get<std::string>();
            const auto token = entry["token"].get<std::string>();
            if ((!string_starts_with(base, "http://") && !string_starts_with(base, "https://")) ||
                    base.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._:/[]") != std::string::npos ||
                    token.size() != 97 || token[32] != '.' || token.find_first_not_of("abcdef0123456789.") != std::string::npos) {
                return false;
            }
            next.emplace(base, environment{entry.value("name", ""), token});
        }
        d->environments = std::move(next);
        return true;
    }

    std::string issue(const std::string & owner = {}) {
        const auto time = steady_clock::now();
        for (auto it = tokens.begin(); it != tokens.end();) {
            it = it->second.expires <= time ? tokens.erase(it) : std::next(it);
        }
        if (tokens.size() >= 32) {
            return {};
        }
        auto code = server_agent_generate_key().substr(0, 32);
        tokens.emplace(code, invitation{time + minutes(5), owner});
        return code;
    }

    // where another device opens the agent: each network address the server listens on
    std::vector<std::string> other_urls() const {
        std::vector<std::string> urls;
        for (const auto & host : network_hosts(hostnames)) {
            urls.push_back(scheme + host + tail);
        }
        return urls;
    }

    // the link is scheme + host + tail: separate single-use tokens let this computer and another device both pair from one banner
    void start(const std::string & scheme_, const std::string & host, const std::string & tail_, int port, bool service) {
        std::lock_guard<std::mutex> guard(mu);
        name = "llama_agent_" + std::to_string(port);
        scheme = scheme_;
        tail = tail_;
        if (service) {
            pairing_url = scheme + host + tail;
            return;
        }
        try {
            const auto others = other_urls();
            const auto local_fragment = "#agent-pair=" + issue();
            const auto other_fragment = others.empty() ? std::string() : "#agent-pair=" + issue();
            const auto text = server_agent_pairing_text(scheme + host + tail, others, local_fragment, other_fragment,
                                                        "start with --host 0.0.0.0", common_is_tty(stderr));
            fprintf(stderr, "%s", text.c_str());
        } catch (const std::exception & e) {
            SRV_ERR("pairing failed: %s\n", e.what());
        }
    }

    server_http_res_ptr handle(const server_http_req & req, const std::string & action, bool service = false) try {
        auto res = std::make_unique<server_http_res>();
        res->headers["Cache-Control"] = "no-store";
        std::lock_guard<std::mutex> lock(mu);
        message result;
        // a page of another origin authenticates with its token only
        const bool cross = !service && cross_origin(req);
        auto current = service ? cli : lookup(action == "status" && !cross ? "" : header_value(req, "authorization"),
                                              cross ? "" : header_value(req, "cookie"));
        if (action != "status" && action != "auth" && !current) {
            res->status = 401;
            result = {{"error", "Agent pairing required"}};
        } else if (action == "session-access") {
            if (!req.from_loopback || cross || !current->workspace_owner.empty() || !header_value(req, "authorization").empty()) {
                res->status = 403;
                result = {{"error", "Change session access on the workspace host"}};
            } else {
                result = {{"enabled", access.update(message::parse(req.body))}};
            }
        } else if (action == "status") {
            const bool authenticated = current != nullptr;
            paired = paired || authenticated;
            result = {{"startup", startup}, {"paired", paired}, {"authenticated", authenticated}};
            if (authenticated && req.get_param("reach") == "1") {
                result["remote_access"] = !other_urls().empty();
            }
            if (authenticated && !current->workspace_owner.empty()) {
                result["workspace"] = message::array();
                if (auto owner = owner_of(current)) {
                    for (const auto & entry : owner->environments) {
                        result["workspace"].push_back({{"base", entry.first}, {"name", entry.second.name}});
                    }
                }
            }
        } else if (action == "devices") {
            result = message::array();
            for (auto it = devices.begin(); it != devices.end();) {
                auto d = (it++)->second;
                if (d->expires_at <= now()) {
                    revoke(d);
                    continue;
                }
                auto info = d->info();
                info["current"] = d == current;
                result.push_back(std::move(info));
            }
        } else if (action == "revoke" || action == "revoke_all") {
            if (action == "revoke_all") {
                tokens.clear();
                while (!devices.empty()) {
                    revoke(devices.begin()->second);
                }
            } else {
                auto it = devices.find(req.get_param("id"));
                if (it == devices.end()) {
                    res->status = 404;
                    result = {{"error", "Unknown device"}};
                } else {
                    revoke(it->second);
                }
            }
            if (current->revoked) {
                res->headers["Set-Cookie"] = name + "=; Path=" + path + "; Max-Age=0; HttpOnly; SameSite=Strict" + (secure ? "; Secure" : "");
            }
            if (res->status == 200) {
                result = {{"revoked", true}};
            }
        } else if (action == "token") {
            const auto mode = service ? "" : req.get_param("workspace");
            if (!mode.empty() && ((mode != "sync" && mode != "pair") || !publish(req, current))) {
                res->status = 403;
                result = {{"error", "Workspace requires a local paired app"}};
            } else if (mode == "sync") {
                result = {{"workspace", true}};
            } else {
                auto token = issue(mode == "pair" ? current->id : "");
                if (token.empty()) {
                    res->status = 429;
                }
                result = {{"token", token}, {"urls", other_urls()}, {"workspace", mode == "pair"}};
                if (service) {
                    result["url"] = pairing_url;
                }
            }
        } else {
            auto it = tokens.find(req.body);
            if (it == tokens.end() || it->second.expires <= steady_clock::now()) {
                res->status = 401;
                result = {{"error", "Invalid or expired pairing code"}};
            } else {
                constexpr int lifetime = 366 * 24 * 3600;
                auto d = std::make_shared<device>();
                d->workspace_owner = it->second.owner;
                auto secret = server_agent_generate_key();
                d->id = server_agent_generate_key().substr(0, 32);
                d->user_agent = header_value(req, "user-agent");
                d->token_hash = hash_sha256_hex(secret.data(), secret.size());
                d->created_at = d->last_seen = now();
                d->expires_at = d->created_at + lifetime;
                save(*d);
                devices.emplace(d->id, d);
                const auto credential = d->id + "." + secret;
                result = {{"authenticated", true}};
                if (cross) {
                    result["token"] = credential;
                } else {
                    res->headers["Set-Cookie"] = name + "=" + credential + "; Path=" + path +
                        "; Max-Age=" + std::to_string(lifetime) + "; HttpOnly; SameSite=Strict" + (secure ? "; Secure" : "");
                }
                tokens.erase(it);
                paired = true;
            }
        }
        res->data = result.dump(-1, ' ', false, message::error_handler_t::replace);
        return res;
    } catch (const std::exception & e) {
        SRV_ERR("agent authentication failed: %s\n", e.what());
        auto res = std::make_unique<server_http_res>();
        res->status = 500;
        res->data = R"({"error":"Agent authentication failed"})";
        return res;
    }
};

// Apply the same session policy to local replies and to messages relayed from another host.
struct remote_sessions {
    session_access & access;
    const std::string base;
    bool restricted;
    uint64_t revision;
    std::map<message, std::string> pending;

    bool allowed(const std::string & id) const {
        return !restricted || access.allowed(base, id);
    }

    bool refresh(server_http_context::ws_conn & conn) {
        const auto current = access.revision.load();
        if (!restricted || revision == current) {
            return true;
        }
        revision = current;
        return conn.send(R"({"method":"session.visibility","params":{}})");
    }

    void check(const message & cmd) {
        // A client can always drop its own subscription after access is revoked.
        if (cmd.at("method") == "session.unsubscribe") {
            return;
        }
        const auto & params = cmd.value("params", message::object());
        if (!allowed(params.value("session", "")) || !allowed(params.value("parent_id", ""))) {
            throw std::invalid_argument("unknown session");
        }
    }

    void prepare(message & cmd) {
        check(cmd);
        if (!restricted || (cmd.at("method") != "session.delete" && cmd.at("method") != "session.delete_checked")) {
            return;
        }
        // The owning agent checks the entire subtree under its session lock.
        // Use a distinct method so older agents cannot ignore the restrictions.
        std::lock_guard<std::mutex> guard(access.mu);
        auto rules = access.rules.find(base);
        if (rules != access.rules.end()) {
            for (auto it = rules->begin(); it != rules->end(); ++it) {
                if (it.value() == false) {
                    cmd["method"] = "session.delete_checked";
                    cmd["params"]["protected_sessions"][it.key()] = true;
                }
            }
        }
    }

    bool send(server_http_context::ws_conn & conn, message & msg) {
        if (restricted && msg.contains("method")) {
            const auto & params = msg.at("params");
            const auto id = msg.at("method") == "session.updated" ? params.value("id", "") : params.value("session", "");
            if (!allowed(id)) {
                return true;
            }
        }
        if (restricted && msg.contains("result") && msg["result"].is_array()) {
            auto & items = msg["result"];
            items.erase(std::remove_if(items.begin(), items.end(), [&](const message & item) {
                if (!item.is_object()) {
                    return false;
                }
                if (item.contains("session") && item["session"].is_string()) {
                    return !allowed(item["session"]);
                }
                if (item.contains("parent_id") && item["parent_id"].is_string() && !allowed(item["parent_id"]) &&
                        (item.value("hidden", false) || item.value("kind", "") == "subagent")) {
                    return true;
                }
                return item.contains("id") && item["id"].is_string() && !allowed(item["id"]);
            }), items.end());
        }
        return conn.send(msg.dump(-1, ' ', false, message::error_handler_t::replace));
    }
};

struct server_agent {
    std::once_flag init;
    std::unique_ptr<agent_native_sessions> sessions;

    void start(const server_http_context & http, const common_params & params, std::shared_ptr<agent_auth> auth) {
        agent_native_params native;
        auto host = params.hostnames.front();
        if (string_ends_with(host, ".sock")) {
            native.inference_socket = host;
            host = "localhost";
        } else if (host == "0.0.0.0") {
            host = "127.0.0.1";
        } else if (host == "::" || host == "[::]" || host == "[::1]") {
            host = "::1";
        }
        native.base_url = std::string(http.is_ssl ? "https://" : "http://") +
                          common_http_format_host(host) + ":" + std::to_string(http.port) + http.path_prefix;
        if (!params.api_keys.empty()) {
            native.api_key = params.api_keys.front();
        }
        native.can_report = [auth](const std::string & child, const std::string & parent) {
            std::lock_guard<std::mutex> guard(auth->access.mu);
            return auth->access.lookup("", child) == auth->access.lookup("", parent);
        };
        native.inherit_session_access = [auth](const std::string & source, const std::string & id) {
            if (!auth->access.allowed("", source)) {
                auth->access.update({{"environment", ""}, {"session", id}, {"enabled", false}});
            }
        };
        native.tools = params.server_tools;
        native.runtime = params.server_tools_runtime;
        native.mcp_servers_config = params.mcp_servers_config;
        native.mcp_servers_json = params.mcp_servers_json;
        native.mcp_servers_user = (fs_get_config_directory() / "mcp.json").string();
        native.inference_servers = (server_agent_dir() / "inference.json").string();
        sessions = std::make_unique<agent_native_sessions>(std::move(native), (server_agent_dir() / "sessions").string());
    }

    void serve(const server_http_req & req, server_http_context::ws_conn & conn, agent_auth & auth) {
        const auto token = req.get_param("token");
        const bool cookie = token.empty() && !agent_auth::cross_origin(req);
        auto device = auth.authenticate(server_http_agent_bearer(header_value(req, "authorization"), token),
                                        cookie ? header_value(req, "cookie") : "");
        const auto base = req.get_param("environment");
        if (!auth.active(device)) {
            return;
        }
        remote_sessions view{auth.access, base, device != auth.cli && (!req.from_loopback || !device->workspace_owner.empty()), auth.access.revision.load(), {}};
        if (!base.empty()) {
            std::string credential;
            if (!auth.active(device) || !auth.resolve(device, base, credential)) {
                throw std::runtime_error("Environment is not shared with this device");
            }
            // Relay only the agent socket. Never forward the browser's cookie or its headers.
            httplib::ws::WebSocketClient host("ws" + base.substr(4) + "/agent/ws", {{"Authorization", "Bearer " + credential}});
            host.set_connection_timeout(5);
            host.set_write_timeout(5);
            host.set_read_timeout(5);
            if (!host.connect()) {
                throw std::runtime_error("Cannot connect to workspace environment");
            }
            host.set_read_timeout(std::chrono::milliseconds(2));
            std::string text;
            while (!req.should_stop() && auth.active(device)) {
                std::string current;
                if (!auth.resolve(device, base, current) || current != credential) {
                    break;
                }
                if (!view.refresh(conn)) {
                    break;
                }
                const int type = conn.read(text, 2);
                if (type == 0 || type == 2) {
                    break;
                }
                if (type == 1) {
                    auto cmd = message::parse(text);
                    const auto & id = cmd.at("id");
                    try {
                        view.prepare(cmd);
                    } catch (const std::exception &) {
                        if (!conn.send(message{{"id", id}, {"error", {{"message", "unknown session"}}}}.dump())) {
                            break;
                        }
                        continue;
                    }
                    if (cmd.at("method") == "session.delete_checked") {
                        text = cmd.dump();
                    }
                    const auto session = cmd.at("method") == "session.unsubscribe" ? "" : cmd.value("params", message::object()).value("session", "");
                    if (view.pending.size() >= 1024 || !view.pending.emplace(id, session).second || !host.send(text)) {
                        break;
                    }
                }
                const auto received = host.read(text);
                if (received == httplib::ws::Fail || received == httplib::ws::Binary) {
                    break;
                }
                if (received == httplib::ws::Text) {
                    auto reply = message::parse(text);
                    if (reply.contains("id")) {
                        auto it = view.pending.find(reply.at("id"));
                        if (it == view.pending.end()) {
                            break;
                        }
                        if (!view.allowed(it->second)) {
                            reply = {{"id", it->first}, {"error", {{"message", "unknown session"}}}};
                        }
                        view.pending.erase(it);
                    }
                    if (!view.send(conn, reply)) {
                        break;
                    }
                }
            }
            conn.close();
            return;
        }
        auto peer = sessions->connect();
        std::string input;
        while (!req.should_stop() && auth.active(device) && view.refresh(conn)) {
            message event;
            for (int i = 0; i < 64 && sessions->receive(*peer, event, 0); ++i) {
                if (!view.send(conn, event)) {
                    sessions->disconnect(*peer);
                    return;
                }
            }
            int type = conn.read(input, 20);
            if (type == -1) {
                continue;
            }
            if (type != 1 || !auth.active(device)) {
                break;
            }
            message reply = {{"id", nullptr}};
            try {
                auto cmd = message::parse(input);
                reply["id"] = cmd.at("id");
                view.prepare(cmd);
                reply["result"] = sessions->request(*peer, cmd.at("method"), cmd.value("params", message::object()));
                view.check(cmd);
            } catch (const std::exception & e) {
                reply.erase("result");
                reply["error"] = {{"message", e.what()}};
            }
            if (!view.send(conn, reply)) {
                break;
            }
        }
        sessions->disconnect(*peer);
        if (conn.is_open()) {
            conn.close();
        }
    }
};

}

std::string server_agent_pairing_text(const std::string & local, const std::vector<std::string> & others,
                                      const std::string & local_fragment, const std::string & other_fragment,
                                      const std::string & hint, bool qr) {
    constexpr size_t WIDTH = 52;
    const std::string rule = "  +" + std::string(WIDTH + 2, '-') + "+\n";
    auto row = [&](const std::string & line) { return "  | " + line + std::string(WIDTH - line.size(), ' ') + " |\n"; };
    std::string text = "\n" + rule + row("Agent pairing") + row("Each link is single use, expires in 5 minutes") + rule +
        "\n  This computer\n    - " + local + local_fragment + "\n\n  Other devices\n";
    if (others.empty()) {
        return text + "    - none: " + hint + "\n\n";
    }
    const std::string & remote_fragment = other_fragment.empty() ? local_fragment : other_fragment;
    for (const auto & url : others) {
        text += "    - " + url + remote_fragment + "\n";
    }
    const auto lines = qr ? server_qr_lines(others.front() + remote_fragment) : std::vector<std::string>();
    if (lines.empty()) {
        return text + "\n";
    }
    text += "\n  Scan with your phone to open " + others.front() + "\n\n";
    for (const auto & line : lines) {
        text += "  " + line + "\n";
    }
    return text + "\n";
}

void server_agent_register(server_http_context & http, const common_params & params) {
    auto auth = std::make_shared<agent_auth>(params, http);
    http.register_agent_service = [auth](server_http_context & service) {
        service.post("/service/agent", [auth](const server_http_req & req) { return auth->handle(req, "token", true); });
        service.del("/service/agent", [auth](const server_http_req & req) { return auth->handle(req, "revoke_all", true); });
    };
    http.agent_authorized = [auth](const std::string & header, const std::string & cookies) {
        return auth->authenticate(header, cookies) != nullptr;
    };
    http.start_pairing = [auth, &http, &params] {
        const auto it = std::find_if(params.hostnames.begin(), params.hostnames.end(), [](const std::string & host) {
            return !string_ends_with(host, ".sock");
        });
        if (it == params.hostnames.end()) {
            return;
        }
        auto host = *it;
        // a link for this machine reads localhost; other devices get the network addresses
        if (host == "0.0.0.0" || host == "::" || host == "[::]" || host == "::1" || host == "[::1]" ||
                (string_starts_with(host, "127.") && host.find_first_not_of("0123456789.") == std::string::npos)) {
            host = "localhost";
        }
        auth->start(http.is_ssl ? "https://" : "http://", common_http_format_host(host),
                    ":" + std::to_string(http.port) + http.path_prefix + "/agent", http.port, !params.service_sock.empty());
    };
    http.get("/agent/status", [auth](const server_http_req & req) { return auth->handle(req, "status"); });
    http.post("/agent/auth", [auth](const server_http_req & req) { return auth->handle(req, "auth"); });
    http.post("/agent/session-access", [auth](const server_http_req & req) { return auth->handle(req, "session-access"); });
    http.post("/agent/token", [auth](const server_http_req & req) { return auth->handle(req, "token"); });
    http.get("/agent/devices", [auth](const server_http_req & req) { return auth->handle(req, "devices"); });
    http.del("/agent/devices/:id", [auth](const server_http_req & req) { return auth->handle(req, "revoke"); });
    http.del("/agent/devices", [auth](const server_http_req & req) { return auth->handle(req, "revoke_all"); });
    auto agent = std::make_shared<server_agent>();
    http.ws("/agent/ws", [agent, auth, &http, &params](const server_http_req & req, server_http_context::ws_conn & conn) {
        try {
            std::call_once(agent->init, [&] { agent->start(http, params, auth); });
            agent->serve(req, conn, *auth);
        } catch (const std::exception & e) {
            SRV_ERR("agent session failed: %s\n", e.what());
            // tell the client why before the socket closes
            const message failure = {{"method", "agent.error"}, {"params", {{"message", e.what()}}}};
            conn.send(failure.dump(-1, ' ', false, message::error_handler_t::replace));
            conn.close();
        }
    });
}
