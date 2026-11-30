<script lang="ts" module>
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import SettingsChatMcpServersTab from '#lib/components/app/settings/SettingsChat/SettingsChatMcpServersTab.svelte';
	import { SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { ExtensionRegistry } from '#lib/extensions/index.ts';
	import { contributeSettings } from '#lib/extensions/mcp/settings.ts';
	import { settingsStore } from '#lib/stores/index.ts';
	import { expect } from 'storybook/test';

	// the MCP section of the settings: what extensions manage there, e.g. the MCP servers
	const { Story } = defineMeta({
		component: SettingsChatMcpServersTab,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/Settings/SettingsChatMcpServersTab'
	});

	// a registry of the story's own, with MCP's page only, so nothing here touches the app's extensions
	const withServers = new ExtensionRegistry({ storageKey: null });

	withServers.register({
		description: 'Connect MCP servers and use their tools, prompts and resources in chats.',
		id: 'mcp',
		load: async () => ({ default: { activate: (ctx) => contributeSettings(ctx) } }),
		name: 'MCP'
	});
</script>

{#snippet frame(args: { registry?: ExtensionRegistry })}
	<div class="w-[min(32rem,calc(100vw-2rem))]">
		<SettingsChatMcpServersTab {...args} />
	</div>
{/snippet}

<!-- the MCP servers page: an empty state until a server is added -->
<Story
	args={{ registry: withServers }}
	beforeEach={async () => {
		await withServers.activateEnabled();
	}}
	name="ServersPage"
	play={async ({ canvas }) => {
		await expect(await canvas.findByText('Add your first MCP server')).toBeVisible();
	}}
	template={frame}
/>

<!-- with Enable MCP off, the page points to General -->
<Story
	args={{ registry: withServers }}
	beforeEach={async () => {
		await withServers.activateEnabled();
		settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_MCP, false);

		return () => settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_MCP, true);
	}}
	name="Off"
	play={async ({ canvas }) => {
		await expect(await canvas.findByText(/MCP servers are off/)).toBeVisible();
	}}
	template={frame}
/>
