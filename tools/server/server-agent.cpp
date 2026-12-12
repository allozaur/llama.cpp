#include "server-agent.h"

#include "common.h"
#include "log.h"

#include <filesystem>
#include <fstream>
#include <queue>
#include <sstream>
#include <unordered_set>

static constexpr const char * AGENT_PI          = "pi";
static constexpr const char * AGENT_PI_LABEL    = "Pi";
static constexpr const char * AGENT_PI_COMMAND  = "pi";
// Pi's built-in provider for llama-server, which reads the server from LLAMA_BASE_URL
static constexpr const char * AGENT_PI_PROVIDER = "llama.cpp";
static constexpr size_t AGENT_MAX_SESSIONS  = 8;                // children at once: one more stops the one unused longest
static constexpr size_t AGENT_LOG_MAX_BYTES = 64 * 1024 * 1024; // a run that wrote more cannot be replayed

// the client's answer to Pi's project trust question, which the extension hands to Pi: "yes" or "no", and "1" to save it
static constexpr const char * AGENT_PI_TRUST_ENV          = "LLAMA_PROJECT_TRUST";
static constexpr const char * AGENT_PI_TRUST_REMEMBER_ENV = "LLAMA_PROJECT_TRUST_REMEMBER";
// what Pi only loads from a trusted folder (`hasTrustRequiringProjectResources` in Pi), under its `.pi` folder
static const std::vector<std::string> AGENT_PI_TRUSTED_RESOURCES = {
    "settings.json", "mcp.json", "extensions", "skills", "prompts", "themes", "SYSTEM.md", "APPEND_SYSTEM.md",
};

// what the app may send the agent. Pi's `bash` command, a shell with no model and no permission prompt, is not one of them
static constexpr const char * AGENT_PI_DIALOG_RESPONSE = "extension_ui_response";
static constexpr const char * AGENT_PI_SET_MODEL       = "set_model";
static const std::unordered_set<std::string> AGENT_PI_COMMANDS = {
    "abort", AGENT_PI_DIALOG_RESPONSE, "get_messages", "new_session", "prompt", AGENT_PI_SET_MODEL,
};

// A Pi extension loaded into every session, for what Pi's RPC mode has no command for. The app reads both by name.
// - permissions: Pi has no permission system, so this asks the client before each tool call, in a confirm dialog
// - trust: Pi's RPC mode can't ask whether to trust a folder's project files, so the client asks, and the relay
//   passes the answer in the environment
// - tools: the `llama-harness-tools` command reports Pi's tools in a notification. With an argument, the JSON
//   {"active": [names], "client": [definitions]}, it first registers the client's own tools, which the client runs
//   when asked in an input dialog, and makes the named tools the active ones
static constexpr const char * AGENT_PI_EXTENSION = R"JS(
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const PERMISSION_DIALOG_TITLE = 'llama-harness:tool-permission';
const CLIENT_TOOL_DIALOG_TITLE = 'llama-harness:client-tool';
const TOOLS_COMMAND = 'llama-harness-tools';
const TOOLS_NOTIFICATION_PREFIX = 'llama-harness:tools ';
// the instructions Pi reads from its own folder, read here from the conversation's other folders
const CONTEXT_FILE_NAMES = ['AGENTS.md', 'CLAUDE.md'];
const FOLDERS_SECTION = 'folders';
const TRUST_ENV = 'LLAMA_PROJECT_TRUST';
const TRUST_REMEMBER_ENV = 'LLAMA_PROJECT_TRUST_REMEMBER';

// a folder as the model works on it: its worktree copy and branch, when it has one
function folderLine({ branch, folder, path }) {
	return branch ? `- ${folder}, as its worktree copy ${path} on branch ${branch}: work in the copy` : `- ${folder}`;
}

function foldersSection(folders) {
	if (folders.length === 1) {
		const [{ branch, folder, path }] = folders;

		return `You work in ${path}, a worktree of ${folder} on branch ${branch}: change files there, not in ${folder}.`;
	}

	return [
		'You work in these folders. Commands and relative paths run in the first; reach the others by absolute path.',
		...folders.map(folderLine)
	].join('\n');
}

function contextFilesOf(path) {
	return CONTEXT_FILE_NAMES.map((name) => join(path, name))
		.filter((file) => existsSync(file))
		.map((file) => ({ content: readFileSync(file, 'utf8'), path: file }));
}

export default function llamaChat(pi) {
	// the tools the client runs itself, e.g. the browser's: it also asks for permission itself
	const clientTools = new Map();
	// the conversation's folders, Pi's own first, as the client sends them with each prompt
	let folders = [];

	function registerClientTool({ description, name, parameters }) {
		const definition = JSON.stringify({ description, parameters });

		// a tool whose description or schema changed is registered again
		if (clientTools.get(name) === definition) return;

		clientTools.set(name, definition);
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
				const { active, client = [], folders: sent } = JSON.parse(args);

				client.forEach(registerClientTool);
				if (sent) folders = sent;
				pi.setActiveTools(active);
			}

			const tools = pi
				.getAllTools()
				.filter((tool) => tool.exposure !== 'hidden' && !clientTools.has(tool.name))
				.map((tool) => ({ description: tool.description, name: tool.name, parameters: tool.parameters }));

			ctx.ui.notify(TOOLS_NOTIFICATION_PREFIX + JSON.stringify({ active: pi.getActiveTools(), tools }), 'info');
		}
	});

	// no answer leaves it to Pi: a saved decision, else its default
	pi.on('project_trust', async () => {
		const trusted = process.env[TRUST_ENV];

		if (trusted !== 'yes' && trusted !== 'no') return { trusted: 'undecided' };

		return { remember: process.env[TRUST_REMEMBER_ENV] === '1', trusted };
	});

	// one folder outside a worktree is Pi's own, which its prompt names already
	pi.on('before_agent_start', async (event) => {
		const options = event.systemPromptOptions;

		if (folders.length > 1 || folders[0]?.branch) {
			options.sections[FOLDERS_SECTION] = foldersSection(folders);
		} else {
			delete options.sections[FOLDERS_SECTION];
		}

		const loaded = new Set(options.contextFiles.map(({ path }) => path));

		for (const { path } of folders.slice(1)) {
			for (const file of contextFilesOf(path)) {
				if (!loaded.has(file.path)) options.contextFiles.push(file);
			}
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

// the user's own folder for what the agent reads and stores: nobody else can write there
static std::filesystem::path agent_home() {
    std::string home = common_get_env("HOME");
    if (home.empty()) {
        home = common_get_env("USERPROFILE");
    }
    return std::filesystem::path(home) / ".llama";
}

// the file Pi keeps a session in, its newest when there are several: none for a new session
static std::filesystem::path agent_session_file(const std::filesystem::path & dir, const std::string & id) {
    std::error_code ec;
    std::filesystem::path newest;
    std::filesystem::file_time_type newest_time;
    const std::string suffix = "_" + id + ".jsonl";
    for (const auto & entry : std::filesystem::directory_iterator(dir, ec)) {
        const std::string name = entry.path().filename().string();
        if (!entry.is_regular_file(ec) || !string_ends_with(name, suffix)) {
            continue;
        }
        const auto time = entry.last_write_time(ec);
        if (newest.empty() || time > newest_time) {
            newest      = entry.path();
            newest_time = time;
        }
    }
    return newest;
}

// moves a session to the folder it runs in now: Pi keeps a session's folder in the file's first
// line, and resumes it in that folder, history and all; false if the file can't be read or written
static bool agent_move_session(const std::filesystem::path & file, const std::string & cwd) {
    std::ifstream in(file, std::ios::binary);
    std::string header;
    if (!std::getline(in, header)) {
        return false;
    }
    json head;
    try {
        head = json::parse(header);
    } catch (const std::exception &) {
        return false;
    }
    if (!head.is_object()) {
        return false;
    }
    if (json_value(head, "cwd", std::string()) == cwd) {
        return true;
    }
    head["cwd"] = cwd;
    std::stringstream rest;
    rest << in.rdbuf();
    in.close();
    const std::filesystem::path moved = file.string() + ".moving";
    {
        std::ofstream out(moved, std::ios::binary | std::ios::trunc);
        out << head.dump() << "\n" << rest.str();
        if (!out) {
            return false;
        }
    }
    std::error_code ec;
    std::filesystem::rename(moved, file, ec);
    return !ec;
}

// Pi's own folder, where it keeps its trust decisions: ~/.pi/agent, unless PI_CODING_AGENT_DIR moves it
static std::filesystem::path agent_pi_dir() {
    std::string dir = common_get_env("PI_CODING_AGENT_DIR");
    if (dir.empty()) {
        return agent_home().parent_path() / ".pi" / "agent";
    }
    if (dir == "~" || string_starts_with(dir, "~/")) {
        dir = agent_home().parent_path().string() + dir.substr(1);
    }
    return dir;
}

// whether Pi asks before it loads the folder's project files (`hasTrustRequiringProjectResources` in Pi)
static bool agent_needs_trust(const std::filesystem::path & dir) {
    std::error_code ec;
    for (const auto & resource : AGENT_PI_TRUSTED_RESOURCES) {
        if (std::filesystem::exists(dir / ".pi" / resource, ec)) {
            return true;
        }
    }
    // the user's own skills are always trusted
    const std::filesystem::path user_skills = agent_home().parent_path() / ".agents" / "skills";
    for (std::filesystem::path folder = dir;; folder = folder.parent_path()) {
        const std::filesystem::path skills = folder / ".agents" / "skills";
        if (skills != user_skills && std::filesystem::exists(skills, ec)) {
            return true;
        }
        if (folder == folder.parent_path()) {
            return false;
        }
    }
}

// whether Pi has a saved trust decision for the folder or one of its parents, in its trust.json
static bool agent_trust_decided(const std::filesystem::path & dir) {
    std::ifstream in(agent_pi_dir() / "trust.json", std::ios::binary);
    std::stringstream text;
    text << in.rdbuf();
    const json saved = json::parse_no_throw(text.str());
    if (saved.is_discarded() || !saved.is_object()) {
        return false;
    }
    for (std::filesystem::path folder = dir;; folder = folder.parent_path()) {
        if (saved.contains(folder.string()) && saved.at(folder.string()).is_boolean()) {
            return true;
        }
        if (folder == folder.parent_path()) {
            return false;
        }
    }
}

// the folder a session's child runs in: the client's, when it names one, else the server's own
static std::string agent_run_dir(const std::string & cwd) {
    std::error_code ec;
    if (!cwd.empty() && std::filesystem::path(cwd).is_absolute() && std::filesystem::is_directory(cwd, ec)) {
        return cwd;
    }
    return "";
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
    std::filesystem::create_directories(agent_home(), ec);
    extension_path = (agent_home() / "pi-extension.ts").string();
    std::ofstream(extension_path, std::ios::trunc) << AGENT_PI_EXTENSION;

    handle_events = [this](const server_http_req & req) -> server_http_res_ptr {
        const std::string id = req.get_param("id");
        if (!agent_valid_session_id(id)) {
            return agent_error(400, "invalid session id");
        }
        // ?replay=1 follows a run from its first record, e.g. after the page was reloaded, and starts nothing
        const bool replay = !req.get_param("replay").empty();
        const std::string dir = agent_run_dir(req.get_param("cwd"));
        // ?trust= answers Pi's project trust question: yes or no for this child, always or never to save it
        const std::string trust = req.get_param("trust");
        if (!replay && trust.empty()) {
            const auto running = find(id);
            std::error_code ec;
            const std::filesystem::path folder = std::filesystem::weakly_canonical(dir.empty() ? std::filesystem::current_path(ec) : std::filesystem::path(dir), ec);
            if ((!running || running->cwd != dir) && agent_needs_trust(folder) && !agent_trust_decided(folder)) {
                return agent_res(409, {
                    {"error", {{"message", "Pi asks whether to trust the project files in " + folder.string()}, {"type", "agent_trust"}}},
                    {"trust", {{"folder", folder.string()}}},
                });
            }
        }
        auto session = replay ? find(id) : start(id, dir, req.get_param("model"), !req.get_param("ephemeral").empty(), trust);
        if (replay && (!session || session->log_lost)) {
            return agent_error(404, "the session has no run to follow");
        }
        if (!session) {
            return agent_error(500, "Pi did not start. Install it with: npm install -g @earendil-works/pi-coding-agent");
        }

        // one listener per session: this one takes over
        const uint64_t gen = ++session->listener;
        session->listening.store(true);

        auto res = std::make_unique<server_http_res>();
        res->status       = 200;
        res->content_type = "application/x-ndjson; charset=utf-8";
        res->next = [session, gen, cursor = size_t(0), first = true, &req](std::string & output) mutable -> bool {
            if (first) {
                // sends the headers, so the app can go on to its first command
                first  = false;
                output = "\n";
                return true;
            }
            auto should_stop = [&] { return req.should_stop() || session->listener.load() != gen; };
            // the listener before this one may still be reading: it stops first
            std::lock_guard<std::mutex> read_lk(session->read_mutex);
            {
                std::lock_guard<std::mutex> lk(session->log_mutex);
                if (cursor < session->log.size()) {
                    output = session->log[cursor++] + "\n"; // an answered dialog is an empty line, which the app skips
                    return true;
                }
            }
            std::string line;
            if (!should_stop() && session->proc->from_server.read(line, should_stop, /* close_on_stop */ false)) {
                output = line + "\n";
                cursor = session->record(std::move(line));
                return true;
            }
            if (session->listener.load() == gen) {
                session->listening.store(false);
                if (session->ephemeral) {
                    session->proc->close();
                } else if (!req.should_stop()) {
                    // the pipe is closed: the agent is gone
                    output = safe_json_to_str({{"type", "bridge_error"}, {"message", "Pi exited. " + session->proc->diagnostics()}}) + "\n";
                }
            }
            return false;
        };
        return res;
    };

    handle_command = [this](const server_http_req & req) -> server_http_res_ptr {
        auto session = find(req.get_param("id"));
        if (!session) {
            return agent_error(409, "the session has no agent running");
        }
        json body;
        try {
            body = json::parse(req.body);
        } catch (const std::exception &) {
            return agent_error(400, "the command is not JSON");
        }
        const std::string type = body.is_object() ? json_value(body, "type", std::string()) : "";
        // the agent has other providers set up, with the user's own keys: it only runs this server's models
        if (!AGENT_PI_COMMANDS.count(type) || (type == AGENT_PI_SET_MODEL && json_value(body, "provider", std::string()) != AGENT_PI_PROVIDER)) {
            return agent_error(400, "the server does not relay this command");
        }
        if (type == AGENT_PI_DIALOG_RESPONSE) {
            session->answered(json_value(body, "id", std::string()));
        }
        // one record per line
        if (!session->proc->to_server.write(body.dump())) {
            return agent_error(409, "the agent stopped");
        }
        return agent_res(200, json::object());
    };
}

server_agent::~server_agent() {
    std::lock_guard<std::mutex> lk(mutex);
    for (auto & [id, session] : sessions) {
        session->listener++;
        session->proc->close();
    }
}

size_t server_agent_session::record(std::string line) {
    std::lock_guard<std::mutex> lk(log_mutex);
    log_bytes += line.size();
    if (log_bytes > AGENT_LOG_MAX_BYTES) {
        // the listener still gets the line, but nobody can follow the run from its start anymore
        log.clear();
        log_bytes = 0;
        log_lost  = true;
    }
    log.push_back(std::move(line));
    return log.size();
}

void server_agent_session::answered(const std::string & id) {
    // a replay must not ask again: the request's line is emptied, which keeps the listener's place in the log
    const std::string key = "\"id\":\"" + id + "\"";
    std::lock_guard<std::mutex> lk(log_mutex);
    for (auto & line : log) {
        if (!id.empty() && line.find(key) != std::string::npos && line.find("extension_ui_request") != std::string::npos) {
            line.clear();
        }
    }
}

std::shared_ptr<server_agent_session> server_agent::find(const std::string & id) {
    std::lock_guard<std::mutex> lk(mutex);
    auto it = sessions.find(id);
    if (it == sessions.end() || !it->second->proc->is_alive()) {
        return nullptr;
    }
    it->second->used = ++uses;
    return it->second;
}

std::shared_ptr<server_agent_session> server_agent::start(const std::string & id, const std::string & dir, const std::string & model, bool ephemeral, const std::string & trust) {
    std::error_code ec;

    std::lock_guard<std::mutex> lk(mutex);
    auto stop = [this](decltype(sessions)::iterator it) {
        it->second->listener++;
        it->second->proc->close();
        return sessions.erase(it);
    };
    for (auto it = sessions.begin(); it != sessions.end();) {
        it = it->second->proc->is_alive() ? std::next(it) : stop(it);
    }
    auto it = sessions.find(id);
    if (it != sessions.end()) {
        auto & session = it->second;
        // the agent works in the folder it started in: a conversation that moved gets a new child
        if (session->cwd == dir) {
            // a new run: what the last one wrote is not replayed
            std::lock_guard<std::mutex> log_lk(session->log_mutex);
            auto & pipe = session->proc->from_server;
            std::lock_guard<std::mutex> pipe_lk(pipe.mutex);
            std::queue<std::string>().swap(pipe.queue);
            session->log.clear();
            session->log_bytes = 0;
            session->log_lost  = false;
            session->used      = ++uses;
            return session;
        }
        stop(it);
    }
    if (sessions.size() >= AGENT_MAX_SESSIONS) {
        // the one unused longest that nobody listens to makes room: its conversation gets a new child later
        auto oldest = sessions.end();
        for (it = sessions.begin(); it != sessions.end(); ++it) {
            if (!it->second->listening.load() && (oldest == sessions.end() || it->second->used < oldest->second->used)) {
                oldest = it;
            }
        }
        if (oldest == sessions.end()) {
            return nullptr;
        }
        stop(oldest);
    }

    server_mcp_server_config config;
    config.name    = "agent:" + id;
    config.command = AGENT_PI_COMMAND;
    config.args    = {"--mode", "rpc", "--extension", extension_path};
    if (ephemeral) {
        config.args.push_back("--no-session");
    } else {
        // a conversation whose folder changed takes its session along: Pi would start an empty one
        const std::filesystem::path sessions_dir = agent_home() / "pi-sessions";
        const std::filesystem::path file = agent_session_file(sessions_dir, id);
        const std::string run_dir = dir.empty() ? std::filesystem::current_path(ec).string() : dir;
        config.args.insert(config.args.end(), {"--session-dir", sessions_dir.string()});
        if (!file.empty() && agent_move_session(file, run_dir)) {
            config.args.insert(config.args.end(), {"--session", file.string()});
        } else {
            config.args.insert(config.args.end(), {"--session-id", id});
        }
    }
    if (trust == "yes" || trust == "always" || trust == "no" || trust == "never") {
        config.env[AGENT_PI_TRUST_ENV]          = trust == "yes" || trust == "always" ? "yes" : "no";
        config.env[AGENT_PI_TRUST_REMEMBER_ENV] = trust == "always" || trust == "never" ? "1" : "0";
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
    session->used      = ++uses;
    if (!session->proc->start()) {
        return nullptr;
    }
    SRV_INF("agent: started %s for session %s in %s\n", AGENT_PI_COMMAND, id.c_str(), dir.empty() ? "." : dir.c_str());
    sessions[id] = session;
    return session;
}
