<script lang="ts" module>
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import SettingsChatConnectorsTab from '#lib/components/app/settings/SettingsChat/SettingsChatConnectorsTab.svelte';
	import { SETTINGS_KEYS } from '#lib/constants/index.ts';
	import { ExtensionRegistry } from '#lib/extensions/index.ts';
	import { contributeSettings } from '#lib/extensions/mcp/settings.ts';
	import { settingsStore } from '#lib/stores/index.ts';
	import { expect } from 'storybook/test';

	// the Connectors section of the settings: what extensions manage there, e.g. the MCP servers
	const { Story } = defineMeta({
		component: SettingsChatConnectorsTab,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/Settings/SettingsChatConnectorsTab'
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
		<SettingsChatConnectorsTab {...args} />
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

<!-- with Enable connectors off, the page points to General -->
<Story
	args={{ registry: withServers }}
	beforeEach={async () => {
		await withServers.activateEnabled();
		settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_CONNECTORS, false);

		return () => settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_CONNECTORS, true);
	}}
	name="Off"
	play={async ({ canvas }) => {
		await expect(await canvas.findByText(/Connectors are off/)).toBeVisible();
	}}
	template={frame}
/>
