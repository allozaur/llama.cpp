<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { Braces, Check, Folder, PencilRuler, Server } from '@lucide/svelte';
	import {
		ATTACHMENT_MENU_TEXT,
		ICON_CLASS_DEFAULT,
		TOOL_ENVIRONMENT_UI,
		TOOL_SOURCE_ENVIRONMENT
	} from '#lib/constants/index.ts';
	import { getChatFormActionsContext } from '#lib/contexts/index.ts';
	import { ToolEnvironment, ToolSource } from '#lib/enums/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import type { ToolGroup } from '#lib/types/index.ts';
	import { getToolDisplay } from '#lib/utils/index.ts';
	import type { Component } from 'svelte';

	interface Props {
		/** Opens the working directory picker; the menu's owner knows where the focus goes. */
		onWorkingDirectory?: () => void;
	}

	let { onWorkingDirectory }: Props = $props();

	const chatFormActions = getChatFormActionsContext();
	const toolsPanel = useToolsPanel();
	const computerUi = TOOL_ENVIRONMENT_UI[ToolEnvironment.COMPUTER];

	function environmentOf(group: ToolGroup): ToolEnvironment | undefined {
		return group.serverId ? undefined : TOOL_SOURCE_ENVIRONMENT[group.source];
	}

	// the computer has a section of its own: its switch, and what it opens up below it
	const computer = $derived(toolsPanel.computerGroup);
	const others = $derived(toolsPanel.otherGroups);
	const computerOn = $derived(!!computer && toolsPanel.isGroupChecked(computer));

	function groupIconOf(group: ToolGroup): Component {
		const environment = environmentOf(group);

		if (environment) return TOOL_ENVIRONMENT_UI[environment].icon;

		return group.source === ToolSource.CUSTOM ? Braces : Server;
	}
</script>

{#snippet groupIcon(group: ToolGroup)}
	{@const favicon = toolsPanel.getFavicon(group)}

	{#if favicon}
		<img
			alt=""
			class="{ICON_CLASS_DEFAULT} shrink-0 rounded-sm"
			onerror={(e) => {
				(e.currentTarget as HTMLImageElement).style.display = 'none';
			}}
			src={favicon}
		/>
	{:else}
		{@const SourceIcon = groupIconOf(group)}
		<SourceIcon class="{ICON_CLASS_DEFAULT} shrink-0" />
	{/if}
{/snippet}

{#snippet groupItem(group: ToolGroup)}
	<DropdownMenu.Item
		class="flex cursor-pointer items-center gap-2"
		disabled={toolsPanel.isGroupDisabled(group)}
		onSelect={(event) => {
			// the menu stays open, as a switch is flipped in place
			event.preventDefault();
			toolsPanel.toggleGroupByKey(group.key);
		}}
	>
		{@render groupIcon(group)}

		<span class="min-w-0 flex-1 truncate">{group.label}</span>

		<Switch
			checked={toolsPanel.isGroupChecked(group)}
			class="pointer-events-none"
			tabindex={-1}
		/>
	</DropdownMenu.Item>
{/snippet}

{#if computer}
	<DropdownMenu.Separator />

	<!-- one tinted block: the switch, and under it what the computer opens up -->
	<div class="rounded-md {computerOn ? 'bg-muted/50' : ''}" title={computerUi.description}>
		{@render groupItem(computer)}

		{#if computerOn}
			{#if chatFormActions.onWorkingDirectoryClick}
				<DropdownMenu.Item
					class="flex cursor-pointer items-center gap-2 pl-4"
					onclick={() => onWorkingDirectory?.()}
				>
					<Folder class={ICON_CLASS_DEFAULT} />

					<span class="truncate">{chatFormActions.workingDirectoryLabel}</span>
				</DropdownMenu.Item>
			{/if}

			<DropdownMenu.Sub onOpenChange={(open) => open && toolsPanel.handleOpen()}>
				<DropdownMenu.SubTrigger class="flex cursor-pointer items-center gap-2 pl-4">
					<PencilRuler class={ICON_CLASS_DEFAULT} />

					<span class="flex-1">{ATTACHMENT_MENU_TEXT.TOOLS}</span>

					<span class="text-caption text-muted-foreground tabular-nums">
						{toolsPanel.getEnabledToolCount(computer)}/{computer.tools.length}
					</span>
				</DropdownMenu.SubTrigger>

				<DropdownMenu.SubContent class="max-h-80 w-60 overflow-y-auto">
					{#each computer.tools as entry (entry.key)}
						{@const display = getToolDisplay(entry)}

						<DropdownMenu.Item
							class="flex cursor-pointer items-center gap-2"
							onSelect={(event) => {
								event.preventDefault();
								toolsPanel.toggleTool(entry);
							}}
						>
							{#if display.icon}
								<display.icon class={ICON_CLASS_DEFAULT} />
							{/if}

							<span class="min-w-0 flex-1 truncate">{display.label}</span>

							{#if toolsPanel.isToolEnabled(entry)}
								<Check class="size-icon-sm" />
							{/if}
						</DropdownMenu.Item>
					{/each}
				</DropdownMenu.SubContent>
			</DropdownMenu.Sub>
		{/if}
	</div>
{/if}

{#if others.length > 0}
	<DropdownMenu.Separator />

	{#each others as group (group.key)}
		{@render groupItem(group)}
	{/each}
{/if}
