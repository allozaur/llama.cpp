#pragma once

#include "server-common.h"
#include "server-http.h"

#include <filesystem>
#include <mutex>

// UI storage (--ui-storage): Llama Chat's sessions kept as JSON files on disk, the record every
// browser's IndexedDB syncs with. The server doesn't interpret the documents, it only keeps a
// revision per document, so a write based on an old revision gets a 409 instead of overwriting
// another browser's edit, and a tombstone per deleted session, so the deletion reaches them all.
//
// layout:
//   <dir>/sessions/<id>.json   { "rev": n, "session": {...}, "messages": [...] }
//   <dir>/sessions/index.json  { "<id>": { "rev": n, "deleted"?: true } }, rebuilt when missing
//   <dir>/sessions/groups.json { "rev": n, "groups": [...] }, the sidebar's groups
struct server_storage {
    // false when this server doesn't keep the sessions: the routes then answer 403
    bool setup(const common_params & params);

    server_http_context::handler_t handle_list;          // GET    /storage/sessions
    server_http_context::handler_t handle_get;           // GET    /storage/sessions/:id
    server_http_context::handler_t handle_put;           // POST   /storage/sessions/:id
    server_http_context::handler_t handle_delete;        // DELETE /storage/sessions/:id?rev=n
    server_http_context::handler_t handle_get_groups;    // GET    /storage/groups
    server_http_context::handler_t handle_put_groups;    // POST   /storage/groups

private:
    std::filesystem::path dir;
    std::mutex mtx;
    json index = json::object();

    std::filesystem::path session_path(const std::string & id) const;
    void load_index();
    void save_index() const;
};
