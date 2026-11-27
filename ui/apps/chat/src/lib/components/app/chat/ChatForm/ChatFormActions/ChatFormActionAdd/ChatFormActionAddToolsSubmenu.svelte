<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { Check, Folder, PencilRuler, Settings2 } from '@lucide/svelte';
	import {
		ATTACHMENT_MENU_TEXT,
		ICON_CLASS_DEFAULT,
		SETTINGS_SECTION_SLUGS,
		TOOL_ENVIRONMENT_UI
	} from '#lib/constants/index.ts';
	import { ToolEnvironment } from '#lib/enums/index.ts';
	import { getChatFormActionsContext } from '#lib/contexts/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import { uiStore } from '#lib/stores/index.ts';

	const ComputerIcon = TOOL_ENVIRONMENT_UI[ToolEnvironment.COMPUTER].icon;
	import type { ToolGroup } from '#lib/types/index.ts';
	import { getToolDisplay } from '#lib/utils/index.ts';

	interface Props {
		/** Opens the working directory picker; the menu's owner knows where the focus goes. */
		onWorkingDirectory?: () => void;
	}

	let { onWorkingDirectory }: Props = $props();

	const chatFormActions = getChatFormActionsContext();
	const toolsPanel = useToolsPanel();

	// the computer's section: its switch, and what it opens up while it is on
	const computer = $derived(toolsPanel.computerGroup);
	const computerOn = $derived(!!computer && toolsPanel.isGroupChecked(computer));
</script>

{#if computer}
	<DropdownMenu.Separator />

	<DropdownMenu.Item
		class="flex cursor-pointer items-center gap-2"
		disabled={toolsPanel.isGroupDisabled(computer)}
		onSelect={(event) => {
			// the menu stays open, as a switch is flipped in place
			event.preventDefault();
			toolsPanel.toggleGroupByKey(computer.key);
		}}
	>
		<ComputerIcon class={ICON_CLASS_DEFAULT} />

		<span class="flex-1">{computer.label}</span>

		<Switch checked={computerOn} class="pointer-events-none" tabindex={-1} />
	</DropdownMenu.Item>

	{#if computerOn}
		<div class="rounded-md bg-muted/50">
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

					<DropdownMenu.Separator />

					<DropdownMenu.Item
						class="cursor-pointer"
						onSelect={() => uiStore.openSettingsSection(SETTINGS_SECTION_SLUGS.TOOLS)}
					>
						<Settings2 class={ICON_CLASS_DEFAULT} />

						<span>{ATTACHMENT_MENU_TEXT.MANAGE_TOOLS}</span>
					</DropdownMenu.Item>
				</DropdownMenu.SubContent>
			</DropdownMenu.Sub>
		</div>
	{/if}
{/if}
