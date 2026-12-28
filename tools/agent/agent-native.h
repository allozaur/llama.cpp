#pragma once

// native host for agent-core: runs the tools and inference requests on this machine
// (in a browser, the JS host does the same with fetch() and an in-memory fs)

#include "agent-core.h"
#include <nlohmann/json_fwd.hpp>

#include <atomic>
#include <functional>
#include <memory>
#include <optional>
#include <string>
#include <vector>

struct agent_native_params {
    std::string base_url = "http://127.0.0.1:8080"; // OpenAI-compatible server, e.g. llama-server
    std::string inference_socket;
    std::string api_key;
    std::string cwd; // tool paths resolve against it; empty = the process cwd
    std::vector<std::string> tools; // native tool names, {"all"} enables all of them
    std::string runtime; // empty = local, docker:<image>, podman:<image>, <engine>-container:<id>, ssh:<target>
    std::string mcp_servers_config;
    std::string mcp_servers_json;
    std::string mcp_servers_user; // the user's mcp.json, read when it exists
    std::string inference_servers; // JSON file of the other servers a session can ask, see agent_inference_servers
    std::function<std::string(const std::string &, const std::function<bool()> &)> search_chat;
    // sets the title and the summary of the session's own chat; throws on error
    std::function<void(const std::optional<std::string> & title, const std::optional<std::string> & summary)> update_session;
    // creates a visible nested sub-session owned by this session; returns JSON metadata; throws on error
    std::function<std::string(const std::string & title, const std::optional<std::string> & prompt, const std::optional<std::string> & cwd, bool worktree)> create_subsession;
    // a background task of the session started, printed or ended; called from a worker thread
    std::function<void(int32_t sess)> tasks_changed;
    // answers a request for a model named "relay::...": a client sends it to a server this machine may not reach; called from a worker thread
    // on_chunk gets each chunk of the answer as JSON text; returns an error message, empty when the answer ended
    std::function<std::string(int32_t sess, const std::string & request, const std::function<void(const std::string &)> & on_chunk, const std::atomic<bool> & stop)> relay_inference;
};

// the other inference servers of this agent, in a JSON file that clients edit: {"<name>": {"url", "api_key"}}
// url is the OpenAI base URL of the server, e.g. https://example.com/v1
// a session asks one with a model named "<name>::<model>": the agent calls <url>/chat/completions itself
// each returns the servers as a JSON array of {"name", "url", "has_key"}: an API key never leaves the agent
std::string agent_inference_servers(const std::string & path);
// adds or replaces one server from JSON {"name", "url", "api_key"}; without "api_key" the saved key stays; throws on an invalid server
std::string agent_inference_save_server(const std::string & path, const std::string & server);
std::string agent_inference_remove_server(const std::string & path, const std::string & name);
// what GET <url>/models answers on a server; an empty name asks base_url
std::string agent_inference_models(const agent_native_params & params, const std::string & name);

struct agent_native {
    agent_native(agent_ctx * ctx, agent_native_params params);
    ~agent_native(); // stops the running requests and waits for them

    // JSON array for config.tools
    std::string tools_json() const;

    // run a read-only tool that uses the working directory outside a session, e.g. to browse folders
    // returns the tool's JSON result; can be called from any thread after tools_json()
    std::string call_tool(const std::string & name, const std::string & args, const std::string & cwd = "") const;

    // the background tasks of a session, running and ended, as a JSON array; can be called from any thread after tools_json()
    std::string tasks(int32_t sess) const;

    // a background task with what it printed since an offset: "output", "next" for the next read and "skipped"
    // throws when the session has no such task; can be called from any thread after tools_json()
    std::string task_output(int32_t sess, int id, size_t from) const;

    // stop a background task and everything it started, then return it; throws when the session has no such task
    std::string stop_task(int32_t sess, int id) const;

    // make a git worktree for a session in the repository that holds cwd: <repository>/.llama/worktrees/<name> on the branch llama/<name>
    // returns its path; empty when cwd is in no repository, throws when git fails
    std::string add_worktree(const std::string & cwd, const std::string & name) const;

    // remove a worktree that has no changes; its branch stays
    // returns "removed", "kept" (it has changes) or "failed"
    std::string remove_worktree(const std::string & path) const;

    // create a session with its own runtime and MCP processes on the run() thread
    int32_t new_session(const std::string & config, const std::string & runtime, const std::string & cwd = "");

    // replace an idle session's history on the run() thread, before SESS_RUN
    // messages is a serialized OpenAI messages array
    void set_history(int32_t sess, std::string messages);
    void restore_message(int32_t sess, const nlohmann::json & message);
    const std::string & last_message(int32_t sess) const;
    const std::string & last_request(int32_t sess) const;
    void copy_system(int32_t from, int32_t to);

    // agent_push, then wake up run(); can be called from any thread
    int32_t push(const agent_ev_inp & inp);

    // ticks the core and runs its tools and inference requests on worker threads
    // on_output gets session events, ui requests, custom tool requests, their CLOSE and input errors
    // returns when the core waits for nothing that runs here, e.g. the run ended or a ui request waits for an answer
    void run(const std::function<void(const agent_ev_out &)> & on_output);

private:
    struct impl;
    std::unique_ptr<impl> p;
};
