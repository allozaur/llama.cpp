#include "server-mcp.h"
#include "server-storage.h"

#include <cstdlib>
#include <fstream>
#include <sstream>

namespace fs = std::filesystem;

static json read_json_file(const fs::path & path) {
    std::ifstream f(path, std::ios::binary);
    if (!f) {
        throw std::runtime_error("failed to open file: " + path.string());
    }
    std::stringstream ss;
    ss << f.rdbuf();
    return json::parse(ss.str());
}

// session ids come from the UI (uuids): anything else could escape the storage directory
static void validate_id(const std::string & id) {
    // index and groups are the folder's own files
    if (id.empty() || id.size() > 64 || id == "index" || id == "groups") {
        throw std::invalid_argument("invalid session id");
    }
    for (char c : id) {
        if (!std::isalnum((unsigned char) c) && c != '-' && c != '_') {
            throw std::invalid_argument("invalid session id");
        }
    }
}

static server_http_res_ptr res_json(int status, const json & data) {
    auto res = std::make_unique<server_http_res>();
    res->status = status;
    res->data   = safe_json_to_str(data);
    return res;
}

// the revision the stored copy has now goes back with the 409, so the browser can fetch it and merge
static server_http_res_ptr res_conflict(int current) {
    const json error = { { "code", 409 }, { "message", "changed by another client" }, { "type", "conflict_error" } };
    return res_json(409, { { "error", error }, { "rev", current } });
}

fs::path server_storage::session_path(const std::string & id) const {
    return dir / "sessions" / fs::u8path(id + ".json");
}

void server_storage::load_index() {
    const fs::path index_path = dir / "sessions" / "index.json";

    if (fs::exists(index_path)) {
        try {
            index = read_json_file(index_path);
            if (index.is_object()) {
                return;
            }
        } catch (const std::exception & e) {
            SRV_WRN("failed to read %s, rebuilding it: %s\n", index_path.string().c_str(), e.what());
        }
    }

    // rebuilt from the files: tombstones are lost, so a browser may upload a session deleted elsewhere again
    index = json::object();
    for (const auto & entry : fs::directory_iterator(dir / "sessions")) {
        if (!entry.is_regular_file() || entry.path().extension() != ".json" || entry.path().stem() == "index" || entry.path().stem() == "groups") {
            continue;
        }
        try {
            const json doc = read_json_file(entry.path());
            const std::string id = doc.at("session").at("id").get<std::string>();
            index[id] = { { "rev", doc.value("rev", 0) } };
        } catch (const std::exception & e) {
            SRV_WRN("skipping unreadable session %s: %s\n", entry.path().string().c_str(), e.what());
        }
    }
    save_index();
}

void server_storage::save_index() const {
    fs_write_atomic(dir / "sessions" / "index.json", safe_json_to_str(index));
}

bool server_storage::setup(const common_params & params) {
    // a router child is never reached by a browser: the router keeps the sessions
    if (!params.ui_storage || std::getenv(SERVER_ENV_ROUTER_PORT) != nullptr) {
        return false;
    }

    // the sessions are private: only behind the CSRF guard, and where nobody else on the network can read them
    const bool reachable_by_owner_only = server_listens_on_loopback_only(params.hostnames) || !params.api_keys.empty();
    if (params.cors_origins == "*" || !reachable_by_owner_only) {
        throw std::runtime_error("UI storage needs CORS other than \"*\" and a loopback address or an API key");
    }

    dir = params.ui_storage_dir.empty() ? fs_get_llama_directory() : fs::u8path(params.ui_storage_dir);

    std::error_code ec;
    common_create_directories(dir / "sessions", ec);
    if (ec) {
        throw std::runtime_error("failed to create UI storage directory: " + dir.string());
    }
#if !defined(_WIN32)
    fs::permissions(dir / "sessions", fs::perms::owner_all, fs::perm_options::replace, ec);
#endif
    load_index();

    SRV_INF("UI storage in %s (%zu sessions)\n", dir.string().c_str(), index.size());

    handle_list = [this](const server_http_req &) {
        std::lock_guard<std::mutex> lock(mtx);
        return res_json(200, index);
    };

    handle_get = [this](const server_http_req & req) {
        const std::string id = req.get_param("id");
        validate_id(id);

        std::lock_guard<std::mutex> lock(mtx);
        if (!index.contains(id) || index[id].value("deleted", false)) {
            return res_json(404, { { "error", format_error_response("session not found", ERROR_TYPE_NOT_FOUND) } });
        }
        return res_json(200, read_json_file(session_path(id)));
    };

    // the body carries the revision it was based on: 0 for a session this server never had
    handle_put = [this](const server_http_req & req) {
        const std::string id = req.get_param("id");
        validate_id(id);

        const json body = json::parse(req.body);
        const int rev = body.at("rev").get<int>();
        const json & session  = body.at("session");
        const json & messages = body.at("messages");
        if (!session.is_object() || session.value("id", "") != id || !messages.is_array()) {
            throw std::invalid_argument("expected { rev, session, messages } with session.id matching the path");
        }

        std::lock_guard<std::mutex> lock(mtx);
        const int current = index.contains(id) ? index[id].value("rev", 0) : 0;
        if (rev != current) {
            return res_conflict(current);
        }

        const json doc = { { "rev", current + 1 }, { "session", session }, { "messages", messages } };
        fs_write_atomic(session_path(id), safe_json_to_str(doc));
        index[id] = { { "rev", current + 1 } };
        save_index();

        return res_json(200, { { "rev", current + 1 } });
    };

    // a deletion based on an old revision would drop another browser's edit: it gets a 409 too
    handle_delete = [this](const server_http_req & req) {
        const std::string id = req.get_param("id");
        validate_id(id);
        const int rev = std::stoi(req.get_param("rev", "0"));

        std::lock_guard<std::mutex> lock(mtx);
        const int current = index.contains(id) ? index[id].value("rev", 0) : 0;
        if (rev != current) {
            return res_conflict(current);
        }

        std::error_code ec;
        fs::remove(session_path(id), ec);
        index[id] = { { "rev", current + 1 }, { "deleted", true } };
        save_index();

        return res_json(200, { { "rev", current + 1 } });
    };

    handle_get_groups = [this](const server_http_req &) {
        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = dir / "sessions" / "groups.json";
        return res_json(200, fs::exists(path) ? read_json_file(path) : json { { "rev", 0 }, { "groups", json::array() } });
    };

    handle_put_groups = [this](const server_http_req & req) {
        const json body = json::parse(req.body);
        const int rev = body.at("rev").get<int>();
        const json & groups = body.at("groups");
        if (!groups.is_array()) {
            throw std::invalid_argument("expected { rev, groups: [...] }");
        }

        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = dir / "sessions" / "groups.json";
        const int current = fs::exists(path) ? read_json_file(path).value("rev", 0) : 0;
        if (rev != current) {
            return res_conflict(current);
        }

        fs_write_atomic(path, safe_json_to_str({ { "rev", current + 1 }, { "groups", groups } }));
        return res_json(200, { { "rev", current + 1 } });
    };

    return true;
}

//
// server_ui_settings
//

json server_ui_settings::to_json() {
    if (path.empty()) {
        return { { "writable", false } };
    }
    std::lock_guard<std::mutex> lock(mtx);
    return { { "writable", true }, { "path", path.string() }, { "settings", fs::exists(path) ? read_json_file(path) : json(nullptr) } };
}

void server_ui_settings::setup(const common_params & params) {
    const bool reachable_by_owner_only = server_listens_on_loopback_only(params.hostnames) || !params.api_keys.empty();
    if (params.cors_origins != "*" && reachable_by_owner_only && std::getenv(SERVER_ENV_ROUTER_PORT) == nullptr) {
        try {
            path = server_user_config_dir() / "ui.json";
        } catch (const std::exception & e) {
            SRV_DBG("no user-level UI settings file: %s\n", e.what());
        }
    }

    handle_get = [this](const server_http_req &) {
        return res_json(200, to_json());
    };

    // a body that isn't a JSON object throws, which ex_wrapper turns into a 400
    handle_post = [this](const server_http_req & req) {
        if (path.empty()) {
            return res_json(403, { { "error", format_error_response("the UI settings can't be saved here", ERROR_TYPE_PERMISSION) } });
        }
        const json settings = json::parse(req.body);
        if (!settings.is_object()) {
            throw std::invalid_argument("the UI settings must be a JSON object");
        }
        {
            std::lock_guard<std::mutex> lock(mtx);
            fs::path target = path;
            std::error_code ec;
            // write through a symlink, so a file linked from elsewhere stays a link
            if (fs::is_symlink(target, ec)) {
                target = fs::canonical(target);
            }
            fs_write_atomic(target, settings.dump(2) + "\n");
        }
        return res_json(200, to_json());
    };
}
