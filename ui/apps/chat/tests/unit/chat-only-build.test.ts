// A chat-only build (VITE_PUBLIC_AGENTIC=false) offers no tools, no MCP and no
// agentic settings. A full build gives the model the tools that run in the
// browser with Enable MCP on or for a server that offers its own tools, and
// shows tools and their settings only for such a server. The flag is read when the constants load, so each case loads
// them fresh.

// loaded once up front, so the first case's fresh load is not the cold one
import '@ggml-org/llama-ui/chat/constants/index.ts';
import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadConstants(agentic?: string) {
	vi.resetModules();

	if (agentic !== undefined) vi.stubEnv('VITE_PUBLIC_AGENTIC', agentic);

	return import('@ggml-org/llama-ui/chat/constants/index.ts');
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

			return (await import('@ggml-org/llama-ui/chat/constants/app.constants.ts')).AGENT_ENABLED;
		};

		expect(await flag()).toBe(true);
		expect(await flag('true')).toBe(true);
		expect(await flag('false')).toBe(false);
	});

	it('is composed without the MCP extension', async () => {
		vi.resetModules();

		const full = await import('@ggml-org/llama-ui/chat/extensions/builtin.ts');

		expect(full.BUILT_IN_EXTENSIONS.map((extension) => extension.id)).toContain('mcp');

		vi.resetModules();
		vi.stubEnv('VITE_PUBLIC_AGENTIC', 'false');

		const chatOnly = await import('@ggml-org/llama-ui/chat/extensions/builtin.ts');

		expect(chatOnly.BUILT_IN_EXTENSIONS).toEqual([]);
	});

	it('has MCP in a full build whatever the server offers', async () => {
		vi.resetModules();

		const { BUILT_IN_EXTENSIONS } = await import('@ggml-org/llama-ui/chat/extensions/builtin.ts');

		expect(BUILT_IN_EXTENSIONS.find((extension) => extension.id === 'mcp')).toBeDefined();
	});

	it('gives the tools store no tools', async () => {
		vi.resetModules();
		vi.stubEnv('VITE_PUBLIC_AGENTIC', 'false');

		const { agentMode } = await import('@ggml-org/llama-ui/chat/stores/agent-mode.svelte.ts');
		const { toolsStore } = await import('@ggml-org/llama-ui/chat/stores/tools.svelte.ts');

		// even for a server that offers its tools
		agentMode.serverHasTools = true;

		expect(agentMode.enabled).toBe(false);
		expect(toolsStore.allTools).toEqual([]);
		expect(toolsStore.getEnabledToolsForLLM()).toEqual([]);
	});
});

describe('agent mode', { timeout: 30_000 }, () => {
	it('gives the browser tools only with Enable MCP on or a server that offers its tools', async () => {
		vi.resetModules();

		const { agentMode } = await import('@ggml-org/llama-ui/chat/stores/agent-mode.svelte.ts');
		const { SETTINGS_KEYS } = await import('@ggml-org/llama-ui/chat/constants/index.ts');
		const { ToolSource } = await import('@ggml-org/llama-ui/chat/enums/index.ts');
		const { settingsStore } =
			await import('@ggml-org/llama-ui/chat/stores/settings/index.svelte.ts');
		const { toolsStore } = await import('@ggml-org/llama-ui/chat/stores/tools.svelte.ts');
		const { activateBuiltInTools } = await import('../helpers/built-in-tools');
		const hasBrowserTools = () =>
			toolsStore.allTools.some((tool) => tool.source === ToolSource.BROWSER);

		await activateBuiltInTools();

		expect(agentMode.enabled).toBe(true);
		expect(agentMode.fromServer).toBe(false);
		expect(settingsStore.config[SETTINGS_KEYS.ENABLE_MCP]).toBe(false);
		expect(hasBrowserTools()).toBe(false);

		settingsStore.config[SETTINGS_KEYS.ENABLE_MCP] = true;

		expect(hasBrowserTools()).toBe(true);

		settingsStore.config[SETTINGS_KEYS.ENABLE_MCP] = false;
		agentMode.serverHasTools = true;

		expect(hasBrowserTools()).toBe(true);
	});

	it('shows the tools only for a server that offers its tools or its proxy', async () => {
		vi.resetModules();

		const { agentMode } = await import('@ggml-org/llama-ui/chat/stores/agent-mode.svelte.ts');
		const { serverStore } = await import('@ggml-org/llama-ui/chat/stores/llama-server.svelte.ts');

		expect(agentMode.fromServer).toBe(false);

		agentMode.serverHasTools = true;

		expect(agentMode.fromServer).toBe(true);

		agentMode.serverHasTools = false;
		serverStore.props = { cors_proxy_enabled: true } as typeof serverStore.props;

		expect(agentMode.fromServer).toBe(true);
	});

	it('keeps the Agent settings wherever the loop runs, and leaves the tools to the panel', async () => {
		const c = await loadConstants();
		const slugs = (agent: boolean) =>
			c.settingsAdvancedSections(agent).map((section) => section.slug);
		const keys = (agent: boolean) =>
			c
				.settingsAdvancedSections(agent)
				.flatMap((section) => (section.fields ?? []).map((field) => field.key));
		const { AGENTIC, TOOLS } = c.SETTINGS_SECTION_SLUGS;

		// the tools have no settings section of their own: the tools panel beside the chat
		// form covers them in every chat, agent or not
		expect(slugs(true)).not.toContain(TOOLS);
		expect(slugs(false)).not.toContain(TOOLS);
		// the loop runs MCP and the browser's tools on any server: its settings stay, and only the
		// file mentions, which search with llama-server's tools, need the server to offer them
		expect(slugs(true)).toContain(AGENTIC);
		expect(slugs(false)).toContain(AGENTIC);
		expect(keys(false)).toContain(c.SETTINGS_KEYS.AGENTIC_MAX_TURNS);
		expect(keys(true)).toContain(c.SETTINGS_KEYS.MENTION_SEARCH_MAX_DEPTH);
		expect(keys(false)).not.toContain(c.SETTINGS_KEYS.MENTION_SEARCH_MAX_DEPTH);

		expect(c.SETTINGS_FEATURE_FIELDS.map((field) => field.key)).toContain(
			c.SETTINGS_KEYS.ENABLE_MCP
		);

		expect(c.attachmentTooltipText(false)).not.toMatch(/tools|MCP/i);
		expect(c.attachmentTooltipText(true, false)).not.toMatch(/MCP/i);
	});

	it('leaves the Agent settings out of a chat-only build', async () => {
		const c = await loadConstants('false');
		const slugs = c.settingsAdvancedSections(true).map((section) => section.slug);

		expect(slugs).not.toContain(c.SETTINGS_SECTION_SLUGS.AGENTIC);
	});
});

// Llama Chat's build leaves llama-server's own tools out (VITE_PUBLIC_SERVER_TOOLS unset): no
// working folder, approvals or background tasks, while MCP and the browser's tools still run.
describe('build without llama-server tools', { timeout: 30_000 }, () => {
	async function loadWithoutServerTools() {
		vi.resetModules();
		vi.stubEnv('VITE_PUBLIC_SERVER_TOOLS', 'false');

		return {
			...(await import('@ggml-org/llama-ui/chat/constants/index.ts')),
			...(await import('@ggml-org/llama-ui/chat/stores/agent-mode.svelte.ts')),
			...(await import('@ggml-org/llama-ui/chat/stores/tools.svelte.ts')),
			...(await import('@ggml-org/llama-ui/chat/utils/chat-commands.ts'))
		};
	}

	it('shows none of the server tools, even for a server that offers them', async () => {
		const { agentMode, toolsStore } = await loadWithoutServerTools();

		agentMode.serverHasTools = true;

		expect(agentMode.enabled).toBe(true);
		expect(agentMode.fromServer).toBe(false);
		expect(toolsStore.serverTools).toEqual([]);
	});

	it('has no working folder command and no file mention settings', async () => {
		const c = await loadWithoutServerTools();
		const commands = c
			.getChatCommands({
				canCompact: () => true,
				canEditSystemMessage: () => true,
				hasCwdTools: () => true,
				hasSkills: () => false,
				showModelSelector: true
			})
			.map((command) => command.name);
		const keys = c
			.settingsAdvancedSections(false)
			.flatMap((section) => (section.fields ?? []).map((field) => field.key));

		expect(commands).not.toContain(c.CWD_COMMAND_NAME);
		expect(keys).toContain(c.SETTINGS_KEYS.AGENTIC_MAX_TURNS);
		expect(keys).not.toContain(c.SETTINGS_KEYS.SHOW_FULL_PATH_IN_MENTIONS);
	});
});

describe('build without the advanced settings', { timeout: 30_000 }, () => {
	async function loadBasic() {
		vi.resetModules();
		vi.stubEnv('VITE_PUBLIC_ADVANCED', 'false');

		return import('@ggml-org/llama-ui/chat/constants/index.ts');
	}

	it('searches only the first page, with no models manager, tabs or advanced switch', async () => {
		const c = await loadBasic();
		const keys = c
			.settingsSearchSections({
				apiKeyRequired: false,
				mcpServersShown: false,
				serverOffersTools: true
			})
			.flatMap((section) => (section.fields ?? []).map((field) => field.key));

		expect(c.ADVANCED_ENABLED).toBe(false);
		expect(keys).toContain(c.SETTINGS_KEYS.SYSTEM_MESSAGE);
		expect(keys).not.toContain(c.SETTINGS_KEYS.SHOW_MODELS_MANAGER);
		expect(keys).not.toContain(c.SETTINGS_KEYS.SESSION_TABS);
		expect(keys).not.toContain(c.SETTINGS_KEYS.AGENTIC_MAX_TURNS);
	});

	it('lists every setting it does not show, to run at its default', async () => {
		const c = await loadBasic();
		const shown = new Set(
			c
				.settingsSearchSections({
					apiKeyRequired: true,
					mcpServersShown: true,
					serverOffersTools: true
				})
				.flatMap((section) => (section.fields ?? []).map((field) => field.key))
		);

		expect(c.BASIC_HIDDEN_SETTING_KEYS).toContain(c.SETTINGS_KEYS.AGENTIC_MAX_TURNS);
		expect(c.BASIC_HIDDEN_SETTING_KEYS).toContain(c.SETTINGS_KEYS.SESSION_TABS);
		expect(c.BASIC_HIDDEN_SETTING_KEYS.filter((key) => shown.has(key))).toEqual([]);
	});
});
