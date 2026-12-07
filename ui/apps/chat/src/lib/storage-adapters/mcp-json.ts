/**
 * mcp.json - the MCP servers setting as llama-server keeps it on disk
 *
 * The file is Cursor-compatible: `{ "mcpServers": { "<name>": {...} } }`.
 * Entries with a `url` are the servers this UI connects to from the browser,
 * keyed by their id. Entries with a `command` are for llama-server itself
 * (`--mcp-servers-config`); the UI never lists, changes or removes them.
 */

import type { MCPServerSettingsEntry } from '#lib/types/index.ts';

/** One `url` entry of mcp.json. `disabled` follows the Cline/Roo convention, absent means on. */
export interface McpJsonUrlServer {
	disabled?: boolean;
	displayName?: string;
	headers?: Record<string, string>;
	iconUrl?: string;
	name?: string;
	url: string;
	useProxy?: boolean;
}

export type McpJsonServers = Record<string, Record<string, unknown>>;

function isUrlServer(
	server: Record<string, unknown>
): server is Record<string, unknown> & McpJsonUrlServer {
	return typeof server.url === 'string' && !server.command;
}

function parseHeaders(headers: string | undefined): Record<string, string> | undefined {
	if (!headers?.trim()) return undefined;

	try {
		const parsed = JSON.parse(headers);

		if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
			return Object.keys(parsed).length > 0 ? parsed : undefined;
		}
	} catch {
		// not JSON, nothing to keep
	}

	return undefined;
}

/** The ids of the browser's servers in mcp.json, the ones a full write may remove. */
export function mcpJsonUrlServerIds(servers: McpJsonServers): string[] {
	return Object.entries(servers)
		.filter(([, server]) => isUrlServer(server))
		.map(([id]) => id);
}

/** mcp.json's `url` entries as the `mcpServers` setting (a JSON array). */
export function mcpJsonToSetting(servers: McpJsonServers): MCPServerSettingsEntry[] {
	return Object.entries(servers).flatMap(([id, server]) => {
		if (!isUrlServer(server)) return [];

		return [
			{
				displayName: server.displayName,
				enabled: server.disabled !== true,
				headers: server.headers ? JSON.stringify(server.headers) : undefined,
				iconUrl: server.iconUrl,
				id,
				name: server.name,
				url: server.url,
				useProxy: server.useProxy === true || undefined
			}
		];
	});
}

/** The `mcpServers` setting as mcp.json `url` entries, keyed by id. */
export function settingToMcpJson(
	entries: MCPServerSettingsEntry[]
): Record<string, McpJsonUrlServer> {
	return Object.fromEntries(
		entries.map((entry) => {
			const server: McpJsonUrlServer = { url: entry.url };

			if (!entry.enabled) server.disabled = true;

			if (entry.name) server.name = entry.name;

			if (entry.displayName) server.displayName = entry.displayName;

			if (entry.iconUrl) server.iconUrl = entry.iconUrl;

			if (entry.useProxy) server.useProxy = true;

			const headers = parseHeaders(entry.headers);

			if (headers) server.headers = headers;

			return [entry.id, server];
		})
	);
}
