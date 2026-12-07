#include "server-storage.h"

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

// ids and record kinds come from the UI (uuids, table names), anything else could escape the storage directory
static void validate_id(const std::string & id, const char * what = "conversation id") {
    if (id.empty() || id.size() > 64) {
        throw std::invalid_argument(std::string("invalid ") + what);
    }
    for (char c : id) {
        if (!std::isalnum((unsigned char) c) && c != '-' && c != '_') {
            throw std::invalid_argument(std::string("invalid ") + what);
        }
    }
}

static server_http_res_ptr res_json(int status, const json & data) {
    auto res = std::make_unique<server_http_res>();
    res->status = status;
    res->data   = safe_json_to_str(data);
    return res;
}

fs::path server_storage::conversation_path(const std::string & id) const {
    return dir / "conversations" / fs::u8path(id + ".json");
}

fs::path server_storage::records_path(const std::string & kind) const {
    return dir / "records" / fs::u8path(kind + ".json");
}

void server_storage::load_index() {
    const fs::path index_path = dir / "index.json";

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

    index = json::object();
    for (const auto & entry : fs::directory_iterator(dir / "conversations")) {
        if (!entry.is_regular_file() || entry.path().extension() != ".json") {
            continue;
        }
        try {
            const json doc = read_json_file(entry.path());
            const std::string id = doc.at("conv").at("id").get<std::string>();
            index[id] = { { "rev", doc.value("rev", 0) }, { "conv", doc.at("conv") } };
        } catch (const std::exception & e) {
            SRV_WRN("skipping unreadable conversation %s: %s\n", entry.path().string().c_str(), e.what());
        }
    }
    save_index();
}

void server_storage::save_index() const {
    fs_write_atomic(dir / "index.json", safe_json_to_str(index));
}

void server_storage::setup(const fs::path & storage_dir) {
    dir = storage_dir;

    std::error_code ec;
    common_create_directories(dir / "conversations", ec);
    if (!ec) {
        common_create_directories(dir / "records", ec);
    }
    if (ec) {
        throw std::runtime_error("failed to create UI storage directory: " + dir.string());
    }
    load_index();

    SRV_INF("UI storage in %s (%zu conversations)\n", dir.string().c_str(), index.size());

    handle_list = [this](const server_http_req &) {
        std::lock_guard<std::mutex> lock(mtx);
        json list = json::array();
        for (const auto & [id, entry] : index.items()) {
            list.push_back(entry);
        }
        return res_json(200, list);
    };

    handle_get = [this](const server_http_req & req) {
        const std::string id = req.get_param("id");
        validate_id(id);

        std::lock_guard<std::mutex> lock(mtx);
        if (!index.contains(id)) {
            return res_json(404, { { "error", format_error_response("conversation not found", ERROR_TYPE_NOT_FOUND) } });
        }
        return res_json(200, read_json_file(conversation_path(id)));
    };

    // the body carries the revision it was based on, 0 for a new conversation
    handle_put = [this](const server_http_req & req) {
        const std::string id = req.get_param("id");
        validate_id(id);

        const json body = json::parse(req.body);
        const int  rev  = body.at("rev").get<int>();
        const json & conv     = body.at("conv");
        const json & messages = body.at("messages");
        if (!conv.is_object() || conv.value("id", "") != id || !messages.is_array()) {
            throw std::invalid_argument("expected { rev, conv, messages } with conv.id matching the path");
        }

        std::lock_guard<std::mutex> lock(mtx);
        const int current = index.contains(id) ? index[id].value("rev", 0) : 0;
        if (rev != current) {
            json error = { { "code", 409 }, { "message", "conversation was modified by another client" }, { "type", "conflict_error" } };
            return res_json(409, { { "error", error }, { "rev", current } });
        }

        const json doc = { { "rev", current + 1 }, { "conv", conv }, { "messages", messages } };
        fs_write_atomic(conversation_path(id), safe_json_to_str(doc));
        index[id] = { { "rev", current + 1 }, { "conv", conv } };
        save_index();

        return res_json(200, { { "rev", current + 1 } });
    };

    handle_delete = [this](const server_http_req & req) {
        const std::string id = req.get_param("id");
        validate_id(id);

        std::lock_guard<std::mutex> lock(mtx);
        std::error_code ec;
        fs::remove(conversation_path(id), ec);
        if (index.contains(id)) {
            index.erase(id);
            save_index();
        }
        return res_json(200, json::object());
    };

    handle_get_config = [this](const server_http_req &) {
        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = dir / "config.json";
        return res_json(200, fs::exists(path) ? read_json_file(path) : json::object());
    };

    // merges per key, so two clients changing different settings do not overwrite each other
    handle_put_config = [this](const server_http_req & req) {
        const json body = json::parse(req.body);
        const json set    = body.value("set", json::object());
        const json remove = body.value("remove", json::array());
        if (!set.is_object() || !remove.is_array()) {
            throw std::invalid_argument("expected { set: { key: value }, remove: [key] }");
        }

        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = dir / "config.json";
        json config = fs::exists(path) ? read_json_file(path) : json::object();
        for (const auto & [key, value] : set.items()) {
            if (!value.is_string()) {
                throw std::invalid_argument("config values must be strings");
            }
            config[key] = value;
        }
        for (const auto & key : remove) {
            config.erase(key.get<std::string>());
        }
        fs_write_atomic(path, safe_json_to_str(config));

        return res_json(200, config);
    };

    handle_get_mcp = [this](const server_http_req &) {
        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = dir / "mcp.json";
        json mcp = fs::exists(path) ? read_json_file(path) : json::object();
        if (!mcp.contains("mcpServers") || !mcp.at("mcpServers").is_object()) {
            mcp["mcpServers"] = json::object();
        }
        return res_json(200, mcp);
    };

    // merges per server name; other keys of the file, and servers the request does not name, are kept as written
    handle_put_mcp = [this](const server_http_req & req) {
        const json body = json::parse(req.body);
        const json set    = body.value("set", json::object());
        const json remove = body.value("remove", json::array());
        if (!set.is_object() || !remove.is_array()) {
            throw std::invalid_argument("expected { set: { name: server }, remove: [name] }");
        }
        for (const auto & [name, server] : set.items()) {
            if (!server.is_object()) {
                throw std::invalid_argument("MCP servers must be objects");
            }
        }

        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = dir / "mcp.json";
        json mcp = fs::exists(path) ? read_json_file(path) : json::object();
        if (!mcp.contains("mcpServers") || !mcp.at("mcpServers").is_object()) {
            mcp["mcpServers"] = json::object();
        }
        json & servers = mcp.at("mcpServers");
        for (const auto & [name, server] : set.items()) {
            servers[name] = server;
        }
        for (const auto & name : remove) {
            servers.erase(name.get<std::string>());
        }
        fs_write_atomic(path, safe_json_to_str(mcp));

        return res_json(200, mcp);
    };

    handle_get_records = [this](const server_http_req & req) {
        const std::string kind = req.get_param("kind");
        validate_id(kind, "record kind");

        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = records_path(kind);
        return res_json(200, fs::exists(path) ? read_json_file(path) : json::object());
    };

    // records are small and written whole, merged per id like the config
    handle_put_records = [this](const server_http_req & req) {
        const std::string kind = req.get_param("kind");
        validate_id(kind, "record kind");

        const json body = json::parse(req.body);
        const json set    = body.value("set", json::object());
        const json remove = body.value("remove", json::array());
        if (!set.is_object() || !remove.is_array()) {
            throw std::invalid_argument("expected { set: { id: record }, remove: [id] }");
        }
        for (const auto & [id, record] : set.items()) {
            if (!record.is_object() || record.value("id", "") != id) {
                throw std::invalid_argument("records must be objects whose id matches their key");
            }
        }

        std::lock_guard<std::mutex> lock(mtx);
        const fs::path path = records_path(kind);
        json records = fs::exists(path) ? read_json_file(path) : json::object();
        for (const auto & [id, record] : set.items()) {
            records[id] = record;
        }
        for (const auto & id : remove) {
            records.erase(id.get<std::string>());
        }
        fs_write_atomic(path, safe_json_to_str(records));

        return res_json(200, json::object());
    };
}
