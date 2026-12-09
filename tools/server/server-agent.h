#pragma once

#include "server-common.h"
#include "server-http.h"
#include "server-mcp.h"

#include <atomic>
#include <chrono>
#include <map>
#include <memory>
#include <mutex>
#include <string>

//
// server_agent: a coding agent as the loop behind Llama Chat, in place of the app's own (EXPERIMENTAL)
//
// `--agent pi` runs Pi (https://pi.dev), one `pi --mode rpc` child per conversation, with this server as its model
// provider. A page cannot start a process, so the server does, and relays the child's JSONL over HTTP as it is:
//
//   GET  /agent                          the agent, e.g. {"agent":{"id":"pi","label":"Pi"}}
//   GET  /agent/sessions/:id/events      every record the child writes, as NDJSON. the first request for a session
//                                        starts the child: ?cwd= is its folder, ?model= its model and ?ephemeral=1
//                                        keeps the agent from storing the session
//   POST /agent/sessions/:id/command     one record for the child, written as it is
//
// the app knows the agent's protocol; the server only knows how to start it.
//

struct server_agent_session {
    std::shared_ptr<server_mcp_stdio> proc;
    std::string cwd;
    bool ephemeral = false;
    std::atomic<uint64_t> listener{0};   // the latest /events request; an older one ends
    std::atomic<bool>     listening{false};
    std::chrono::steady_clock::time_point last_used;
};

class server_agent {
public:
    // false when the agent is not one the server can start
    static bool is_known(const std::string & name);

    // base_url: where the agent reaches this server
    server_agent(const std::string & name, const std::string & base_url);
    ~server_agent();

    server_http_context::handler_t handle_status;
    server_http_context::handler_t handle_events;
    server_http_context::handler_t handle_command;

private:
    std::string name;
    std::string base_url;
    std::string extension_path; // the agent-side glue, written to a temporary file

    std::mutex mutex; // guards sessions
    std::map<std::string, std::shared_ptr<server_agent_session>> sessions;

    std::shared_ptr<server_agent_session> get_or_start(const std::string & id, const std::string & cwd, const std::string & model, bool ephemeral);
    void reap(); // assumes mutex is held
};
