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
	import { McpLogo } from '#lib/chat/components/app/misc/index.ts';
	import { SettingsChatMcpServersTab } from '#lib/chat/components/app/settings/index.ts';
	import {
		ICON_CLASS_DEFAULT,
		MCP_SERVERS_PANEL_TITLE,
		SESSION_DRAWER_TEXT as TEXT,
		SHEET_FULL_HEIGHT_CLASS,
		SWITCH_SIZE
	} from '#lib/chat/constants/index.ts';
	import { useToolsPanel } from '#lib/chat/hooks/use-tools-panel.svelte.ts';
	import { onMount } from 'svelte';

	const toolsPanel = useToolsPanel();

	let isSheetOpen = $state(false);

	// the drawer asks for the MCP servers when it shows them, as the + menu does when it opens
	onMount(() => toolsPanel.handleOpen());
</script>

<InsetList>
	{#each toolsPanel.serverRows as row (row.key)}
		<!-- an MCP server's own logo, where it has one; the MCP servers icon otherwise -->
		{#snippet logo()}
			<img alt="" class="{ICON_CLASS_DEFAULT} shrink-0 rounded-sm" src={row.icon} />
		{/snippet}

		<InsetListRow
			as="label"
			class={row.disabled ? 'opacity-50' : undefined}
			icon={McpLogo}
			leading={row.icon ? logo : undefined}
		>
			<span class="min-w-0 flex-1 truncate">{row.label}</span>

			<Switch
				bind:checked={() => row.checked, row.toggle}
				disabled={row.disabled}
				size={SWITCH_SIZE.TOUCH}
			/>
		</InsetListRow>
	{/each}

	<!-- with no MCP server yet there is nothing to switch: the row goes to where one is added -->
	<InsetListRow chevron icon={McpLogo} onclick={() => (isSheetOpen = true)}>
		<span class="flex-1">
			{toolsPanel.serversActionLabel}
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
