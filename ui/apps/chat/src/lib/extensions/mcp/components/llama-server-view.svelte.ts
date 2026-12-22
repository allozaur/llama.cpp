/**
 * What the card and the details view of an MCP server llama-server runs both show: whether its
 * tools are on, in the same words as an MCP server's by URL, and the tools themselves.
 */

import { ToolSource } from '#lib/enums/index.ts';
import {
	MCP_SERVER_CARD_TEXT as TEXT,
	MCP_STATUS_LAMP_CLASS as LAMP,
	MCP_STATUS_SEPARATOR
} from '#lib/extensions/mcp/constants/index.ts';
import type { LlamaServerMcpServer } from '#lib/extensions/mcp/llama-server.ts';
// direct import of the store, not via the barrel, to avoid circular deps
import { toolsStore } from '#lib/stores/tools.svelte.ts';

export function useLlamaServerView(getServer: () => LlamaServerMcpServer) {
	const server = $derived(getServer());
	// the same group key the tools settings switch the server's tools off with
	const groupKey = $derived(toolsStore.getGroupKey(ToolSource.MCP, server.groupId));
	// llama-server runs it, so it is connected whether or not its tools are on
	const status = $derived({
		label: server.tools.length
			? [TEXT.CONNECTED, TEXT.TOOL_COUNT(server.tools.length)].join(MCP_STATUS_SEPARATOR)
			: TEXT.CONNECTED,
		lamp: LAMP.CONNECTED
	});
	const tools = $derived(
		server.tools.map(({ definition, display_name }) => ({
			description: definition.function.description,
			name: display_name || definition.function.name
		}))
	);
	// browser mode groups llama-server MCP servers under `mcp:llama-server:<name>`;
	// server-agent mode groups them under `server:<name>`
	const toolGroup = $derived(
		toolsStore.toolGroups.find(
			(group) =>
				group.key === groupKey ||
				(group.source === ToolSource.SERVER && group.serverId === server.name)
		)
	);

	return {
		get status() {
			return status;
		},
		get toolGroup() {
			return toolGroup;
		},
		get tools() {
			return tools;
		}
	};
}
