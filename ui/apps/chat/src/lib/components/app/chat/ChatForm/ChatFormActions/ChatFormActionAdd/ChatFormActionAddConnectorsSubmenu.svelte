<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { ATTACHMENT_MENU_TEXT } from '#lib/constants/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';

	const toolsPanel = useToolsPanel();

	// every group that is not the computer's: connectors such as MCP servers
	const connectors = $derived(toolsPanel.otherGroups);
</script>

{#if connectors.length > 0}
	<DropdownMenu.Sub onOpenChange={(open) => open && toolsPanel.handleOpen()}>
		<DropdownMenu.SubTrigger class="flex cursor-pointer items-center gap-2">
			<span class="flex-1">{ATTACHMENT_MENU_TEXT.CONNECTORS}</span>
		</DropdownMenu.SubTrigger>

		<DropdownMenu.SubContent class="max-h-80 w-60 overflow-y-auto">
			{#each connectors as group (group.key)}
				<DropdownMenu.Item
					class="flex cursor-pointer items-center gap-2"
					disabled={toolsPanel.isGroupDisabled(group)}
					onSelect={(event) => {
						// the menu stays open, as a switch is flipped in place
						event.preventDefault();
						toolsPanel.toggleGroupByKey(group.key);
					}}
				>
					<span class="min-w-0 flex-1 truncate">{group.label}</span>

					<Switch
						checked={toolsPanel.isGroupChecked(group)}
						class="pointer-events-none"
						tabindex={-1}
					/>
				</DropdownMenu.Item>
			{/each}

		</DropdownMenu.SubContent>
	</DropdownMenu.Sub>
{/if}
