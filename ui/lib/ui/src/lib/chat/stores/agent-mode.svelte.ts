/**
 * agentMode - What of the agent features is on
 *
 * A build that has them (see AGENT_ENABLED) always runs the agentic loop.
 * llama-server's own tools (files and commands on its machine) and the working
 * folder come only in a build that uses them (see SERVER_TOOLS_ENABLED), when
 * the server offers the agent features: its built-in tools or its proxy, which
 * `--agent` turns on together. The tools that run in the browser come with
 * them, or with Enable MCP, which also switches MCP on any llama-server.
 * Without either the model gets no tools.
 *
 * The server says what it offers in two places: `/props` reports the proxy,
 * and `/tools` lists the built-in tools, which the tools store reports here.
 */

import { AGENT_ENABLED, SERVER_TOOLS_ENABLED } from '#lib/chat/constants/app.constants.ts';
import { serverStore } from '#lib/chat/stores/llama-server.svelte.ts';

class AgentMode {
	/** Set by the tools store once the server has listed its built-in tools. */
	serverHasTools = $state(false);

	/** Set by the tools store once the server has answered about its tools, either way. */
	serverToolsKnown = $state(false);

	/**
	 * What the chat form shows: the agent controls under it or the model in it. It follows
	 * `fromServer`, except while a server change is being staged (see the root layout): then it
	 * holds until the new tools and models are in, so the form changes once, smoothly.
	 */
	shown = $state<boolean | null>(null);

	/** The agentic loop runs. The model gets tools only with `fromServer` or Enable MCP. */
	get enabled(): boolean {
		return AGENT_ENABLED;
	}

	/** llama-server offers its tools or its proxy, and the build uses them: the working folder and the approvals show. */
	get fromServer(): boolean {
		return this.offeredWith(this.serverHasTools);
	}

	get presented(): boolean {
		return this.shown ?? this.fromServer;
	}

	/** True once the server has said what it offers, so a page can act on `fromServer` being false. */
	get settled(): boolean {
		return !AGENT_ENABLED || (serverStore.props !== null && this.serverToolsKnown);
	}

	/** Whether the server offers the agent features, given whether it has built-in tools. */
	offeredWith(serverHasTools: boolean): boolean {
		return (
			AGENT_ENABLED &&
			SERVER_TOOLS_ENABLED &&
			(serverHasTools || (serverStore.props?.cors_proxy_enabled ?? false))
		);
	}
}

export const agentMode = new AgentMode();
