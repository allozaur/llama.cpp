// A chat-only build (VITE_PUBLIC_AGENTIC=false) offers no tools, no MCP and no
// agentic settings. A full build always gives the model the tools that run in
// the browser, and shows tools, MCP and their settings only for a server that
// offers its own. The flag is read when the constants load, so each case loads
// them fresh.

// loaded once up front, so the first case's fresh load is not the cold one
import '#lib/constants/index.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadConstants(agentic?: string) {
	vi.resetModules();

	if (agentic !== undefined) vi.stubEnv('VITE_PUBLIC_AGENTIC', agentic);

	return import('#lib/constants/index.ts');
}

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

// each case loads the modules again, which takes a while
describe('chat-only build', { timeout: 30_000 }, () => {
	it('is off unless the build sets the flag to false', async () => {
		const flag = async (agentic?: string) => {
			vi.resetModules();

			if (agentic !== undefined) vi.stubEnv('VITE_PUBLIC_AGENTIC', agentic);

			return (await import('#lib/constants/app.constants.ts')).AGENTIC_ENABLED;
		};

		expect(await flag()).toBe(true);
		expect(await flag('true')).toBe(true);
		expect(await flag('false')).toBe(false);
	});

	it('is composed without the MCP extension', async () => {
		vi.resetModules();

		const full = await import('#lib/extensions/builtin.ts');

		expect(full.BUILT_IN_EXTENSIONS.map((extension) => extension.id)).toContain('mcp');

		vi.resetModules();
		vi.stubEnv('VITE_PUBLIC_AGENTIC', 'false');

		const chatOnly = await import('#lib/extensions/builtin.ts');

		expect(chatOnly.BUILT_IN_EXTENSIONS).toEqual([]);
	});

	it('has MCP available only in agent mode, once the server has answered', async () => {
		vi.resetModules();

		const { agenticMode } = await import('#lib/stores/agentic-mode.svelte.ts');
		const { serverStore } = await import('#lib/stores/llama-server.svelte.ts');
		const { BUILT_IN_EXTENSIONS } = await import('#lib/extensions/builtin.ts');
		const mcp = BUILT_IN_EXTENSIONS.find((extension) => extension.id === 'mcp');

		expect(mcp?.available?.()).toBeUndefined();

		serverStore.props = {} as typeof serverStore.props;
		agenticMode.serverToolsKnown = true;

		expect(mcp?.available?.()).toBe(false);

		agenticMode.serverHasTools = true;

		expect(mcp?.available?.()).toBe(true);
	});

	it('gives the tools store no tools', async () => {
		vi.resetModules();
		vi.stubEnv('VITE_PUBLIC_AGENTIC', 'false');

		const { agenticMode } = await import('#lib/stores/agentic-mode.svelte.ts');
		const { toolsStore } = await import('#lib/stores/tools.svelte.ts');

		// even for a server that offers its tools
		agenticMode.serverHasTools = true;

		expect(agenticMode.enabled).toBe(false);
		expect(toolsStore.allTools).toEqual([]);
		expect(toolsStore.getEnabledToolsForLLM()).toEqual([]);
	});
});

describe('agentic mode', { timeout: 30_000 }, () => {
	it('always runs with the browser tools, whatever the server offers', async () => {
		vi.resetModules();

		const { agenticMode } = await import('#lib/stores/agentic-mode.svelte.ts');
		const { ToolSource } = await import('#lib/enums/index.ts');
		const { toolsStore } = await import('#lib/stores/tools.svelte.ts');

		expect(agenticMode.enabled).toBe(true);
		expect(agenticMode.fromServer).toBe(false);
		expect(toolsStore.allTools.length).toBeGreaterThan(0);
		expect(toolsStore.allTools.every((tool) => tool.source === ToolSource.BROWSER)).toBe(true);
	});

	it('shows the tools only for a server that offers its tools or its proxy', async () => {
		vi.resetModules();

		const { agenticMode } = await import('#lib/stores/agentic-mode.svelte.ts');
		const { serverStore } = await import('#lib/stores/llama-server.svelte.ts');

		expect(agenticMode.fromServer).toBe(false);

		agenticMode.serverHasTools = true;

		expect(agenticMode.fromServer).toBe(true);

		agenticMode.serverHasTools = false;
		serverStore.props = { cors_proxy_enabled: true } as typeof serverStore.props;

		expect(agenticMode.fromServer).toBe(true);
	});

	it('keeps Tools in the settings for a plain server, and Agentic, Enable MCP in it, for one that offers tools', async () => {
		const c = await loadConstants();
		const slugs = (offers: boolean) => c.settingsChatSections(offers).map((s) => s.slug);
		const keys = (offers: boolean) =>
			c.settingsChatSections(offers).flatMap((s) => (s.fields ?? []).map((field) => field.key));
		const { AGENTIC, TOOLS } = c.SETTINGS_SECTION_SLUGS;

		expect(slugs(true)).toEqual(expect.arrayContaining([TOOLS, AGENTIC]));
		expect(slugs(false)).toContain(TOOLS);
		expect(slugs(false)).not.toContain(AGENTIC);

		// Advanced lists the same: Tools on any server, Agent only on one that offers tools
		const advanced = (offers: boolean) =>
			c.settingsAdvancedSections(offers, true).map((section) => section.slug);
		expect(advanced(true)).toEqual(expect.arrayContaining([TOOLS, AGENTIC]));
		expect(advanced(false)).toContain(TOOLS);
		expect(advanced(false)).not.toContain(AGENTIC);

		expect(keys(true)).toContain(c.SETTINGS_KEYS.ENABLE_MCP);
		expect(keys(false)).not.toContain(c.SETTINGS_KEYS.ENABLE_MCP);

		expect(c.attachmentTooltipText(false)).not.toMatch(/tools|MCP/i);
		expect(c.attachmentTooltipText(true, false)).not.toMatch(/MCP/i);
	});

	it('has no Tools and no Agentic settings in a chat-only build', async () => {
		const c = await loadConstants('false');
		const { AGENTIC, TOOLS } = c.SETTINGS_SECTION_SLUGS;
		const slugs = c.settingsChatSections(true).map((s) => s.slug);
		const advanced = c.settingsAdvancedSections(true, true).map((section) => section.slug);

		expect(slugs).not.toContain(TOOLS);
		expect(slugs).not.toContain(AGENTIC);
		expect(slugs.length).toBeGreaterThan(0);
		expect(advanced).not.toContain(TOOLS);
		expect(advanced).not.toContain(AGENTIC);
	});
});
