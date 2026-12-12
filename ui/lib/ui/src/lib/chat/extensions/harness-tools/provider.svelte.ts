/**
 * The tools of the coding agent that runs the conversations, e.g. Pi's (proof of concept). The
 * agent runs them itself, on its machine, so this provider only lists them, for the tools panel,
 * the tool policy of a conversation and the permission gate.
 */

import { listPiTools, openPiSession, type PiToolInfo } from '#lib/chat/agents/pi/index.ts';
import {
	HARNESS_TOOL_DEFAULTS_LOCALSTORAGE_KEY,
	PI_TOOLS_SESSION_ID,
	TOOL_SERVER_LABELS
} from '#lib/chat/constants/index.ts';
import { ToolCallType, ToolSource } from '#lib/chat/enums/index.ts';
import type { ToolProvider } from '#lib/chat/extensions/points/tools.ts';
import { harnessStore } from '#lib/chat/stores/harness.svelte.ts';
import { toolsStore } from '#lib/chat/stores/tools.svelte.ts';
import type { OpenAIToolDefinition } from '#lib/chat/types/index.ts';

// the schema of a tool that takes no argument
const EMPTY_PARAMETERS = { properties: {}, type: 'object' };

let tools = $state<PiToolInfo[]>([]);
let loading: Promise<void> | null = null;
let loaded = false;

/**
 * Pi offers the model only some of its tools by default (read, bash, edit, write). The first
 * time they are listed, the rest go off in the app's defaults too; after that the user decides.
 */
function applyDefaults(agentId: string, all: PiToolInfo[], active: string[]): void {
	const key = `${HARNESS_TOOL_DEFAULTS_LOCALSTORAGE_KEY}.${agentId}`;

	try {
		if (localStorage.getItem(key)) return;

		for (const { name } of all) {
			if (!active.includes(name)) {
				toolsStore.setToolEnabled(toolsStore.getToolKey(ToolSource.HARNESS, name), false);
			}
		}

		localStorage.setItem(key, 'true');
	} catch {
		// without storage the defaults are applied again next time
	}
}

async function fetchTools(agentId: string): Promise<void> {
	// a session Pi does not store, closed once it has reported
	const stream = new AbortController();

	try {
		const session = await openPiSession(PI_TOOLS_SESSION_ID, { ephemeral: true }, stream.signal);
		const report = await listPiTools(session);

		tools = report.tools;
		loaded = true;
		applyDefaults(agentId, report.tools, report.active);
	} finally {
		stream.abort();
	}
}

function load(): Promise<void> {
	loading ??= harnessStore.ready
		.then(() => (harnessStore.agent ? fetchTools(harnessStore.agent.id) : undefined))
		.catch((error: unknown) => {
			console.warn('[agent] The tools could not be listed:', error);
		})
		.finally(() => {
			loading = null;
		});

	return loading;
}

function toDefinition({ description, name, parameters }: PiToolInfo): OpenAIToolDefinition {
	return {
		function: { description, name, parameters: parameters ?? EMPTY_PARAMETERS },
		type: ToolCallType.FUNCTION
	};
}

export const harnessToolProvider: ToolProvider = {
	entries: () => tools.map((tool) => ({ definition: toDefinition(tool) })),

	async execute(call) {
		throw new Error(`The agent runs its own tools: ${call.name}`);
	},

	isConfigured: () => true,

	get label() {
		return harnessStore.label ?? TOOL_SERVER_LABELS[ToolSource.HARNESS];
	},

	prepare: () => (loaded ? Promise.resolve() : load()),
	refresh: load,
	source: ToolSource.HARNESS
};
