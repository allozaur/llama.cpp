<!--
	The session drawer's MCP servers on a phone, drawn as the add to chat sheet draws its rows: each
	server with its switch, and under them the row that opens the MCP servers' settings in a sheet
	stacked over this drawer, so closing that sheet lands back here.
-->
<script lang="ts">
	import { InsetList, InsetListRow, SheetHeader } from '@ggml-org/llama-ui/app/sheets';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { McpLogo } from '#lib/components/app/misc/index.ts';
	import SettingsChatMcpServersTab from '#lib/components/app/settings/SettingsChat/SettingsChatMcpServersTab.svelte';
	import {
		ATTACHMENT_MENU_TEXT,
		ICON_CLASS_DEFAULT,
		MCP_SERVERS_PANEL_TITLE,
		SESSION_DRAWER_TEXT as TEXT,
		SHEET_FULL_HEIGHT_CLASS,
		SWITCH_SIZE
	} from '#lib/constants/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import { toolsStore } from '#lib/stores/index.ts';
	import { onMount } from 'svelte';

	const toolsPanel = useToolsPanel();

	const mcpServers = $derived(toolsPanel.otherGroups);
	const offMcpServers = $derived(toolsPanel.offGroups);
	const isEmpty = $derived(mcpServers.length + offMcpServers.length === 0);

	let isSheetOpen = $state(false);

	// the drawer asks for the MCP servers when it shows them, as the + menu does when it opens
	onMount(() => toolsPanel.handleOpen());
</script>

<InsetList>
	{#each mcpServers as group (group.key)}
		{@const favicon = toolsStore.getGroupIcon(group)}

		<!-- an MCP server's own logo, where it has one; the MCP servers icon otherwise -->
		{#snippet logo()}
			<img alt="" class="{ICON_CLASS_DEFAULT} shrink-0 rounded-sm" src={favicon} />
		{/snippet}

		<InsetListRow
			as="label"
			class={toolsPanel.isGroupDisabled(group) ? 'opacity-50' : undefined}
			icon={McpLogo}
			leading={favicon ? logo : undefined}
		>
			<span class="min-w-0 flex-1 truncate">{group.label}</span>

			<Switch
				checked={toolsPanel.isGroupChecked(group)}
				disabled={toolsPanel.isGroupDisabled(group)}
				onCheckedChange={() => toolsPanel.toggleGroupByKey(group.key)}
				size={SWITCH_SIZE.TOUCH}
			/>
		</InsetListRow>
	{/each}

	<!-- MCP servers set up but switched off: their switch turns them on -->
	{#each offMcpServers as group (group.key)}
		{#snippet logo()}
			<img alt="" class="{ICON_CLASS_DEFAULT} shrink-0 rounded-sm" src={group.icon} />
		{/snippet}

		<InsetListRow as="label" icon={McpLogo} leading={group.icon ? logo : undefined}>
			<span class="min-w-0 flex-1 truncate">{group.label}</span>

			<Switch
				checked={false}
				onCheckedChange={() => void group.enable()}
				size={SWITCH_SIZE.TOUCH}
			/>
		</InsetListRow>
	{/each}

	<!-- with no MCP server yet there is nothing to switch: the row goes to where one is added -->
	<InsetListRow chevron icon={McpLogo} onclick={() => (isSheetOpen = true)}>
		<span class="flex-1">
			{isEmpty ? ATTACHMENT_MENU_TEXT.ADD_MCP_SERVERS : ATTACHMENT_MENU_TEXT.MANAGE_MCP_SERVERS}
		</span>
	</InsetListRow>
</InsetList>

<!-- over the session drawer rather than in place of it, as the settings sheet's MCP page -->
<Drawer.NestedRoot bind:open={isSheetOpen}>
	<Drawer.Content class="gap-0 {SHEET_FULL_HEIGHT_CLASS} {SHEET_CONTENT_CLASS}">
		<SheetHeader title={MCP_SERVERS_PANEL_TITLE} />

		<Drawer.Description class="sr-only">{TEXT.MCP_SERVERS_DESCRIPTION}</Drawer.Description>

		<div
			class="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain px-4 pt-2 pb-[max(1.5rem,var(--safe-area-bottom))]"
		>
			<SettingsChatMcpServersTab />
		</div>
	</Drawer.Content>
</Drawer.NestedRoot>
