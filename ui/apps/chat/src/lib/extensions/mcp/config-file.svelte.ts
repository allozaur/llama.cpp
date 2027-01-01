/**
 * The URL MCP servers the agent keeps in mcp.json (`~/.config/llama/mcp.json` on the
 * agent's computer) and runs itself: read on each connection, and written back as the
 * servers added here change. Outside Agent mode `file` stays null and the servers live in
 * the browser only.
 */

import { MCP_SERVERS_METHOD } from '#lib/extensions/mcp/constants/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';

export interface McpConfigFileServer {
	headers?: Record<string, string>;
	name: string;
	url: string;
}

export interface McpConfigFile {
	path?: string;
	servers: McpConfigFileServer[];
	writable: boolean;
}

class McpConfigFileStore {
	file = $state<McpConfigFile | null>(null);

	get writable(): boolean {
		return this.file?.writable ?? false;
	}

	async load(): Promise<void> {
		if (!agentMode.server) {
			this.file = null;

			return;
		}

		try {
			const file = await serverSessions.client.call<McpConfigFile>(MCP_SERVERS_METHOD.LIST, {});

			this.file = Array.isArray(file?.servers) ? file : null;
		} catch {
			// an agent without the method keeps the servers in the browser
			this.file = null;
		}
	}

	async remove(name: string): Promise<void> {
		await this.write(MCP_SERVERS_METHOD.REMOVE, { name });
	}

	async save(server: McpConfigFileServer): Promise<void> {
		await this.write(MCP_SERVERS_METHOD.SAVE, { ...server });
	}

	// the agent's tools change with the file: list them again
	private async write(method: string, params: Record<string, unknown>): Promise<void> {
		this.file = await serverSessions.client.call<McpConfigFile>(method, params);
		void serverSessions.loadTools();
	}
}

export const mcpConfigFile = new McpConfigFileStore();
