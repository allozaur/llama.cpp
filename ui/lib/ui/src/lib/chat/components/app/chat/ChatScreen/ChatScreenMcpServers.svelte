<!--
	The conversation's MCP servers as a card of the chat screen's side panel: the list the + menu's
	MCP servers row opens, kept on screen, each with the switch that turns it on or off for this
	conversation. Those set up but switched off are listed too; where they are added and removed is
	a click away under them.
-->
<script lang="ts">
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import ChatFormActionAddMcpServerLabel from '#lib/chat/components/app/chat/ChatForm/ChatFormActions/ChatFormActionAdd/ChatFormActionAddMcpServerLabel.svelte';
	import {
		CHAT_SIDE_PANEL_ROW_CLASS,
		CHAT_SIDE_PANEL_ROWS_CLASS,
		SETTINGS_SECTION_SLUGS
	} from '#lib/chat/constants/index.ts';
	import { useToolsPanel } from '#lib/chat/hooks/use-tools-panel.svelte.ts';
	import { uiStore } from '#lib/chat/stores/index.ts';
	import { onMount } from 'svelte';

	const toolsPanel = useToolsPanel();

	const ROW_HOVER_CLASS = 'cursor-pointer hover:bg-(--action-ghost-hover)';
	// an MCP server whose whole category is off cannot be switched here
	const ROW_DISABLED_CLASS = 'opacity-50';

	const manageMcpServers = () => uiStore.openSettingsSection(SETTINGS_SECTION_SLUGS.EXTENSIONS);

	// the menu asks for the MCP servers when it opens; the card is open from the start
	onMount(() => toolsPanel.handleOpen());
</script>

<div class="flex flex-col gap-2">
	<!-- the rows reach out to the card's padding, so their icons stand under its title -->
	<ul class={CHAT_SIDE_PANEL_ROWS_CLASS}>
		{#each toolsPanel.serverRows as row (row.key)}
			<!-- the whole row is the switch's label, so a click anywhere on it flips the switch -->
			<li>
				<label
					class={[CHAT_SIDE_PANEL_ROW_CLASS, row.disabled ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS]}
				>
					<ChatFormActionAddMcpServerLabel group={row.group} icon={row.icon} label={row.label} />

					<Switch bind:checked={() => row.checked, row.toggle} disabled={row.disabled} />
				</label>
			</li>
		{/each}

		<!-- with no MCP server yet there is nothing to switch: the row goes to where one is added -->
		<li>
			<button
				class={[
					CHAT_SIDE_PANEL_ROW_CLASS,
					ROW_HOVER_CLASS,
					'text-muted-foreground hover:text-foreground'
				]}
				onclick={manageMcpServers}
				type="button"
			>
				{toolsPanel.serversActionLabel}
			</button>
		</li>
	</ul>
</div>
