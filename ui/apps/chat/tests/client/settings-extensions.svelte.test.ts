// An extension switches on and off at once: with MCP off its servers page in
// Connectors, the `/prompt` command and its tools are gone and its connections
// close; switched on again they are back. The choice is stored, so a reload
// keeps it. Connectors holds the servers page; Enable MCP, in General,
// switches the use of connectors.

import SettingsChatConnectorsTab from '#lib/components/app/settings/SettingsChat/SettingsChatConnectorsTab.svelte';
import { EXTENSIONS_LOCALSTORAGE_KEY, SETTINGS_KEYS } from '#lib/constants/index.ts';
import { ToolSource } from '#lib/enums/index.ts';
import { BUILT_IN_EXTENSIONS } from '#lib/extensions/builtin.ts';
import { ExtensionRegistry, extensions } from '#lib/extensions/index.ts';
import { mcpStore } from '#lib/extensions/mcp/stores/index.svelte.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import { toolsStore } from '#lib/stores/tools.svelte.ts';
import type { MCPConnection, MCPResourceInfo } from '#lib/types/index.ts';
import { getChatCommands } from '#lib/utils/index.ts';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

const MCP_ID = 'mcp';
const MCP_SERVERS_ACTION_ID = 'mcp-servers';
const RESOURCE: MCPResourceInfo = {
	name: 'README.md',
	serverName: 'docs',
	uri: 'repo://ggml-org/llama.cpp/README.md'
};

/** Ids of the settings pages extensions add. */
function settingsActionIds(): string[] {
	return extensions.contributions('settingsActions').map((action) => action.id);
}

/** The slash commands as the chat form lists them. */
function commandNames(): string[] {
	return getChatCommands(
		{
			canCompact: () => false,
			canEditSystemMessage: () => false,
			hasCwdTools: () => false,
			showModelSelector: false
		},
		extensions.contributions('composerCommands')
	).map((command) => command.name);
}

function mcpToolNames(): string[] {
	return toolsStore.allTools
		.filter((tool) => tool.source === ToolSource.MCP)
		.map((tool) => tool.definition.function.name);
}

function storedChoices(): unknown {
	return JSON.parse(localStorage.getItem(EXTENSIONS_LOCALSTORAGE_KEY) ?? 'null');
}

/** The registry a reloaded app starts with: the same extensions, the choices read from storage. */
async function reloadedRegistry(): Promise<ExtensionRegistry> {
	const registry = new ExtensionRegistry();

	for (const manifest of BUILT_IN_EXTENSIONS) registry.register(manifest);

	await registry.activateEnabled();

	return registry;
}

describe('Connectors settings', () => {
	beforeAll(() => {
		localStorage.removeItem(EXTENSIONS_LOCALSTORAGE_KEY);

		for (const manifest of BUILT_IN_EXTENSIONS) extensions.register(manifest);
	});

	beforeEach(async () => {
		settingsStore.updateConfig(SETTINGS_KEYS.MCP_SERVERS, '[]');

		const serverId = mcpStore.addServer({
			displayName: 'Docs',
			enabled: true,
			url: 'https://mcp.example.com/mcp'
		}).id;

		// no network: the server is "connected" with one tool
		vi.spyOn(mcpStore, 'runHealthChecksForServers').mockResolvedValue();
		vi.spyOn(mcpStore, 'getConnections').mockReturnValue(
			new Map([[serverId, { tools: [{ name: 'search' }] } as unknown as MCPConnection]])
		);
		vi.spyOn(mcpStore, 'shutdown').mockResolvedValue();

		// every test starts with MCP on, as a fresh app does
		await extensions.setEnabled(MCP_ID, true);
	});

	afterEach(async () => {
		await extensions.setEnabled(MCP_ID, false);
		vi.restoreAllMocks();
		mcpStore.resources.clearAttachments();
		settingsStore.updateConfig(SETTINGS_KEYS.MCP_SERVERS, '[]');
		localStorage.removeItem(EXTENSIONS_LOCALSTORAGE_KEY);
	});

	afterAll(() => {
		localStorage.removeItem(EXTENSIONS_LOCALSTORAGE_KEY);
	});

	it('shows the MCP servers page in Connectors', async () => {
		const screen = render(SettingsChatConnectorsTab);

		await expect.element(screen.getByText('Add another MCP server')).toBeVisible();
	});

	it('points to General while Enable MCP is off', async () => {
		settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_CONNECTORS, false);

		try {
			const screen = render(SettingsChatConnectorsTab);

			await expect.element(screen.getByText(/MCP is off/)).toBeVisible();
		} finally {
			settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_CONNECTORS, true);
		}
	});

	it('takes MCP out of the settings, the commands and the tools, and puts it back', async () => {
		await vi.waitFor(() => expect(settingsActionIds()).toEqual([MCP_SERVERS_ACTION_ID]));
		expect(commandNames()).toEqual(['prompt', 'cwd', 'model', 'compact', 'system-message']);
		expect(mcpToolNames()).toEqual(['search']);

		mcpStore.resources.addAttachment(RESOURCE);

		await extensions.setEnabled(MCP_ID, false);

		expect(settingsActionIds()).toEqual([]);
		expect(commandNames()).toEqual(['cwd', 'model', 'compact', 'system-message']);
		expect(mcpToolNames()).toEqual([]);
		// the live connections close and the resources waiting in the chat form are dropped
		expect(mcpStore.shutdown).toHaveBeenCalledOnce();
		expect(mcpStore.resources.hasAttachments).toBe(false);
		expect(extensions.extensions.find((e) => e.id === MCP_ID)).toMatchObject({
			enabled: false,
			state: 'inactive'
		});

		await extensions.setEnabled(MCP_ID, true);

		await vi.waitFor(() => expect(settingsActionIds()).toEqual([MCP_SERVERS_ACTION_ID]));
		expect(commandNames()).toEqual(['prompt', 'cwd', 'model', 'compact', 'system-message']);
		expect(mcpToolNames()).toEqual(['search']);
	});

	it('keeps the choice over a reload', async () => {
		await extensions.setEnabled(MCP_ID, false);

		expect(storedChoices()).toEqual({ [MCP_ID]: false });

		const off = await reloadedRegistry();

		expect(off.extensions).toMatchObject([{ enabled: false, id: MCP_ID, state: 'inactive' }]);
		expect(off.contributions('settingsActions')).toEqual([]);
		expect(off.contributions('tools')).toEqual([]);

		await extensions.setEnabled(MCP_ID, true);

		expect(storedChoices()).toEqual({ [MCP_ID]: true });

		const on = await reloadedRegistry();

		try {
			expect(on.extensions).toMatchObject([{ enabled: true, id: MCP_ID, state: 'active' }]);
			expect(on.contributions('settingsActions')).toHaveLength(1);
		} finally {
			await on.setEnabled(MCP_ID, false);
		}
	});
});
