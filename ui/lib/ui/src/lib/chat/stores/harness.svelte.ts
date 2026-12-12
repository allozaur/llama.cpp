/**
 * harnessStore - What runs the agentic loop
 *
 * Llama Harness, in the browser, unless llama-server was started with a coding agent
 * (`llama serve --agent pi`, experimental): then the agent runs every conversation on the
 * server's machine, with its own tools. The choice is the server's, so the app only asks.
 */

import { AGENT_ENABLED } from '#lib/chat/constants/app.constants.ts';
import { API_AGENT, SERVER_AGENTS } from '#lib/chat/constants/index.ts';
import { getJsonHeaders } from '#lib/chat/utils/api-headers.ts';
import { serverUrl } from '#lib/chat/utils/server-config.ts';
import { browser } from '$app/env';

export interface ServerAgent {
	id: string;
	label: string;
}

class HarnessStore {
	/** Settles once the server has answered. A flow waits for it. */
	ready: Promise<void> = Promise.resolve();

	private _agent = $state<ServerAgent | null>(null);

	/** The agent that runs the conversations, or null for Llama Harness. */
	get agent(): ServerAgent | null {
		return this._agent;
	}

	get isHosted(): boolean {
		return this._agent !== null;
	}

	/** The agent's name, e.g. "Pi". */
	get label(): string | null {
		return this._agent?.label ?? null;
	}

	initialize(): void {
		if (!browser || !AGENT_ENABLED) return;

		this.ready = this.load();
	}

	private async load(): Promise<void> {
		try {
			// a server without an agent has no such route
			const response = await fetch(serverUrl(API_AGENT), { headers: getJsonHeaders() });
			const { agent } = response.ok
				? ((await response.json()) as { agent?: ServerAgent })
				: { agent: undefined };

			// an agent the app has no adapter for runs nothing
			this._agent = agent && SERVER_AGENTS.includes(agent.id) ? agent : null;
		} catch {
			this._agent = null;
		}
	}
}

export const harnessStore = new HarnessStore();
