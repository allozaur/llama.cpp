#include "server-agent.h"

#include "common.h"
#include "log.h"

#include <filesystem>
#include <fstream>
#include <queue>
#include <unordered_set>

#ifdef _WIN32
#include <process.h>
#define agent_getpid _getpid
#else
#include <unistd.h>
#define agent_getpid getpid
#endif

static constexpr const char * AGENT_PI          = "pi";
static constexpr const char * AGENT_PI_LABEL    = "Pi";
static constexpr const char * AGENT_PI_COMMAND  = "pi";
// Pi's built-in provider for llama-server, which reads the server from LLAMA_BASE_URL
static constexpr const char * AGENT_PI_PROVIDER = "llama.cpp";
static constexpr int AGENT_IDLE_SECONDS = 600; // a session nobody listens to is stopped after this long

// what the app may send the agent. Pi's `bash` command, a shell with no model and no permission prompt, is not one of them
static const std::unordered_set<std::string> AGENT_PI_COMMANDS = {
    "abort", "extension_ui_response", "get_messages", "get_state", "new_session", "prompt", "set_model",
};

// A Pi extension loaded into every session, for what Pi's RPC mode has no command for. The app reads both by name.
// - permissions: Pi has no permission system, so this asks the client before each tool call, in a confirm dialog
// - tools: the `llama-harness-tools` command reports Pi's tools in a notification, after it made the tools named in
//   its argument (a JSON array) the active ones, when it has one
static constexpr const char * AGENT_PI_EXTENSION = R"JS(
const PERMISSION_DIALOG_TITLE = 'llama-harness:tool-permission';
const CLIENT_TOOL_DIALOG_TITLE = 'llama-harness:client-tool';
const TOOLS_COMMAND = 'llama-harness-tools';
const TOOLS_NOTIFICATION_PREFIX = 'llama-harness:tools ';

export default function llamaChat(pi) {
	// the tools the client runs itself, e.g. the browser's: it also asks for permission itself
	const clientTools = new Set();

	function registerClientTool({ description, name, parameters }) {
		if (clientTools.has(name)) return;

		clientTools.add(name);
		pi.registerTool({
			description,
			label: name,
			name,
			parameters,
			async execute(toolCallId, input, signal, onUpdate, ctx) {
				const answer = await ctx.ui.input(
					CLIENT_TOOL_DIALOG_TITLE,
					JSON.stringify({ input, toolCallId, toolName: name })
				);

				if (answer === undefined) throw new Error('The tool did not run.');

				const { content, isError } = JSON.parse(answer);

				if (isError) throw new Error(content);

				return { content: [{ type: 'text', text: content }], details: undefined };
			}
		});
	}

	pi.registerCommand(TOOLS_COMMAND, {
		description: 'Report the tools to the client, and set the active ones and the client\'s own',
		handler: async (args, ctx) => {
			if (args?.trim()) {
				const { active, client } = JSON.parse(args);

				client.forEach(registerClientTool);
				pi.setActiveTools(active);
			}

			const tools = pi
				.getAllTools()
				.filter((tool) => tool.exposure !== 'hidden' && !clientTools.has(tool.name))
				.map((tool) => ({ description: tool.description, name: tool.name, parameters: tool.parameters }));

			ctx.ui.notify(TOOLS_NOTIFICATION_PREFIX + JSON.stringify({ active: pi.getActiveTools(), tools }), 'info');
		}
	});

	pi.on('tool_call', async (event, ctx) => {
		if (clientTools.has(event.toolName)) return;

		const allowed = await ctx.ui.confirm(
			PERMISSION_DIALOG_TITLE,
			JSON.stringify({ input: event.input, toolCallId: event.toolCallId, toolName: event.toolName })
		);

		if (!allowed) return { block: true, reason: 'Tool execution was denied by the user.' };
	});
}
)JS";

static server_http_res_ptr agent_res(int status, const json & body) {
    auto res = std::make_unique<server_http_res>();
    res->status = status;
    res->data   = safe_json_to_str(body);
    return res;
}

static server_http_res_ptr agent_error(int status, const std::string & message) {
    return agent_res(status, {{"error", {{"message", message}, {"type", "agent_error"}}}});
}

// the agent's session ids: letters, digits, `.`, `_` and `-`, a letter or digit first and last
static bool agent_valid_session_id(const std::string & id) {
    if (id.empty() || id.size() > 128 || !std::isalnum(static_cast<unsigned char>(id.front())) || !std::isalnum(static_cast<unsigned char>(id.back()))) {
        return false;
    }
    return std::all_of(id.begin(), id.end(), [](unsigned char c) {
        return std::isalnum(c) || c == '.' || c == '_' || c == '-';
    });
}

static std::string agent_session_dir() {
    std::string home = common_get_env("HOME");
    if (home.empty()) {
        home = common_get_env("USERPROFILE");
    }
    return (std::filesystem::path(home) / ".llama" / "pi-sessions").string();
}

json server_agent::to_json() const {
    return {{"display_name", AGENT_PI_LABEL}, {"tool", name}, {"type", "agent"}};
}

bool server_agent::is_known(const std::string & name) {
    return name == AGENT_PI;
}

server_agent::server_agent(const std::string & name, const std::string & base_url) : name(name), base_url(base_url) {
    // Pi loads an extension from a file
    std::error_code ec;
    auto path = std::filesystem::temp_directory_path(ec) / ("llama-server-pi-extension-" + std::to_string(agent_getpid()) + ".ts");
    std::ofstream(path) << AGENT_PI_EXTENSION;
    extension_path = path.string();


    handle_events = [this](const server_http_req & req) -> server_http_res_ptr {
        const std::string id = req.get_param("id");
        if (!agent_valid_session_id(id)) {
            return agent_error(400, "invalid session id");
        }
        auto session = get_or_start(id, req.get_param("cwd"), req.get_param("model"), !req.get_param("ephemeral").empty());
        if (!session) {
            return agent_error(500, "Pi did not start. Install it with: npm install -g @earendil-works/pi-coding-agent");
        }

        // one listener per session: this one takes over, and starts from what the agent writes from now on
        const uint64_t gen = ++session->listener;
        {
            auto & pipe = session->proc->from_server;
            std::lock_guard<std::mutex> lk(pipe.mutex);
            std::queue<std::string>().swap(pipe.queue);
        }
        session->listening.store(true);

        auto res = std::make_unique<server_http_res>();
        res->status       = 200;
        res->content_type = "application/x-ndjson; charset=utf-8";
        res->next = [session, gen, first = true, &req](std::string & output) mutable -> bool {
            if (first) {
                // sends the headers, so the app can go on to its first command
                first  = false;
                output = "\n";
                return true;
            }
            const bool current = session->listener.load() == gen;
            auto should_stop   = [&] { return req.should_stop() || session->listener.load() != gen; };
            std::string line;
            if (current && session->proc->from_server.read(line, should_stop, /* close_on_stop */ false)) {
                output = std::move(line);
                output.push_back('\n');
                return true;
            }
            if (session->listener.load() == gen) {
                session->listening.store(false);
                session->last_used = std::chrono::steady_clock::now();
                if (!req.should_stop()) {
                    // the pipe is closed: the agent is gone
                    output = safe_json_to_str({{"type", "bridge_error"}, {"message", "Pi exited. " + session->proc->diagnostics()}}) + "\n";
                }
            }
            return false;
        };
        return res;
    };

    handle_command = [this](const server_http_req & req) -> server_http_res_ptr {
        std::shared_ptr<server_agent_session> session;
        {
            std::lock_guard<std::mutex> lk(mutex);
            auto it = sessions.find(req.get_param("id"));
            if (it != sessions.end()) {
                session = it->second;
            }
        }
        if (!session || !session->proc->is_alive()) {
            return agent_error(409, "the session has no agent running");
        }
        json body;
        try {
            body = json::parse(req.body);
        } catch (const std::exception &) {
            return agent_error(400, "the command is not JSON");
        }
        if (!body.is_object() || !AGENT_PI_COMMANDS.count(json_value(body, "type", std::string()))) {
            return agent_error(400, "the server does not relay this command");
        }
        // one record per line
        if (!session->proc->to_server.write(body.dump())) {
            return agent_error(409, "the agent stopped");
        }
        return agent_res(200, json::object());
    };
}

server_agent::~server_agent() {
    {
        std::lock_guard<std::mutex> lk(mutex);
        for (auto & [id, session] : sessions) {
            session->listener++;
            session->proc->close();
        }
        sessions.clear();
    }
    std::error_code ec;
    std::filesystem::remove(extension_path, ec);
}

void server_agent::reap() {
    const auto now = std::chrono::steady_clock::now();
    for (auto it = sessions.begin(); it != sessions.end();) {
        auto & session = it->second;
        const bool idle = !session->listening.load()
            && (session->ephemeral || now - session->last_used > std::chrono::seconds(AGENT_IDLE_SECONDS));
        if (idle || !session->proc->is_alive()) {
            session->listener++;
            session->proc->close();
            it = sessions.erase(it);
        } else {
            ++it;
        }
    }
}

std::shared_ptr<server_agent_session> server_agent::get_or_start(const std::string & id, const std::string & cwd, const std::string & model, bool ephemeral) {
    std::error_code ec;
    const bool has_cwd = !cwd.empty() && std::filesystem::path(cwd).is_absolute() && std::filesystem::is_directory(cwd, ec);
    const std::string dir = has_cwd ? cwd : "";

    std::lock_guard<std::mutex> lk(mutex);
    auto it = sessions.find(id);
    if (it != sessions.end()) {
        // the agent works in the folder it started in: a conversation that moved gets a new child
        if (it->second->proc->is_alive() && it->second->cwd == dir) {
            return it->second;
        }
        it->second->listener++;
        it->second->proc->close();
        sessions.erase(it);
    }
    reap();

    server_mcp_server_config config;
    config.name    = "agent:" + id;
    config.command = AGENT_PI_COMMAND;
    config.args    = {"--mode", "rpc", "--extension", extension_path};
    if (ephemeral) {
        config.args.push_back("--no-session");
    } else {
        config.args.insert(config.args.end(), {"--session-dir", agent_session_dir(), "--session-id", id});
    }
    if (!model.empty()) {
        config.args.insert(config.args.end(), {"--provider", AGENT_PI_PROVIDER, "--model", model});
    }
    config.env["LLAMA_BASE_URL"] = base_url;
    config.cwd = dir;

    auto session = std::make_shared<server_agent_session>();
    session->proc      = std::make_shared<server_mcp_stdio>(config);
    session->cwd       = dir;
    session->ephemeral = ephemeral;
    session->last_used = std::chrono::steady_clock::now();
    if (!session->proc->start()) {
        return nullptr;
    }
    SRV_INF("agent: started %s for session %s in %s\n", AGENT_PI_COMMAND, id.c_str(), dir.empty() ? "." : dir.c_str());
    sessions[id] = session;
    return session;
}
