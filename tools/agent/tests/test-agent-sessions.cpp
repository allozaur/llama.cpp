#include "agent-native-sessions.h"

#include <cpp-httplib/httplib.h>

#include <condition_variable>
#include <filesystem>
#include <fstream>
#include <functional>
#include <iostream>
#include <mutex>
#include <random>
#include <thread>

namespace fs = std::filesystem;
using json = nlohmann::json;

#define CHECK(cond) do { if (!(cond)) { std::cerr << __LINE__ << ": " #cond << std::endl; std::abort(); } } while (0)

struct test_client {
    agent_native_sessions & sessions;
    std::shared_ptr<agent_native_sessions::client> peer = sessions.connect();

    json read() {
        json msg;
        CHECK(sessions.receive(*peer, msg, 5000));
        return msg;
    }

    json call(const std::string & method, json params = json::object()) {
        return sessions.request(*peer, method, params);
    }

    json next(const std::string & type) {
        for (;;) {
            auto msg = read();
            if (msg.at("method") == "session.event" && msg.at("params").at("type") == type) {
                return msg.at("params").at("data");
            }
        }
    }
};

// answers a model request by its last message: "write" and "run" call a tool, anything else gets text
struct test_model {
    httplib::Server server;
    std::thread listener;
    int port = 0;

    test_model() {
        server.Post("/v1/chat/completions", [](const httplib::Request & req, httplib::Response & res) {
            auto last = json::parse(req.body).at("messages").back();
            json delta = {{"content", "ok"}};
            auto call = [&](const std::string & name, const json & args) {
                delta = {{"tool_calls", {{{"index", 0}, {"id", "call1"}, {"type", "function"},
                                          {"function", {{"name", name}, {"arguments", args.dump()}}}}}}};
            };
            if (last.at("role") == "user" && last.at("content").is_string() &&
                last.at("content").get<std::string>().find("Nested session report.") == 0) {
                CHECK(!json::parse(req.body).contains("tools"));
                CHECK(last.at("content").get<std::string>().find("Tools are unavailable") != std::string::npos);
            }
            if (last.at("content") == "check context") {
                const auto messages = json::parse(req.body).at("messages");
                CHECK(messages.at(messages.size() - 2).at("content").get<std::string>().find("Review CSS") != std::string::npos);
            }
            if (last.at("role") == "user" && last.at("content") == "write") {
                call("write_file", {{"path", "out.txt"}, {"content", "test"}});
            } else if (last.at("role") == "user" && last.at("content") == "fork") {
                call("fork_session", {{"title", "Independent"}});
            } else if (last.at("role") == "user" && last.at("content") == "visual") {
                call("render_html", {{"html", "<details><summary>Test</summary><svg></svg></details>"}});
                auto & fn = delta["tool_calls"][0]["function"];
                auto args = fn.at("arguments").get<std::string>();
                fn["arguments"] = args.substr(0, 15);
                json first = {{"choices", {{{"delta", delta}}}}};
                json rest = {{"tool_calls", {{{"index", 0}, {"function", {{"arguments", args.substr(15)}}}}}}};
                json second = {{"choices", {{{"delta", rest}}}}};
                res.set_content("data: " + first.dump() + "\n\ndata: " + second.dump() + "\n\n", "text/event-stream");
                return;
            } else if (last.at("role") == "user" && last.at("content") == "canvas visual") {
                call("render_html", {{"html", "<h1>Report</h1>"}, {"placement", "canvas"}, {"artifact_id", "report"}});
            } else if (last.at("role") == "user" && last.at("content") == "bad placement") {
                call("render_html", {{"html", "<p>Example</p>"}, {"placement", "both"}});
            } else if (last.at("role") == "user" && last.at("content") == "bad artifact") {
                call("render_html", {{"html", "<p>Example</p>"}, {"placement", "canvas"}, {"artifact_id", " "}});
            } else if (last.at("role") == "user" && last.at("content") == "large visual") {
                call("render_html", {{"html", std::string(65537, 'x')}});
            } else if (last.at("role") == "user" && last.at("content") == "suggest") {
                call("suggest_task", {{"title", "Check tests"}, {"prompt", "Run the suite"}, {"context", "Only unit tests"}});
            } else if (last.at("role") == "user" && last.at("content") == "ask") {
                call("ask_user", {{"questions", json::array({{{"question", "Which folder?"}}, {{"question", "Anything else?"}}})}});
            } else if (last.at("role") == "user" && last.at("content") == "report") {
                call("report_parent", {{"message", "Review complete"}});
            } else if (last.at("role") == "user" && last.at("content") == "delegate") {
                call("create_subsession", {{"title", "Review"}, {"prompt", "Check tests"}, {"context", "Read only"}});
            } else if (last.at("role") == "user" && last.at("content") == "run") {
                call("exec_shell_command", {{"description", "test"}, {"command", "echo ready; sleep 30"}, {"background", true}, {"notify", "none"}});
            }
            json chunk = {{"choices", {{{"delta", delta}}}}};
            res.set_content("data: " + chunk.dump() + "\n\n", "text/event-stream");
        });
        port = server.bind_to_any_port("127.0.0.1");
        CHECK(port > 0);
        listener = std::thread([this] { server.listen_after_bind(); });
        server.wait_until_ready();
    }

    ~test_model() {
        server.stop();
        listener.join();
    }

    agent_native_params params(const std::vector<std::string> & tools) const {
        agent_native_params params;
        params.base_url = "http://127.0.0.1:" + std::to_string(port);
        params.tools = tools;
        return params;
    }
};

struct test_dir {
    fs::path path = fs::canonical(fs::temp_directory_path()) / ("agent-sessions-" + std::to_string(std::random_device{}()));
    test_dir() { fs::create_directories(path / "work"); }
    ~test_dir() { fs::remove_all(path); }
    std::string sessions() const { return (path / "sessions").string(); }
    std::string work() const { return (path / "work").string(); }
};

static bool fails(const std::function<void()> & fn) {
    try {
        fn();
    } catch (const std::exception &) {
        return true;
    }
    return false;
}

static void test_depth() {
    test_model model;
    test_dir dir;
    agent_native_sessions sessions(model.params({}), dir.sessions());
    test_client a{sessions};
    auto id = a.call("session.create").at("id");
    json deep = "x";
    for (int i = 0; i < 2000; i++) {
        deep = json::array({std::move(deep)});
    }
    CHECK(fails([&] { a.call("session.send", {{"session", id}, {"content", {{{"type", "text"}, {"text", std::move(deep)}}}}}); }));
}

static void test_mcp_servers() {
    test_model model;
    test_dir dir;
    auto params = model.params({});
    {
        agent_native_sessions sessions(params, dir.sessions());
        test_client a{sessions};
        CHECK(fails([&] { a.call("mcp.servers.list"); }));
    }

    const auto file = dir.path / "config" / "mcp.json";
    params.mcp_servers_user = file.string();
    agent_native_sessions sessions(params, dir.sessions());
    test_client a{sessions};
    CHECK(a.call("mcp.servers.list")["servers"].empty() && !fs::exists(file));
    json remote = {{"name", "remote"}, {"url", "https://example.com/mcp"}, {"headers", {{"Authorization", "Bearer secret"}}}};
    CHECK(a.call("mcp.servers.save", remote)["servers"] == json::array({remote}));
#ifndef _WIN32
    // headers can hold tokens
    CHECK(fs::status(file).permissions() == (fs::perms::owner_read | fs::perms::owner_write));
#endif

    // an entry that runs a command stays as the user wrote it
    auto config = json::parse(std::ifstream(file));
    config["mcpServers"]["local"] = {{"command", "run"}};
    std::ofstream(file) << config.dump();
    CHECK(a.call("mcp.servers.list")["servers"].size() == 1);
    CHECK(fails([&] { a.call("mcp.servers.save", {{"name", "local"}, {"url", "https://example.com"}}); }));
    a.call("mcp.servers.remove", {{"name", "local"}});
    CHECK(fails([&] { a.call("mcp.servers.save", {{"name", "a b"}, {"url", "https://example.com"}}); }));
    CHECK(fails([&] { a.call("mcp.servers.save", {{"name", "file"}, {"url", "file:///etc/passwd"}}); }));
    CHECK(a.call("mcp.servers.remove", {{"name", "remote"}})["servers"].empty());
    CHECK(json::parse(std::ifstream(file))["mcpServers"] == json({{"local", {{"command", "run"}}}}));
}

static void test_inference_servers() {
    test_model model;
    test_dir dir;
    std::string seen_auth;
    std::string seen_model;
    httplib::Server studio;
    studio.Post("/api/v1/chat/completions", [&](const httplib::Request & req, httplib::Response & res) {
        seen_auth = req.get_header_value("Authorization");
        seen_model = json::parse(req.body).at("model");
        json chunk = {{"choices", {{{"delta", {{"content", "from studio"}}}}}}};
        res.set_content("data: " + chunk.dump() + "\n\n", "text/event-stream");
    });
    studio.Get("/api/v1/models", [](const httplib::Request &, httplib::Response & res) {
        res.set_content(json{{"data", {{{"id", "big"}}}}}.dump(), "application/json");
    });
    const int port = studio.bind_to_any_port("127.0.0.1");
    CHECK(port > 0);
    std::thread listener([&] { studio.listen_after_bind(); });
    studio.wait_until_ready();
    {
        const auto url = "http://127.0.0.1:" + std::to_string(port) + "/api/v1/";
        const auto file = dir.path / "agent" / "inference.json";
        auto params = model.params({});
        {
            agent_native_sessions sessions(params, dir.sessions());
            test_client a{sessions};
            CHECK(fails([&] { a.call("inference.servers.list"); }));
        }
        params.inference_servers = file.string();
        agent_native_sessions sessions(params, dir.sessions());
        test_client a{sessions};
        CHECK(a.call("inference.servers.list").empty() && !fs::exists(file));
        const json saved = json::array({{{"name", "studio"}, {"url", url}, {"has_key", true}}});
        CHECK(a.call("inference.servers.save", {{"name", "studio"}, {"url", url}, {"api_key", "secret"}}) == saved);
#ifndef _WIN32
        CHECK(fs::status(file).permissions() == (fs::perms::owner_read | fs::perms::owner_write));
#endif
        CHECK(a.call("inference.servers.save", {{"name", "studio"}, {"url", url}}) == saved);
        CHECK(fails([&] { a.call("inference.servers.save", {{"name", "a b"}, {"url", url}}); }));
        CHECK(fails([&] { a.call("inference.servers.save", {{"name", "file"}, {"url", "file:///etc/passwd"}}); }));
        CHECK(a.call("inference.models", {{"name", "studio"}})["data"][0]["id"] == "big");
        CHECK(fails([&] { a.call("inference.models", {{"name", "nowhere"}}); }));

        auto id = a.call("session.create", {{"model", "studio::big"}}).at("id");
        a.call("session.subscribe", {{"session", id}});
        a.call("session.send", {{"session", id}, {"content", "hi"}});
        CHECK(a.next("message")["message"]["content"] == "hi");
        CHECK(a.next("message")["message"]["content"] == "from studio");
        CHECK(a.next("done")["reason"] == "complete");
        CHECK(seen_auth == "Bearer secret" && seen_model == "big");

        // A named model completes without the initiating client. Reconnect and replay the response.
        auto background = a.call("session.create", {{"model", "studio::big"}}).at("id");
        {
            test_client sender{sessions};
            sender.call("session.send", {{"session", background}, {"content", "continue"}});
            sessions.disconnect(*sender.peer);
        }
        a.call("session.subscribe", {{"session", background}, {"since", 0}});
        CHECK(a.next("message")["message"]["content"] == "continue");
        CHECK(a.next("message")["message"]["content"] == "from studio");

        auto lost = a.call("session.create", {{"model", "nowhere::big"}}).at("id");
        a.call("session.subscribe", {{"session", lost}});
        a.call("session.send", {{"session", lost}, {"content", "hi"}});
        CHECK(a.next("error")["message"] == "unknown inference server: nowhere");
        const auto changed = a.call("inference.servers.save", {{"name", "studio"}, {"url", url + "other"}});
        CHECK(changed.at(0).at("has_key") == false);
        CHECK(a.call("inference.servers.remove", {{"name", "studio"}}).empty());
    }
    studio.stop();
    listener.join();
}

static void test_usage_compaction() {
    test_dir dir;
    httplib::Server model;
    model.Post("/v1/chat/completions", [](const httplib::Request & req, httplib::Response & res) {
        auto last = json::parse(req.body).at("messages").back();
        json chunk = {{"choices", {{{"delta", {{"content", "short"}}}}}}, {"usage", {{"prompt_tokens", 800}, {"completion_tokens", 1}}}};
        if (last.at("content") == "summarize now") {
            chunk = {{"choices", {{{"delta", {{"content", "saved summary"}}}}}}};
        }
        res.set_content("data: " + chunk.dump() + "\n\n", "text/event-stream");
    });
    const int port = model.bind_to_any_port("127.0.0.1");
    CHECK(port > 0);
    std::thread listener([&] { model.listen_after_bind(); });
    model.wait_until_ready();
    {
        agent_native_params params;
        params.base_url = "http://127.0.0.1:" + std::to_string(port);
        agent_native_sessions sessions(params, dir.sessions());
        test_client a{sessions};
        CHECK(fails([&] { a.call("session.create", {{"context", -1}}); }));
        auto meta = a.call("session.create", {{"compaction_prompt", "summarize now"}, {"context", 1000}});
        CHECK(meta["context"] == 1000);
        auto id = meta.at("id");
        a.call("session.subscribe", {{"session", id}});
        a.call("session.send", {{"session", id}, {"content", std::string(1000, 'x')}});
        a.next("done");
        auto history = a.call("session.history", {{"session", id}});
        CHECK(history.back()["message"]["content"] == "saved summary" && history.back()["message"].contains("compaction_kept"));
        CHECK(a.call("session.update", {{"session", id}, {"context", 2000}})["context"] == 2000);
        CHECK(!a.call("session.update", {{"session", id}, {"model", "other"}}).contains("context"));
    }
    model.stop();
    listener.join();
}

static void test_update_after_done() {
    test_model model;
    test_dir dir;
    agent_native_sessions sessions(model.params({}), dir.sessions());
    test_client a{sessions};
    auto id = a.call("session.create").at("id");
    a.call("session.subscribe", {{"session", id}});
    for (int i = 0; i < 100; i++) {
        a.call("session.send", {{"session", id}, {"content", "hi"}});
        a.next("done");
        a.call("session.update", {{"session", id}, {"model", "model" + std::to_string(i)}});
    }
}

static void test_settings() {
    test_model model;
    test_dir dir;
    agent_native_sessions sessions(model.params({"write_file", "file_glob_search"}), dir.sessions());
    test_client a{sessions};
    CHECK(fails([&] { a.call("session.create", {{"cwd", "work"}}); }));
    CHECK(fails([&] { a.call("session.create", {{"cwd", (dir.path / "missing").string()}}); }));
    CHECK(fails([&] { a.call("session.create", {{"permission_mode", "never"}}); }));
    CHECK(a.call("session.list").empty());

    auto meta = a.call("session.create", {{"cwd", dir.work()}, {"group", "g"}, {"pinned", true}});
    auto id = meta.at("id");
    CHECK(meta["cwd"] == dir.work() && meta["group"] == "g" && meta["pinned"] == true && meta["permission_mode"] == "auto");
    a.call("session.subscribe", {{"session", id}});
    auto note = a.next("message");
    CHECK(note["synthetic"] == true && note["message"]["content"].get<std::string>().find(dir.work()) != std::string::npos);

    // an allowed tool runs in the folder, and is asked again only in the "ask" mode
    json write = {{"session", id}, {"content", "write"}};
    const auto file = dir.path / "work" / "out.txt";
    a.call("session.send", write);
    auto request = a.next("permission");
    CHECK(!fs::exists(file));
    a.call("session.permission", {{"session", id}, {"id", request.at("id")}, {"option", "allow_always"}});
    a.next("done");
    CHECK(fs::remove(file));
    a.call("session.send", write);
    a.next("done");
    CHECK(fs::remove(file));
    a.call("session.update", {{"session", id}, {"permission_mode", "ask"}});
    a.call("session.send", write);
    a.next("permission");
    CHECK(!fs::exists(file));
    // "bypass" answers the call that waits
    a.call("session.update", {{"session", id}, {"permission_mode", "bypass"}});
    CHECK(a.next("permission_answered")["option"] == "allow_once");
    a.next("done");
    CHECK(fs::exists(file));

    meta = a.call("session.update", {{"session", id}, {"summary", "s"}, {"order", 1.5}, {"group", ""}, {"pinned", false}, {"cwd", dir.path.string()}});
    CHECK(meta["summary"] == "s" && meta["order"] == 1.5 && meta["group"] == "" && meta["pinned"] == false);
    CHECK(a.next("message")["message"]["content"].get<std::string>().find(dir.path.string()) != std::string::npos);

    // only read-only tools run outside a session
    auto found = a.call("tools.call", {{"tool", "file_glob_search"}, {"params", {{"path", "."}, {"include", "*.txt"}}}, {"cwd", dir.work()}});
    CHECK(found.dump().find("out.txt") != std::string::npos);
    CHECK(fails([&] { a.call("tools.call", {{"tool", "write_file"}, {"params", {{"path", "x"}, {"content", ""}}}, {"cwd", dir.work()}}); }));
}

static void test_import() {
    test_model model;
    test_dir dir;
    agent_native_sessions sessions(model.params({}), dir.sessions());
    test_client a{sessions};
    auto item = [](const char * id, const char * parent, const char * role, json content) {
        return json{{"id", id}, {"parent", parent}, {"message", {{"role", role}, {"content", std::move(content)}}}, {"timestamp", 7}};
    };
    json messages = {item("1", "", "user", "question"), item("2", "1", "assistant", "first"), item("3", "1", "assistant", "second")};
    // a folder that is not on this computer is dropped
    auto meta = a.call("session.create", {{"title", "imported"}, {"messages", messages}, {"head", "2"}, {"updated", 9},
                                          {"cwd", (dir.path / "missing").string()}});
    CHECK(meta["title"] == "imported" && meta["updated"] == 9 && meta["cwd"] == "");
    auto records = a.call("session.history", {{"session", meta.at("id")}});
    CHECK(records.size() == 3 && records[0]["timestamp"] == 7);
    CHECK(records[1]["parent"] == records[0]["id"] && records[2]["parent"] == records[0]["id"]);
    CHECK(meta["head"] == records[1]["id"]);

    // a bad import leaves no session behind
    CHECK(fails([&] { a.call("session.create", {{"messages", {item("2", "1", "user", "no parent")}}}); }));
    CHECK(fails([&] { a.call("session.create", {{"messages", {item("1", "", "user", "a"), item("1", "", "user", "b")}}}); }));
    CHECK(fails([&] { a.call("session.create", {{"messages", {item("1", "", "user", "a")}}, {"head", "9"}}); }));
    CHECK(a.call("session.list").size() == 1);
    CHECK(std::distance(fs::directory_iterator(dir.sessions()), {}) == 1);

    CHECK(fails([&] { a.call("session.fork", {{"session", meta.at("id")}, {"head", "unknown"}}); }));
    auto fork = a.call("session.fork", {{"session", meta.at("id")}});
    auto forked = a.call("session.history", {{"session", fork.at("id")}});
    CHECK(forked.size() == 2 && forked[1]["message"]["content"] == "first");
    CHECK(forked[0]["id"] != records[0]["id"] && forked[1]["parent"] == forked[0]["id"]);
    auto early = a.call("session.fork", {{"session", meta.at("id")}, {"head", records[0]["id"]}});
    CHECK(early.at("seq") == 1);
    json parts = {{{"type", "text"}, {"text", "question"}}, {{"type", "text"}, {"text", "\n\n--- File: notes ---\nprivate"}},
                  {{"type", "image_url"}, {"image_url", {{"url", "data:image/png;base64,QQ=="}}}}};
    auto files = a.call("session.create", {{"messages", {item("1", "", "user", parts)}}});
    auto text = a.call("session.fork", {{"session", files.at("id")}, {"include_attachments", false}});
    CHECK(a.call("session.history", {{"session", text.at("id")}})[0]["message"]["content"] == "question");
    auto full = a.call("session.fork", {{"session", files.at("id")}});
    a.call("session.delete", {{"session", files.at("id")}});
    CHECK(a.call("session.history", {{"session", full.at("id")}})[0]["message"]["content"] == parts);
    a.call("session.delete", {{"session", meta.at("id")}});
    CHECK(a.call("session.history", {{"session", fork.at("id")}}) == forked);
}

static void test_fork_tool() {
    test_model model;
    test_dir dir;
    auto params = model.params({"fork_session"});
    std::string source, copy;
    params.inherit_session_access = [&](const std::string & from, const std::string & to) {
        source = from;
        copy = to;
    };
    agent_native_sessions sessions(params, dir.sessions());
    test_client a{sessions};
    auto id = a.call("session.create", {{"permission_mode", "bypass"}, {"model", "test"}}).at("id");
    a.call("session.subscribe", {{"session", id}});
    a.call("session.send", {{"session", id}, {"content", "fork"}});
    CHECK(a.next("done")["reason"] == "complete");
    CHECK(source == id && !copy.empty());
    auto history = a.call("session.history", {{"session", copy}});
    CHECK(history.size() == 1 && history[0]["message"]["content"] == "fork");
    auto list = a.call("session.list");
    CHECK(list.size() == 2);
    for (auto & session : list) {
        if (session["id"] == copy) {
            CHECK(session["title"] == "Independent" && session["status"] == "idle");
            CHECK(session["model"] == "test" && session["permission_mode"] == "auto");
        }
    }
}

#ifndef _WIN32
static void test_background_tasks() {
    test_model model;
    test_dir dir;
    agent_native_sessions sessions(model.params({"exec_shell_command"}), dir.sessions());
    test_client a{sessions};
    auto id = a.call("session.create", {{"cwd", dir.work()}, {"permission_mode", "bypass"}}).at("id");
    CHECK(fails([&] { a.call("session.task_stop", {{"session", id}, {"id", 1}}); }));
    a.call("session.subscribe", {{"session", id}});
    a.call("session.send", {{"session", id}, {"content", "run"}});
    auto tasks = a.next("tasks");
    CHECK(tasks.size() == 1);
    json task = {{"session", id}, {"id", tasks[0].at("id")}};
    a.next("done");
    auto read = a.call("session.task_output", task);
    CHECK(read["output"] == "ready\n" && read["next"] == 6 && read["skipped"] == 0);
    task["from"] = read["next"];
    CHECK(a.call("session.task_output", task)["output"] == "");
    a.call("session.task_stop", task);
    CHECK(a.next("tasks")[0]["status"] != "running");
    CHECK(fails([&] { a.call("session.task_stop", {{"session", id}, {"id", 99}}); }));
}
#endif

#ifndef _WIN32
static void test_worktrees() {
    test_model model;
    test_dir dir;
    auto git = [&](const std::string & args) { return std::system(("git -C '" + dir.work() + "' " + args + " >/dev/null 2>&1").c_str()) == 0; };
    if (!git("init") || !git("-c user.name=test -c user.email=test@example.com commit --allow-empty -m init")) {
        std::cerr << "git is not available, skipping the worktree test" << std::endl;
        return;
    }
    agent_native_sessions sessions(model.params({"write_file"}), dir.sessions());
    test_client a{sessions};
    json create = {{"cwd", dir.work()}, {"worktree", true}, {"permission_mode", "bypass"}};
    auto clean = a.call("session.create", create);
    auto dirty = a.call("session.create", create);
    const fs::path clean_path = clean.at("worktree").get<std::string>();
    const fs::path dirty_path = dirty.at("worktree").get<std::string>();
    CHECK(clean["cwd"] == dir.work() && fs::exists(clean_path) && fs::exists(dirty_path) && clean_path != dirty_path);
    auto history = a.call("session.history", {{"session", dirty.at("id")}});
    CHECK(history.at(0).at("message").at("content").get<std::string>().find(dirty_path.string()) != std::string::npos);

    // the tools write in the worktree, not in the folder the user picked
    a.call("session.subscribe", {{"session", dirty.at("id")}});
    a.call("session.send", {{"session", dirty.at("id")}, {"content", "write"}});
    a.next("done");
    CHECK(fs::exists(dirty_path / "out.txt") && !fs::exists(dir.path / "work" / "out.txt"));

    // changes are never thrown away
    CHECK(a.call("session.delete", {{"session", clean.at("id")}})["worktree"]["state"] == "removed" && !fs::exists(clean_path));
    CHECK(a.call("session.delete", {{"session", dirty.at("id")}})["worktree"]["state"] == "kept" && fs::exists(dirty_path / "out.txt"));

    // a folder outside a repository gets none
    create["cwd"] = dir.path.string();
    CHECK(!a.call("session.create", create).contains("worktree"));
}
#endif

static void test_render_html() {
    test_model model;
    test_dir dir;
    agent_native_sessions sessions(model.params({"render_html"}), dir.sessions());
    test_client a{sessions};
    CHECK(a.call("session.tools").dump().find("render_html") != std::string::npos);
    auto id = a.call("session.create").at("id");
    a.call("session.subscribe", {{"session", id}});
    a.call("session.send", {{"session", id}, {"content", "visual"}});
    a.next("message"); // user
    auto calls = a.next("tool_call_delta").at("tool_calls");
    CHECK(calls.size() == 1 && calls.at(0).at("id") == "call1");
    CHECK(calls.at(0).at("function").at("name") == "render_html");
    CHECK(calls.at(0).at("function").at("arguments") == "");
    for (;;) {
        auto msg = a.read();
        if (msg.at("method") != "session.event") {
            continue;
        }
        const auto & type = msg.at("params").at("type");
        CHECK(type != "tool_call_delta");
        if (type == "message") {
            CHECK(msg.at("params").at("data").at("message").at("role") == "assistant");
            break;
        }
    }
    CHECK(a.next("done")["reason"] == "complete");
    auto records = a.call("session.history", {{"session", id}});
    CHECK(records.at(1).dump().find("<svg>") != std::string::npos);
    CHECK(json::parse(records.at(2).at("message").at("content").get<std::string>()).at("display") == "html");
    auto render = [&](const std::string & prompt) {
        a.call("session.send", {{"session", id}, {"content", prompt}});
        CHECK(a.next("done")["reason"] == "complete");
        records = a.call("session.history", {{"session", id}});
        return records.at(records.size() - 2).at("message").at("content").get<std::string>();
    };
    CHECK(render("large visual").find("Error:") == 0);
    CHECK(json::parse(render("canvas visual")) == json({{"display", "html"}}));
    CHECK(records.at(records.size() - 3).dump().find("artifact_id") != std::string::npos);
    CHECK(render("bad placement").find("Error:") == 0);
    CHECK(render("bad artifact").find("Error:") == 0);
}

static void test_suggest_task() {
    test_model model;
    test_dir dir;
    agent_native_sessions sessions(model.params({"suggest_task", "search_chat"}), dir.sessions());
    test_client a{sessions};
    auto tools = a.call("session.tools").dump();
    CHECK(tools.find("search_sessions") != std::string::npos && tools.find("search_chat") == std::string::npos);
    auto id = a.call("session.create").at("id");
    a.call("session.subscribe", {{"session", id}});
    a.call("session.send", {{"session", id}, {"content", "suggest"}, {"tools", {"suggest_task", "search_chat"}}});
    CHECK(a.next("done")["reason"] == "complete");
    auto records = a.call("session.history", {{"session", id}});
    CHECK(a.call("session.list").size() == 1);
    auto result = json::parse(records.at(2).at("message").at("content").get<std::string>());
    CHECK(result.at("suggested_task").at("prompt") == "Run the suite");
    CHECK(result.at("suggested_task").at("context") == "Only unit tests");
    auto child = a.call("session.create", {{"parent_id", id}, {"kind", "subsession"}, {"parent_message_id", records.at(2).at("id")}});
    CHECK(child.at("parent_message_id") == records.at(2).at("id"));
}

static void test_session_handoff() {
    test_model model;
    test_dir dir;
    auto params = model.params({"create_subsession"});
    std::string source, target;
    params.inherit_session_access = [&](const std::string & parent, const std::string & child) {
        source = parent;
        target = child;
    };
    agent_native_sessions sessions(params, dir.sessions());
    test_client a{sessions};
    auto id = a.call("session.create").at("id");
    a.call("session.subscribe", {{"session", id}});
    a.call("session.send", {{"session", id}, {"content", "delegate"}, {"tools", {"create_subsession"}}});
    CHECK(a.next("done")["reason"] == "complete");
    auto records = a.call("session.history", {{"session", id}});
    auto result = json::parse(records.at(2).at("message").at("content").get<std::string>());
    CHECK(source == id && target == result.at("session_id") && result.at("parent_id") == id);
    for (int i = 0; i < 500; ++i) {
        auto history = a.call("session.history", {{"session", target}});
        if (history.size() >= 2) {
            CHECK(history.at(0).at("message").at("content") == "Check tests\n\nContext:\nRead only");
            CHECK(history.at(1).at("message").at("role") == "assistant");
            return;
        }
        std::this_thread::sleep_for(std::chrono::milliseconds(10));
    }
    CHECK(false);
}

static void test_questions() {
    test_model model;
    test_dir dir;
    auto params = model.params({"ask_user", "report_parent"});
    agent_native_sessions sessions(params, dir.sessions());
    test_client a{sessions}, b{sessions};
    auto parent = a.call("session.create").at("id");
    auto child = a.call("session.create", {{"parent_id", parent}, {"kind", "subsession"}, {"permission_mode", "bypass"}}).at("id");
    a.call("session.subscribe", {{"session", child}});
    b.call("session.subscribe", {{"session", parent}});
    a.call("session.send", {{"session", child}, {"content", "ask"}});
    auto question = a.next("question");
    CHECK(question.at("questions").size() == 2);
    CHECK(b.next("done").at("reason") == "complete");
    auto history = b.call("session.history", {{"session", parent}});
    CHECK(history.at(0).at("synthetic") == true);
    CHECK(history.at(0).at("message").at("content").get<std::string>().find("Which folder?") != std::string::npos);
    test_client other{sessions};
    other.call("session.subscribe", {{"session", child}});
    CHECK(other.next("snapshot").at("question") == question);
    json reply = {{"session", child}, {"id", question.at("id")}, {"answers", {"src"}}};
    CHECK(fails([&] { a.call("session.answer", reply); }));
    reply["answers"].push_back(nullptr);
    other.call("session.answer", reply);
    CHECK(fails([&] { a.call("session.answer", reply); }));
    CHECK(a.next("done").at("reason") == "complete");
    history = a.call("session.history", {{"session", child}});
    auto answers = json::parse(history.at(2).at("message").at("content").get<std::string>()).at("answers");
    CHECK(answers.at(0).at("answer") == "src" && answers.at(1).at("answer").is_null());
    a.call("session.send", {{"session", child}, {"content", "report"}});
    CHECK(a.next("done").at("reason") == "complete");
    CHECK(b.next("done").at("reason") == "complete");
    history = b.call("session.history", {{"session", parent}});
    CHECK(history.at(2).at("message").at("content").get<std::string>().find("Review complete") != std::string::npos);
}

static void test_child_order() {
    test_model model;
    test_dir dir;
    std::string parent, first, second;
    {
        agent_native_sessions sessions(model.params({}), dir.sessions());
        test_client a{sessions};
        parent = a.call("session.create").at("id");
        auto one = a.call("session.create", {{"parent_id", parent}, {"system", "start"}});
        auto two = a.call("session.create", {{"parent_id", parent}});
        first = one.at("id");
        second = two.at("id");
        CHECK(one.at("order") > two.at("order"));
        CHECK(a.call("session.update", {{"session", second}, {"summary", "new"}}).at("order") == two.at("order"));
        a.call("session.update", {{"session", second}, {"order", 1.5}});
    }

    // Simulate a child saved before positions were recorded.
    auto path = dir.path / "sessions" / first / "metadata.json";
    auto old = json::parse(std::ifstream(path));
    old.erase("order");
    old["updated"] = 1;
    std::ofstream(path) << old.dump();

    agent_native_sessions sessions(model.params({}), dir.sessions());
    test_client a{sessions};
    auto moved = a.call("session.update", {{"session", second}, {"title", "renamed"}});
    CHECK(moved.at("order") == 1.5);
    auto restored = a.call("session.update", {{"session", first}, {"title", "legacy"}});
    CHECK(restored.at("order") < -1);
    auto next = a.call("session.create", {{"parent_id", parent}});
    CHECK(next.at("order") < restored.at("order"));
    CHECK(!a.call("session.update", {{"session", second}, {"parent_id", ""}}).contains("order"));
}

static void test_manual_subsession() {
    test_model model;
    test_dir dir;
    auto params = model.params({"ask_user"});
    std::string blocked;
    params.can_report = [&](const std::string &, const std::string & target) { return target != blocked; };
    agent_native_sessions sessions(params, dir.sessions());
    test_client a{sessions}, b{sessions}, c{sessions};
    auto root = a.call("session.create").at("id");
    auto parent = a.call("session.create", {{"parent_id", root}}).at("id");
    auto create = [&] {
        return a.call("session.create", {{"parent_id", parent}, {"kind", "subsession"}, {"announce_start", true}}).at("id");
    };
    auto history = [&](const json & id) { return a.call("session.history", {{"session", id}}); };
    c.call("session.subscribe", {{"session", root}});
    auto child = create();
    CHECK(history(root).empty() && history(parent).empty());
    a.call("session.subscribe", {{"session", child}});
    b.call("session.subscribe", {{"session", parent}});
    b.call("session.send", {{"session", parent}, {"content", "ask"}});
    auto question = b.next("question");
    CHECK(c.next("done").at("reason") == "complete");
    CHECK(history(root).size() == 2);
    auto parts = json::array({{{"type", "text"}, {"text", "Review CSS"}}, {{"type", "text"}, {"text", "\n\n--- File: a ---\nprivate file"}}});
    a.call("session.send", {{"session", child}, {"content", parts}});
    CHECK(a.next("done").at("reason") == "complete");
    CHECK(history(parent).size() == 2);
    CHECK(history(root).size() == 3);
    b.call("session.answer", {{"session", parent}, {"id", question.at("id")}, {"answers", {"src", "no"}}});
    CHECK(b.next("done").at("reason") == "complete");
    auto notice = b.next("message");
    CHECK(notice.at("synthetic") == true);
    auto text = notice.at("message").at("content").get<std::string>();
    CHECK(text.find("private file") == std::string::npos);
    CHECK(json::parse(text.substr(text.find('\n') + 1)).at("source") == child);
    CHECK(history(root).at(2).at("message") == notice.at("message"));
    a.call("session.send", {{"session", child}, {"content", "follow-up"}});
    CHECK(a.next("done").at("reason") == "complete");
    CHECK(history(root).size() == 3 && history(parent).size() == 5);
    b.call("session.send", {{"session", parent}, {"content", "check context"}});
    CHECK(b.next("done").at("reason") == "complete");
    c.call("session.send", {{"session", root}, {"content", "check context"}});
    CHECK(c.next("done").at("reason") == "complete");
    blocked = parent.get<std::string>();
    auto other = create();
    a.call("session.subscribe", {{"session", other}});
    a.call("session.send", {{"session", other}, {"content", "private"}});
    CHECK(a.next("done").at("reason") == "complete");
    CHECK(history(root).size() == 5 && history(parent).size() == 7);
}

static void test_private_question() {
    test_model model;
    test_dir dir;
    auto params = model.params({"ask_user", "report_parent"});
    params.can_report = [](const std::string &, const std::string &) { return false; };
    agent_native_sessions sessions(params, dir.sessions());
    test_client a{sessions};
    auto parent = a.call("session.create").at("id");
    auto child = a.call("session.create", {{"parent_id", parent}, {"kind", "subsession"}}).at("id");
    a.call("session.subscribe", {{"session", child}});
    a.call("session.send", {{"session", child}, {"content", "ask"}});
    auto question = a.next("question");
    a.call("session.cancel", {{"session", child}});
    a.next("done");
    CHECK(fails([&] { a.call("session.answer", {{"session", child}, {"id", question.at("id")}, {"answers", {"a", "b"}}}); }));
    a.call("session.send", {{"session", child}, {"content", "report"}});
    CHECK(a.next("done").at("reason") == "complete");
    CHECK(a.call("session.history", {{"session", parent}}).empty());
}

int main() {
    test_questions();
    test_child_order();
    test_manual_subsession();
    test_private_question();
    test_render_html();
    test_suggest_task();
    test_session_handoff();
    test_fork_tool();
    test_depth();
    test_mcp_servers();
    test_inference_servers();
    test_usage_compaction();
    test_update_after_done();
    test_settings();
    test_import();
#ifndef _WIN32
    test_background_tasks();
#endif
#ifndef _WIN32
    test_worktrees();
#endif
    auto dir = fs::temp_directory_path() / ("agent-sessions-" + std::to_string(std::random_device{}()));
    httplib::Server inference;
    std::mutex mu;
    std::condition_variable cv;
    bool finish = false;
    int parallel_arrived = 0;
    inference.Post("/v1/chat/completions", [&](const httplib::Request & req, httplib::Response & res) {
        auto body = json::parse(req.body);
        auto msgs = body.at("messages");
        auto call = [&](const std::string & name, const json & args) {
            json tool = {{"index", 0}, {"id", "task"}, {"type", "function"},
                         {"function", {{"name", name}, {"arguments", args.dump()}}}};
            json chunk = {{"choices", {{{"delta", {{"tool_calls", {tool}}}}, {"finish_reason", "tool_calls"}}}}};
            res.set_content("data: " + chunk.dump() + "\n\n", "text/event-stream");
        };
        if (msgs.back()["content"] == "effort" || msgs.back()["content"] == "budget" || msgs.back()["content"] == "off") {
            auto choice = msgs.back()["content"];
            CHECK(body.at("chat_template_kwargs").at("enable_thinking") == (choice != "off"));
            CHECK(body.contains("reasoning_effort") == (choice == "effort"));
            CHECK(body.contains("thinking_budget_tokens") == (choice == "budget"));
            if (choice == "effort") CHECK(body.at("reasoning_effort") == "high");
            if (choice == "budget") CHECK(body.at("thinking_budget_tokens") == 512);
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back()["content"] == "parallel") {
            json calls = json::array({
                {{"index", 0}, {"id", "par1"}, {"type", "function"},
                 {"function", {{"name", "subagent"}, {"arguments", R"({"type":"explore","prompt":"par_a"})"}}}},
                {{"index", 1}, {"id", "par2"}, {"type", "function"},
                 {"function", {{"name", "subagent"}, {"arguments", R"({"type":"explore","prompt":"par_b"})"}}}},
            });
            json chunk = {{"choices", {{{"delta", {{"tool_calls", calls}}}, {"finish_reason", "tool_calls"}}}}};
            res.set_content("data: " + chunk.dump() + "\n\n", "text/event-stream");
        } else if (msgs.back()["content"] == "par_a" || msgs.back()["content"] == "par_b") {
            {
                std::unique_lock<std::mutex> guard(mu);
                parallel_arrived++;
                cv.notify_all();
                CHECK(cv.wait_for(guard, std::chrono::seconds(5), [&] { return parallel_arrived >= 2; }));
            }
            const std::string reply = msgs.back()["content"] == "par_a" ? "answer_a" : "answer_b";
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"" + reply + "\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back()["role"] == "tool" && msgs.back()["tool_call_id"] == "par2") {
            CHECK(msgs.size() >= 2 && msgs.at(msgs.size() - 2)["tool_call_id"] == "par1");
            CHECK(msgs.at(msgs.size() - 2)["content"] == "answer_a" && msgs.back()["content"] == "answer_b");
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"both parallel answers\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back()["content"].is_string() && msgs.back()["content"].get<std::string>().rfind("resume:", 0) == 0) {
            auto rid = msgs.back()["content"].get<std::string>().substr(7);
            call("subagent", {{"type", "explore"}, {"prompt", "follow up"}, {"resume_id", rid}});
        } else if (msgs.back()["content"] == "follow up") {
            CHECK(msgs.size() >= 5 && msgs.at(1)["content"] == "inspect");
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"resumed child answer\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back()["role"] == "tool" && msgs.back()["tool_call_id"] == "task" && msgs.back()["content"] == "resumed child answer") {
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"resumed parent answer\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back()["content"] == "delegate" || msgs.back()["content"] == "edit") {
            const bool explore = msgs.back()["content"] == "delegate";
            call("subagent", {{"type", explore ? "explore" : "general"}, {"prompt", explore ? "inspect" : "change"}});
        } else if (msgs.back()["content"] == "inspect" || msgs.back()["content"] == "change") {
            CHECK(msgs.size() == 2 && msgs.front()["content"] == "system rules");
            CHECK(body.at("model") == "test-model" && body.at("top_k") == 7);
            CHECK(body.at("tools").size() == 4);
            for (const auto & tool : body.at("tools")) {
                auto name = tool.at("function").at("name");
                CHECK(name == "get_datetime" || name == "write_file" || name == "exec_shell_command" || name == "remote_echo");
            }
            call("write_file", {{"path", "forbidden"}, {"content", "never"}});
        } else if (msgs.back()["role"] == "tool" && msgs.back()["tool_call_id"] == "task") {
            const auto result = msgs.back().at("content").get<std::string>();
            if (msgs.at(1)["content"] == "inspect" || msgs.at(1)["content"] == "change") {
                CHECK(result.find("user denied") != std::string::npos);
                res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"child answer\"}}]}\n\n", "text/event-stream");
            } else {
                CHECK(msgs.at(1)["content"] == "delegate" && result == "child answer");
                CHECK(msgs.size() == 4 || (msgs.size() == 12 && msgs.at(9)["content"] == "edit"));
                res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"parent answer\"}}]}\n\n", "text/event-stream");
            }
        } else if (msgs.back().at("content") == "summarize now") {
            CHECK(!body.contains("tools") && msgs.size() == 3 && msgs[0]["role"] == "system");
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"saved summary\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back().at("content") == "after summary") {
            CHECK(msgs.size() == 4 && msgs[0]["role"] == "system" && msgs[2]["content"] == "short");
            CHECK(msgs[1]["content"].get<std::string>().find("saved summary") != std::string::npos);
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back().at("content").is_string() && msgs.back().at("content").get<std::string>().size() == 1000) {
            CHECK(body.at("temperature") == 0.3 && !body.contains("tools"));
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"short\"}}],\"timings\":{\"n_ctx\":1000,\"prompt_n\":800,\"predicted_n\":1}}\n\n", "text/event-stream");
        } else if (msgs.back().at("content") == "search") {
            CHECK(body.at("tools").size() == 2 && body.at("top_k") == 8);
            json calls = json::array({
                {{"index", 0}, {"id", "search"}, {"type", "function"},
                 {"function", {{"name", "search_sessions"}, {"arguments", R"({"query":"ANSWER"})"}}}},
                {{"index", 1}, {"id", "clock"}, {"type", "function"},
                 {"function", {{"name", "get_datetime"}, {"arguments", "{}"}}}},
            });
            json chunk = {{"choices", {{{"delta", {{"tool_calls", calls}}}, {"finish_reason", "tool_calls"}}}}};
            res.set_content("data: " + chunk.dump() + "\n\n", "text/event-stream");
        } else if (msgs.back().at("role") == "tool" && msgs.back().at("tool_call_id") == "call1") {
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"finished\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back().at("role") == "tool") {
            CHECK(body.at("tools").size() == 2 && body.at("top_k") == 8);
            auto matches = json::parse(msgs.at(msgs.size() - 2).at("content").get<std::string>());
            CHECK(matches.size() == 1 && matches[0]["excerpt"] == "new answer");
            auto time = json::parse(msgs.back().at("content").get<std::string>());
            CHECK(time.at("timezone") == "UTC" && time.at("result").get<std::string>().back() == 'Z');
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"found\"}}]}\n\n", "text/event-stream");
        } else if (msgs.back().at("content").is_array()) {
            CHECK(msgs.back()["content"][0]["image_url"]["url"] == "data:image/png;base64,AA==");
            json tool = {{"index", 0}, {"id", "call1"}, {"type", "function"},
                         {"function", {{"name", "write_file"}, {"arguments", R"({"path":"no","content":"test"})"}}}};
            json delta = {{"tool_calls", {tool}}};
            json chunk = {{"choices", {{{"delta", delta}, {"finish_reason", "tool_calls"}}}}};
            res.set_content("data: " + chunk.dump() + "\n\n", "text/event-stream");
        } else if (msgs.back().at("content") == "first") {
            CHECK(body.at("return_progress") == true && body.at("timings_per_token") == true);
            res.set_chunked_content_provider("text/event-stream", [&](size_t offset, httplib::DataSink & sink) {
                if (!offset) {
                    sink.os << "data: {\"prompt_progress\":{\"total\":100,\"cache\":20,\"processed\":60,\"time_ms\":250}}\n\n";
                    sink.os << "data: {\"choices\":[{\"delta\":{\"content\":\"partial\"}}]}\n\n";
                    return true;
                }
                std::unique_lock<std::mutex> guard(mu);
                cv.wait(guard, [&] { return finish; });
                sink.os << "data: {\"choices\":[{\"delta\":{\"content\":\" answer\"}}]}\n\n";
                sink.done();
                return true;
            });
        } else {
            CHECK(msgs.size() == 3 && msgs[0]["role"] == "system" && msgs[1]["content"] == "first");
            CHECK(msgs[2]["content"] == "branch");
            res.set_content("data: {\"choices\":[{\"delta\":{\"content\":\"new answer\"}}]}\n\n", "text/event-stream");
        }
    });
    inference.Post("/mcp", [](const httplib::Request & req, httplib::Response & res) {
        const auto msg = json::parse(req.body);
        if (!msg.contains("id")) {
            res.status = 202;
            return;
        }
        json result;
        if (msg.at("method") == "initialize") {
            result["protocolVersion"] = msg.at("params").at("protocolVersion");
        } else {
            CHECK(msg.at("method") == "tools/list");
            result["tools"] = {{{"name", "echo"}, {"inputSchema", {{"type", "object"}}}}};
        }
        res.set_content(json{{"jsonrpc", "2.0"}, {"id", msg.at("id")}, {"result", result}}.dump(), "application/json");
    });
    auto port = inference.bind_to_any_port("127.0.0.1");
    CHECK(port > 0);
    std::thread listener([&] { inference.listen_after_bind(); });
    inference.wait_until_ready();
    agent_native_params params;
    params.base_url = "http://127.0.0.1:" + std::to_string(port);
    params.tools = {"write_file", "search_sessions", "get_datetime", "subagent", "exec_shell_command", "fork_session"};
    params.cwd = dir.string();
    {
        agent_native_sessions sessions(params, (dir / "reasoning").string());
        test_client a{sessions};
        CHECK(fails([&] { a.call("session.create", {{"reasoning", {{"effort", "bad"}}}}); }));
        auto id = a.call("session.create", {{"reasoning", {{"effort", "high"}}}}).at("id");
        a.call("session.subscribe", {{"session", id}});
        auto send = [&](const char * text) {
            a.call("session.send", {{"session", id}, {"content", text}});
            CHECK(a.next("done")["reason"] == "complete");
        };
        send("effort");
        CHECK(fails([&] { a.call("session.update", {{"session", id}, {"reasoning", {{"effort", "low"}, {"budget", -2}}}}); }));
        a.call("session.update", {{"session", id}, {"reasoning", {{"effort", "low"}, {"budget", 512}}}});
        send("budget");
        a.call("session.update", {{"session", id}, {"reasoning", {{"effort", "off"}}}});
        send("off");
        CHECK(!a.call("session.update", {{"session", id}, {"model", "other"}}).contains("reasoning"));
    }
    std::string id;
    std::string parent;
    std::string other;
    {
        agent_native_sessions sessions(params, dir.string());
        test_client a{sessions};
        test_client b{sessions};
        id = a.call("session.create", {{"system", "test"}}).at("id");
        CHECK(b.read().at("params").at("id") == id);
        a.call("session.subscribe", {{"session", id}});
        CHECK(a.next("message").at("seq") == 1);
        a.next("snapshot");
        a.call("session.send", {{"session", id}, {"content", "first"}});
        parent = a.next("message").at("id");
        CHECK(a.next("timings").at("progress").at("processed") == 60);
        CHECK(a.next("text").at("delta") == "partial");
        std::thread reader([&] {
            json msg;
            CHECK(!sessions.receive(*a.peer, msg));
        });
        sessions.disconnect(*a.peer);
        reader.join();
        b.call("session.subscribe", {{"session", id}, {"since", 2}});
        auto snap = b.next("snapshot");
        CHECK(snap.at("partial").at("text") == "partial");
        CHECK(!snap.at("partial").contains("progress"));
        other = b.call("session.create").at("id");
        b.call("session.subscribe", {{"session", other}});
        b.next("snapshot");
        json image = {{"type", "image_url"}, {"image_url", {{"url", "data:image/png;base64,AA=="}}}};
        b.call("session.send", {{"session", other}, {"content", {image}}});
        CHECK(b.next("permission").at("args").at("path") == "no");
        CHECK(!fs::exists(dir / "no"));
        {
            std::lock_guard<std::mutex> guard(mu);
            finish = true;
            cv.notify_all();
        }
        auto reply = b.next("message");
        CHECK(reply.at("seq") == 3 && reply.at("message").at("content") == "partial answer");
        b.next("done");
        sessions.disconnect(*b.peer);
        json msg;
        CHECK(!sessions.receive(*b.peer, msg, 0));
    }
    auto log = dir / id / "history.jsonl";
    auto size = fs::file_size(log);
    std::ofstream(log, std::ios::app) << "{\"seq\":";
    {
        agent_native_sessions sessions(params, dir.string(), 0);
        CHECK(fs::file_size(log) == size);
        auto peer = sessions.connect();
        CHECK(sessions.request(*peer, "session.list").size() == 2);
        auto meta = sessions.request(*peer, "session.subscribe", {{"session", other}});
        CHECK(meta.at("status") == "interrupted" && meta.at("seq") == 3);
        json replay;
        CHECK(sessions.receive(*peer, replay, 1000));
        CHECK(replay["params"]["data"]["message"]["content"][0]["image_url"]["url"] == "data:image/png;base64,AA==");
        CHECK(fs::exists(dir / other / "attachments" / "1-0"));
        CHECK(sessions.receive(*peer, replay, 1000));
        CHECK(sessions.receive(*peer, replay, 1000));
        CHECK(replay["params"]["data"]["message"]["tool_call_id"] == "call1");
        sessions.request(*peer, "session.unsubscribe", {{"session", other}});
        sessions.request(*peer, "session.delete", {{"session", other}});
        CHECK(!fs::exists(dir / other));
        sessions.request(*peer, "session.update", {{"session", id}, {"head", parent}, {"title", "test"}});
        sessions.request(*peer, "session.subscribe", {{"session", id}, {"since", 2}});
        sessions.request(*peer, "session.send", {{"session", id}, {"content", "branch"}});
        std::vector<json> records;
        json msg;
        while (sessions.receive(*peer, msg, 5000)) {
            auto data = msg.at("params");
            if (data.value("type", "") == "message") {
                records.push_back(data.at("data"));
            }
            if (data.value("type", "") == "done") {
                break;
            }
        }
        CHECK(records.size() == 3 && records[0]["seq"] == 3 && records[1]["seq"] == 4);
        CHECK(records[0]["parent"] == parent && records[1]["parent"] == parent);
        CHECK(records[2]["message"]["content"] == "new answer");
        test_client reader{sessions};
        auto current = reader.call("session.create", {{"title", "answer"}}).at("id");
        reader.call("session.create", {{"system", "answer"}});
        reader.call("session.subscribe", {{"session", current}});
        reader.call("session.send", {{"session", current}, {"content", "search"}, {"tools", {"search_sessions", "get_datetime"}}, {"sampling", {{"top_k", 8}}}});
        CHECK(reader.next("done").at("reason") == "complete");
    }
    json image = {{"type", "image_url"}, {"image_url", {{"url", "data:image/png;base64,AA=="}}}};
    std::string compact;
    {
        agent_native_sessions sessions(params, dir.string());
        test_client a{sessions};
        other = a.call("session.create").at("id");
        a.call("session.subscribe", {{"session", other}});
        a.call("session.send", {{"session", other}, {"content", {image}}});
        auto request = a.next("permission");
        a.call("session.permission", {{"session", other}, {"id", request.at("id")}, {"option", "reject_always"}});
        a.next("done");
        compact = a.call("session.create", {{"system", "test"}, {"compaction_prompt", "summarize now"}}).at("id");
        a.call("session.subscribe", {{"session", compact}});
        a.call("session.send", {{"session", compact}, {"content", std::string(1000, 'x')}, {"sampling", {{"temperature", 0.3}}}, {"tools", json::array()}});
        a.next("done");
        CHECK(json::parse(std::ifstream(dir / compact / "metadata.json")).at("seq") == 4);
    }
    {
        agent_native_sessions sessions(params, dir.string());
        test_client a{sessions};
        a.call("session.subscribe", {{"session", compact}});
        a.call("session.update", {{"session", compact}, {"auto_compact", false}});
        a.call("session.send", {{"session", compact}, {"content", "after summary"}});
        a.next("done");
        a.call("session.subscribe", {{"session", other}});
        a.call("session.send", {{"session", other}, {"content", {image}}});
        a.next("done");
        CHECK(!fs::exists(dir / "no"));
        a.call("session.permissions.reset", {{"session", other}});
        a.call("session.send", {{"session", other}, {"content", {image}}});
        CHECK(a.next("permission").at("args").at("path") == "no");
    }
    {
        auto delegated = params;
        delegated.mcp_servers_json = json{{"mcpServers", {{"remote", {{"url", params.base_url + "/mcp"}}}}}}.dump();
        agent_native_sessions sessions(delegated, dir.string());
        test_client a{sessions};
        auto task = a.call("session.create", {{"system", "system rules"}, {"model", "test-model"}}).at("id");
        a.call("session.subscribe", {{"session", task}});
        a.next("snapshot");
        json send = {{"session", task}, {"content", "delegate"}, {"tools", {"subagent", "get_datetime", "write_file", "exec_shell_command", "fork_session", "remote_echo"}},
                     {"sampling", {{"top_k", 7}}}};
        a.call("session.send", send);
        CHECK(a.next("message")["message"]["content"] == "delegate");
        CHECK(a.next("message")["message"]["tool_calls"][0]["function"]["name"] == "subagent");
        auto started = a.next("subagent");
        CHECK(started["event"] == "start" && started["tool_call_id"] == "task" && started["message"]["content"] == "inspect");
        CHECK(started.contains("session_id") && !started["session_id"].get<std::string>().empty());
        const auto sub_id = started["session_id"].get<std::string>();
        auto explore_request = a.next("permission");
        CHECK(explore_request["subagent_call_id"] == "task" && explore_request["args"]["path"] == "forbidden");
        a.call("session.permission", {{"session", task}, {"id", explore_request.at("id")}, {"option", "reject_once"}});
        auto tool_msg = a.next("message");
        CHECK(tool_msg["message"]["content"] == "child answer");
        CHECK(tool_msg.value("subagent_session_id", "") == sub_id);
        CHECK(tool_msg.contains("subagent") && tool_msg["subagent"].is_array() && tool_msg["subagent"].size() >= 2);
        CHECK(tool_msg["subagent"][0]["role"] == "user" && tool_msg["subagent"][0]["content"] == "inspect");
        CHECK(a.next("message")["message"]["content"] == "parent answer");
        CHECK(a.next("done")["reason"] == "complete");
        // hidden subagent sub-session is excluded from default session.list, but visible with include_hidden + parent_id
        for (const auto & item : a.call("session.list")) {
            CHECK(item.at("id") != sub_id);
        }
        auto hidden_children = a.call("session.list", {{"parent_id", task}, {"include_hidden", true}});
        CHECK(hidden_children.size() == 1 && hidden_children[0]["id"] == sub_id);
        CHECK(hidden_children[0]["hidden"] == true && hidden_children[0]["kind"] == "subagent");
        auto sub_history = a.call("session.history", {{"session", sub_id}});
        CHECK(sub_history.size() >= 4);
        // resume the hidden subagent sub-session via resume_id
        send["content"] = "resume:" + sub_id;
        a.call("session.send", send);
        CHECK(a.next("message")["message"]["content"] == "resume:" + sub_id);
        CHECK(a.next("message")["message"]["tool_calls"][0]["function"]["name"] == "subagent");
        auto resumed_tool = a.next("message");
        CHECK(resumed_tool["message"]["content"] == "resumed child answer");
        CHECK(resumed_tool.value("subagent_session_id", "") == sub_id);
        CHECK(a.next("message")["message"]["content"] == "resumed parent answer");
        CHECK(a.next("done")["reason"] == "complete");
        send["content"] = "edit";
        a.call("session.send", send);
        auto permission = a.next("permission");
        CHECK(permission["args"]["path"] == "forbidden" && permission["subagent_call_id"] == "task");
        a.call("session.permission", {{"session", task}, {"id", permission.at("id")}, {"option", "reject_once"}});
        CHECK(a.next("done")["reason"] == "complete");
        a.call("session.send", send);
        CHECK(a.next("permission")["args"]["path"] == "forbidden");
        a.call("session.cancel", {{"session", task}});
        CHECK(a.next("done")["reason"] == "aborted");
        CHECK(!fs::exists(dir / "forbidden"));
        auto parallel = a.call("session.create", {{"system", "system rules"}, {"model", "test-model"}}).at("id");
        a.call("session.subscribe", {{"session", parallel}});
        a.next("snapshot");
        a.call("session.send", {{"session", parallel}, {"content", "parallel"}, {"tools", {"subagent", "get_datetime"}}});
        CHECK(a.next("message")["message"]["content"] == "parallel");
        auto parent_calls = a.next("message");
        CHECK(parent_calls["message"]["tool_calls"].size() == 2);
        auto par1_msg = a.next("message");
        CHECK(par1_msg["message"]["tool_call_id"] == "par1" && par1_msg["message"]["content"] == "answer_a");
        CHECK(par1_msg.contains("subagent") && par1_msg["subagent"][0]["content"] == "par_a");
        const auto par1_sub = par1_msg.value("subagent_session_id", "");
        CHECK(!par1_sub.empty());
        auto par2_msg = a.next("message");
        CHECK(par2_msg["message"]["tool_call_id"] == "par2" && par2_msg["message"]["content"] == "answer_b");
        CHECK(par2_msg.contains("subagent") && par2_msg["subagent"][0]["content"] == "par_b");
        const auto par2_sub = par2_msg.value("subagent_session_id", "");
        CHECK(!par2_sub.empty() && par2_sub != par1_sub);
        CHECK(a.next("message")["message"]["content"] == "both parallel answers");
        CHECK(a.next("done")["reason"] == "complete");
        // create visible nested sub-session inheriting parent model
        auto nested = a.call("session.create", {{"parent_id", parallel}, {"title", "Nested child"}});
        const auto nested_id = nested.at("id").get<std::string>();
        CHECK(nested["parent_id"] == parallel && nested["kind"] == "subsession" && nested["hidden"] == false);
        CHECK(nested["model"] == "test-model");
        // promote hidden subagent to visible sub-session, then detach to top-level
        auto promoted = a.call("session.update", {{"session", par1_sub}, {"hidden", false}, {"kind", "subsession"}});
        CHECK(promoted.at("order") > nested.at("order") && promoted["hidden"] == false && promoted["kind"] == "subsession" && promoted["parent_id"] == parallel);
        auto detached = a.call("session.update", {{"session", par1_sub}, {"parent_id", ""}});
        CHECK(detached["parent_id"] == "" && detached["kind"] == "session");
        // deleting parent cascade-deletes owned visible and hidden sub-sessions, leaving detached sessions intact
        a.call("session.delete", {{"session", parallel}});
        CHECK(!fs::exists(dir / parallel));
        CHECK(!fs::exists(dir / nested_id));
        CHECK(!fs::exists(dir / par2_sub));
        CHECK(fs::exists(dir / par1_sub));
    }
    inference.stop();
    listener.join();
    fs::remove_all(dir);
    std::cout << "session tests passed\n";
}
