/**
 * agenticMode - What of the agentic features is on
 *
 * A build that has them (see AGENTIC_ENABLED) always runs the agentic loop,
 * with the tools that run in the browser: they are on, and only Settings >
 * Tools lists them. Tools in the + menu, MCP and the Agentic settings show only
 * when llama-server offers the agentic features: its built-in tools or its
 * proxy, which `--agent` turns on together.
 *
 * The server says what it offers in two places: `/props` reports the proxy,
 * and `/tools` lists the built-in tools, which the tools store reports here.
 */

import { AGENTIC_ENABLED } from '#lib/constants/app.constants.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';

class AgenticMode {
	/** Set by the tools store once the server has listed its built-in tools. */
	serverHasTools = $state(false);

	/** Set by the tools store once the server has answered about its tools, either way. */
	serverToolsKnown = $state(false);

	/** The loop runs and the model gets tools, the browser's own at least. */
	get enabled(): boolean {
		return AGENTIC_ENABLED;
	}

	/** llama-server offers its tools or its proxy: the interface shows tools, MCP and their settings. */
	get fromServer(): boolean {
		return (
			AGENTIC_ENABLED && (this.serverHasTools || (serverStore.props?.cors_proxy_enabled ?? false))
		);
	}

	/** True once the server has said what it offers, so a page can act on `fromServer` being false. */
	get settled(): boolean {
		return !AGENTIC_ENABLED || (serverStore.props !== null && this.serverToolsKnown);
	}
}

export const agenticMode = new AgenticMode();
