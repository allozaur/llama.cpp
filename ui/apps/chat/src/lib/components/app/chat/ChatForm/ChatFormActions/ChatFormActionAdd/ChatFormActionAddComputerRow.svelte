<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { ICON_CLASS_DEFAULT, TOOL_ENVIRONMENT_UI } from '#lib/constants/index.ts';
	import { ToolEnvironment } from '#lib/enums/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';

	const ComputerIcon = TOOL_ENVIRONMENT_UI[ToolEnvironment.COMPUTER].icon;

	const toolsPanel = useToolsPanel();
	const computer = $derived(toolsPanel.computerGroup);
</script>

<!-- the machine llama-server runs on: its switch flips in place, the menu stays open -->
{#if computer}
	<DropdownMenu.Item
		class="flex cursor-pointer items-center gap-2"
		disabled={toolsPanel.isGroupDisabled(computer)}
		onSelect={(event) => {
			event.preventDefault();
			toolsPanel.toggleGroupByKey(computer.key);
		}}
	>
		<ComputerIcon class="{ICON_CLASS_DEFAULT} shrink-0" />

		<span class="min-w-0 flex-1 truncate">{computer.label}</span>

		<Switch
			checked={toolsPanel.isGroupChecked(computer)}
			class="pointer-events-none"
			tabindex={-1}
		/>
	</DropdownMenu.Item>
{/if}
