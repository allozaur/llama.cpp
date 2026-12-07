#pragma once

#include "server-common.h"
#include "server-http.h"

#include <filesystem>
#include <mutex>

// UI storage (--ui-storage): the Web UI's conversations, config and MCP servers kept as JSON files on disk
// the server does not interpret the documents, it only tracks a revision per conversation so
// concurrent writers (tabs, browsers) get a 409 instead of silently overwriting each other
//
// layout:
//   <dir>/conversations/<id>.json  { "rev": n, "conv": {...}, "messages": [...] }
//   <dir>/index.json               { "<id>": { "rev": n, "conv": {...} } }, rebuilt when missing
//   <dir>/config.json              { "<key>": "<value>" }, the UI's settings
//   <dir>/mcp.json                 { "mcpServers": { "<name>": {...} } }, Cursor-compatible: entries with a
//                                  "url" are the servers the UI connects to from the browser, entries with a
//                                  "command" are for llama-server (--mcp-servers-config) and kept as written
//   <dir>/records/<kind>.json      { "<id>": {...} }, groups, projects, prompts, ...
struct server_storage {
    void setup(const std::filesystem::path & dir);

    server_http_context::handler_t handle_list;          // GET    /storage/conversations
    server_http_context::handler_t handle_get;           // GET    /storage/conversations/:id
    server_http_context::handler_t handle_put;           // POST   /storage/conversations/:id
    server_http_context::handler_t handle_delete;        // DELETE /storage/conversations/:id
    server_http_context::handler_t handle_get_config;    // GET    /storage/config
    server_http_context::handler_t handle_put_config;    // POST   /storage/config
    server_http_context::handler_t handle_get_mcp;       // GET    /storage/mcp
    server_http_context::handler_t handle_put_mcp;       // POST   /storage/mcp
    server_http_context::handler_t handle_get_records;   // GET    /storage/records/:kind
    server_http_context::handler_t handle_put_records;   // POST   /storage/records/:kind

private:
    std::filesystem::path dir;
    std::mutex mtx;
    json index = json::object();

    std::filesystem::path conversation_path(const std::string & id) const;
    std::filesystem::path records_path(const std::string & kind) const;
    void load_index();
    void save_index() const;
};
