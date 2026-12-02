<!--
	The conversation's MCP servers as a card of the chat screen's side panel: the list the + menu's
	MCP servers row opens, kept on screen, each with the switch that turns it on or off for this
	conversation. Those set up but switched off are listed too; where they are added and removed is
	a click away under them.
-->
<script lang="ts">
	import ChatFormActionAddMcpServerLabel from '../ChatForm/ChatFormActions/ChatFormActionAdd/ChatFormActionAddMcpServerLabel.svelte';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import {
		ATTACHMENT_MENU_TEXT,
		CHAT_SIDE_PANEL_ROW_CLASS,
		CHAT_SIDE_PANEL_ROWS_CLASS,
		SETTINGS_SECTION_SLUGS
	} from '#lib/constants/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import { uiStore } from '#lib/stores/index.ts';
	import { onMount } from 'svelte';

	const toolsPanel = useToolsPanel();

	const mcpServers = $derived(toolsPanel.otherGroups);
	const offMcpServers = $derived(toolsPanel.offGroups);
	const isEmpty = $derived(mcpServers.length + offMcpServers.length === 0);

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
		{#each mcpServers as group (group.key)}
			{@const isDisabled = toolsPanel.isGroupDisabled(group)}

			<!-- the whole row is the switch's label, so a click anywhere on it flips the switch -->
			<li>
				<label
					class={[CHAT_SIDE_PANEL_ROW_CLASS, isDisabled ? ROW_DISABLED_CLASS : ROW_HOVER_CLASS]}
				>
					<ChatFormActionAddMcpServerLabel {group} label={group.label} />

					<Switch
						checked={toolsPanel.isGroupChecked(group)}
						disabled={isDisabled}
						onCheckedChange={() => toolsPanel.toggleGroupByKey(group.key)}
					/>
				</label>
			</li>
		{/each}

		{#each offMcpServers as group (group.key)}
			<li>
				<label class={[CHAT_SIDE_PANEL_ROW_CLASS, ROW_HOVER_CLASS]}>
					<ChatFormActionAddMcpServerLabel icon={group.icon} label={group.label} />

					<Switch checked={false} onCheckedChange={() => void group.enable()} />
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
				{isEmpty ? ATTACHMENT_MENU_TEXT.ADD_MCP_SERVERS : ATTACHMENT_MENU_TEXT.MANAGE_MCP_SERVERS}
			</button>
		</li>
	</ul>
</div>
