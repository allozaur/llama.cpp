import { AGENT_SOCKET_PATH } from '#lib/constants/agent-mode.constants.ts';
import { AGENT_ENABLED } from '#lib/constants/app.constants.ts';
import { AGENT_INTRO_SEEN_LOCALSTORAGE_KEY } from '#lib/constants/storage.constants.ts';
import { createAgentCore } from '#lib/services/agent-core.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';
import { isAgentPath } from '#lib/utils/app-path.ts';
import { toast } from 'svelte-sonner';

class AgentMode {
	/** The page is the agent UI, at `/agent`: always in Agent mode. The chat UI never is. */
	readonly agentUi = typeof location !== 'undefined' && isAgentPath();
	/** The agent UI opens for the first time: the intro shows before anything else. */
	introPending = $state(
		AGENT_ENABLED &&
			this.agentUi &&
			localStorage.getItem(AGENT_INTRO_SEEN_LOCALSTORAGE_KEY) === null
	);
	private browserFailed = $state(false);

	/** The chosen environment offers an agent: the app's own llama-server, or an added one. */
	get available() {
		if (!AGENT_ENABLED || !this.agentUi) return false;

		const added = agentServers.active;

		// an added one was paired with its agent: it has one until it says otherwise
		return added ? agentServers.states[added.base]?.agent !== false : this.home;
	}

	/** The agentic loop runs. The model gets tools only with `fromServer` or Enable MCP. */
	get enabled(): boolean {
		return AGENT_ENABLED && !this.server && !this.browserFailed;
	}

	/** llama-server offers its tools or its proxy: the interface shows tools, MCP and their settings. */
	get fromServer(): boolean {
		return this.enabled && (this.home || !!serverStore.props?.cors_proxy_enabled);
	}

	/** The app's own llama-server offers an agent, and with it the tools the tab's agent calls. */
	get home() {
		return AGENT_ENABLED && serverStore.props?.agent_enabled === true;
	}

	get key() {
		return `agent-mode:${new URL(agentServers.agentUrl(AGENT_SOCKET_PATH), window.location.href).href}`;
	}

	/** The tab connects to MCP servers: beside the browser's agent, and beside a server's as well. */
	get mcp(): boolean {
		return this.enabled || (AGENT_ENABLED && this.server);
	}

	/** The chat runs on an environment's computer: in the agent UI always, in the chat UI never. */
	get server(): boolean {
		return AGENT_ENABLED && this.agentUi;
	}

	/** True once the server has said what it offers, so a page can act on `fromServer` being false. */
	get settled(): boolean {
		return !AGENT_ENABLED || serverStore.props !== null;
	}

	async createBrowserCore() {
		if (!this.enabled) return null;

		try {
			return await createAgentCore();
		} catch (error) {
			if (!this.browserFailed) {
				this.browserFailed = true;
				console.error('Failed to load the browser agent:', error);
				toast.error('Browser agent unavailable. You can still chat without tools.', {
					description: error instanceof Error ? error.message : String(error)
				});
			}

			return null;
		}
	}

	dismissIntro() {
		this.introPending = false;
		localStorage.setItem(AGENT_INTRO_SEEN_LOCALSTORAGE_KEY, 'true');
	}
}

export const agentMode = new AgentMode();
