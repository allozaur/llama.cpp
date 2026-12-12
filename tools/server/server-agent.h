#pragma once

#include "server-common.h"
#include "server-http.h"
#include "server-mcp.h"

#include <atomic>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <vector>

//
// server_agent: a coding agent as the loop behind Llama Chat, in place of the app's own (EXPERIMENTAL)
//
// `--agent pi` runs Pi (https://pi.dev), one `pi --mode rpc` child per conversation, with this server as its model
// provider. A page cannot start a process, so the server does, and relays the child's JSONL over HTTP as it is:
//
//   GET  /agent/sessions/:id/events      every record the child writes, as NDJSON. it starts the session's child when
//                                        there is none: ?cwd= is its folder, ?model= its model and ?ephemeral=1 keeps
//                                        the agent from storing the session. ?replay=1 starts nothing: it follows
//                                        the run in progress from its first record, e.g. after a page reload
//   POST /agent/sessions/:id/command     one record for the child, written as it is
//   GET  /agent/sessions                 the agent's stored sessions, newest first: {"sessions": [{id, cwd, created,
//                                        modified, size, title}]}, Pi's own and those `pi` ran in a terminal
//   GET  /agent/sessions/:id             a stored session's file, in the agent's own format
//   DELETE /agent/sessions/:id           stops the session's child and deletes its file
//
// a folder with project files Pi loads only once trusted (`.pi/settings.json`, `.agents/skills`, ...) and no saved
// decision gets a 409 {"trust": {"folder"}} from /events; ?trust=yes|no answers for this child, always|never saves
// the answer in Pi's trust.json
//
// the app knows the agent's protocol; the server only knows how to start it.
//

struct server_agent_session {
    std::shared_ptr<server_mcp_stdio> proc;
    std::string cwd;
    bool     ephemeral = false;
    uint64_t used      = 0;              // when it was last asked for, guarded by the agent's mutex
    std::atomic<uint64_t> listener{0};   // the latest /events request; an older one ends
    std::atomic<bool>     listening{false};

    // what the child wrote since the run started, for a listener that comes back
    std::mutex read_mutex; // one listener reads the child at a time
    std::mutex log_mutex;
    std::vector<std::string> log;
    size_t log_bytes = 0;
    bool   log_lost  = false;

    size_t record(std::string line); // returns the log's size, the place of the next line
    void answered(const std::string & dialog_id);
};

class server_agent {
public:
    // false when the agent is not one the server can start
    static bool is_known(const std::string & name);

    // base_url: where the agent reaches this server
    server_agent(const std::string & name, const std::string & base_url);
    ~server_agent();

    // the agent's entry in the GET /tools listing, e.g. {"display_name":"Pi","tool":"pi","type":"agent"}
    json to_json() const;

    server_http_context::handler_t handle_events;
    server_http_context::handler_t handle_command;
    server_http_context::handler_t handle_list;
    server_http_context::handler_t handle_read;
    server_http_context::handler_t handle_delete;

private:
    std::string name;
    std::string base_url;
    std::string extension_path; // the agent-side glue, a file in the user's own folder

    std::mutex mutex; // guards sessions and uses
    std::map<std::string, std::shared_ptr<server_agent_session>> sessions;
    uint64_t uses = 0;

    // the session's running child, if any
    std::shared_ptr<server_agent_session> find(const std::string & id);
    // the session's child for a new run, started when there is none
    // dir: the folder to run in, the server's own when empty; trust: the client's answer to the trust question
    std::shared_ptr<server_agent_session> start(const std::string & id, const std::string & dir, const std::string & model, bool ephemeral, const std::string & trust);
};
