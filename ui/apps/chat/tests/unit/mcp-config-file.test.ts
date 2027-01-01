// In Agent mode the agent keeps the URL MCP servers in its mcp.json and runs them itself.
// The browser's list mirrors the file: the file's servers come in, a browser-only server
// moves into the file, and a server gone from the file goes.

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/extensions/mcp/client.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/extensions/mcp/client.ts')>()),
	MCPService: { connect: vi.fn(), disconnect: vi.fn(async () => {}) }
}));

import { SETTINGS_KEYS } from '#lib/constants/index.ts';
import { ServerToolType, ToolSource } from '#lib/enums/index.ts';
import { mcpOAuthRedirectUrl, mcpOAuthStorage } from '#lib/extensions/mcp/client.ts';
import { type McpConfigFile, mcpConfigFile } from '#lib/extensions/mcp/config-file.svelte.ts';
import { MCP_SERVERS_METHOD } from '#lib/extensions/mcp/constants/index.ts';
import { mcpStore } from '#lib/extensions/mcp/stores/index.svelte.ts';
import { settingsStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import type { ServerToolInfo } from '#lib/types/index.ts';

const PATH = '/home/me/.config/llama.cpp/mcp.json';

function setServers(servers: object[]): void {
	settingsStore.updateConfig(SETTINGS_KEYS.MCP_SERVERS, JSON.stringify(servers));
}

describe('mcpStore.syncConfigFile', () => {
	afterEach(() => {
		mcpConfigFile.file = null;
		setServers([]);
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('mirrors the agent file into the list and moves browser-only servers into it', async () => {
		const call = vi
			.spyOn(serverSessions.client, 'call')
			.mockImplementation(async (_method, params) => ({
				path: PATH,
				servers: [params as unknown as McpConfigFile['servers'][number]],
				writable: true
			}));

		vi.spyOn(serverSessions, 'loadTools').mockResolvedValue();
		setServers([
			{ enabled: true, id: 'local', url: 'https://docs.example.com/mcp' },
			{ configName: 'old', enabled: true, id: 'gone', url: 'https://old.example.com/mcp' }
		]);
		mcpConfigFile.file = {
			path: PATH,
			servers: [
				{ headers: { Authorization: 'Bearer x' }, name: 'hub', url: 'https://hub.example.com/mcp' }
			],
			writable: true
		};

		const added = mcpStore.syncConfigFile();
		const servers = mcpStore.getServers();

		expect(added.map((server) => server.configName)).toEqual(['hub']);
		expect(servers.map((server) => server.id)).not.toContain('gone');
		expect(servers.find((server) => server.id === 'local')?.configName).toBe('docs-example-com');
		expect(servers.find((server) => server.configName === 'hub')?.headers).toContain('Bearer x');

		await vi.waitFor(() =>
			expect(call).toHaveBeenCalledWith(MCP_SERVERS_METHOD.SAVE, {
				headers: {},
				name: 'docs-example-com',
				url: 'https://docs.example.com/mcp'
			})
		);
	});

	it('syncs browser OAuth access tokens to mcp.json without overwriting server.headers', async () => {
		vi.stubGlobal('window', { location: { origin: 'http://localhost:9931' } });
		const call = vi
			.spyOn(serverSessions.client, 'call')
			.mockImplementation(async (_method, params) => ({
				path: PATH,
				servers: [params as unknown as McpConfigFile['servers'][number]],
				writable: true
			}));

		vi.spyOn(serverSessions, 'loadTools').mockResolvedValue();
		vi.spyOn(mcpOAuthStorage, 'get').mockReturnValue({
			redirectUrl: mcpOAuthRedirectUrl(),
			serverUrl: 'https://mcp.notion.com/mcp',
			tokens: { access_token: 'notion-oauth-token', token_type: 'Bearer' }
		});

		setServers([
			{
				configName: 'Notion',
				enabled: true,
				id: 'notion-1',
				url: 'https://mcp.notion.com/mcp'
			}
		]);
		mcpConfigFile.file = {
			path: PATH,
			servers: [{ headers: {}, name: 'Notion', url: 'https://mcp.notion.com/mcp' }],
			writable: true
		};

		mcpStore.syncConfigFile();

		// OAuth token is pushed to mcp.json so the native agent can discover Notion's tools
		await vi.waitFor(() =>
			expect(call).toHaveBeenCalledWith(MCP_SERVERS_METHOD.SAVE, {
				headers: { Authorization: 'Bearer notion-oauth-token' },
				name: 'Notion',
				url: 'https://mcp.notion.com/mcp'
			})
		);

		// Reading mcp.json back keeps server.headers clean so OAuth refresh stays active
		mcpConfigFile.file = {
			path: PATH,
			servers: [
				{
					headers: { Authorization: 'Bearer notion-oauth-token' },
					name: 'Notion',
					url: 'https://mcp.notion.com/mcp'
				}
			],
			writable: true
		};
		mcpStore.syncConfigFile();
		expect(mcpStore.getServerById('notion-1')?.headers).toBeUndefined();
	});
});

describe('toolsStore.serverAgentTools', () => {
	afterEach(() => {
		serverSessions.tools = [];
		vi.restoreAllMocks();
	});

	it("lists an agent's MCP tool as the provider's that has its server, by its own name", async () => {
		const { agentMode } = await import('#lib/stores/agent-mode.svelte.ts');
		const { extensions } = await import('#lib/extensions/index.ts');
		const { toolsStore } = await import('#lib/stores/tools.svelte.ts');

		vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
		vi.spyOn(extensions, 'contributions').mockReturnValue([
			{
				agentGroup: (name: string) => (name === 'hub' ? { id: 'srv-1', label: 'Hub' } : undefined),
				entries: () => [],
				execute: async () => ({ content: '', isError: false }),
				isConfigured: () => true,
				source: ToolSource.MCP
			}
		] as never);

		const definition = (name: string) => ({ function: { name }, type: 'function' as const });

		serverSessions.tools = [
			{
				definition: definition('hub_whoami'),
				display_name: 'whoami',
				mcp_server: 'hub',
				tool: 'hub_whoami',
				type: ServerToolType.MCP
			},
			{
				definition: definition('cmd_run'),
				display_name: 'run',
				mcp_server: 'cmd',
				tool: 'cmd_run',
				type: ServerToolType.MCP
			}
		] as ServerToolInfo[];

		const [hub, cmd] = toolsStore.serverAgentTools;

		expect(hub).toMatchObject({
			label: 'whoami',
			serverId: 'srv-1',
			serverName: 'Hub',
			source: ToolSource.MCP
		});
		expect(cmd).toMatchObject({
			label: 'run',
			serverId: 'cmd',
			serverName: 'cmd',
			source: ToolSource.SERVER
		});
	});
});
