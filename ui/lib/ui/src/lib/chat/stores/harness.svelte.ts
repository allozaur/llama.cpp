/**
 * harnessStore - What runs the agentic loop
 *
 * Llama Harness, in the browser, unless llama-server was started with a coding agent
 * (`llama serve --agent pi`, experimental): then the agent runs every conversation on the
 * server's machine, with its own tools. The choice is the server's: its tools listing names the agent.
 */

import { AGENT_ENABLED } from '#lib/chat/constants/app.constants.ts';
import { SERVER_AGENTS } from '#lib/chat/constants/index.ts';
import { browser } from '$app/env';

export interface ServerAgent {
	id: string;
	label: string;
}

class HarnessStore {
	/** Settles once the server has listed its tools, the agent among them. A flow waits for it. */
	ready: Promise<void> = Promise.resolve();

	private _agent = $state<ServerAgent | null>(null);
	private resolveReady: () => void = () => {};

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

		this.ready = new Promise((resolve) => {
			this.resolveReady = resolve;
		});
	}

	/** Called by the tools store with the agent the server's tools listing names. */
	set(agent: ServerAgent | null): void {
		// an agent the app has no adapter for runs nothing
		this._agent = agent && SERVER_AGENTS.includes(agent.id) ? agent : null;
	}

	/** Called by the tools store once the server has answered, either way. */
	settle(): void {
		this.resolveReady();
	}
}

export const harnessStore = new HarnessStore();
