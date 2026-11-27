<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { Folder, PencilRuler } from '@lucide/svelte';
	import {
		ATTACHMENT_MENU_TEXT,
		ICON_CLASS_DEFAULT,
		TOOL_ENVIRONMENT_UI
	} from '#lib/constants/index.ts';
	import { ToolEnvironment } from '#lib/enums/index.ts';
	import { getChatFormActionsContext } from '#lib/contexts/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';

	const ComputerIcon = TOOL_ENVIRONMENT_UI[ToolEnvironment.COMPUTER].icon;

	interface Props {
		/** Opens the tools panel under the chat form. */
		onTools?: () => void;
		/** Opens the working directory picker; the menu's owner knows where the focus goes. */
		onWorkingDirectory?: () => void;
	}

	let { onTools, onWorkingDirectory }: Props = $props();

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

			<!-- its tools open in a panel under the chat form, as wide as it -->
			<DropdownMenu.Item
				class="flex cursor-pointer items-center gap-2 pl-4"
				onclick={() => {
					toolsPanel.handleOpen();
					onTools?.();
				}}
			>
				<PencilRuler class={ICON_CLASS_DEFAULT} />

				<span class="flex-1">{ATTACHMENT_MENU_TEXT.TOOLS}</span>

				<span class="text-caption text-muted-foreground tabular-nums">
					{toolsPanel.getEnabledToolCount(computer)}/{computer.tools.length}
				</span>
			</DropdownMenu.Item>
		</div>
	{/if}
{/if}
