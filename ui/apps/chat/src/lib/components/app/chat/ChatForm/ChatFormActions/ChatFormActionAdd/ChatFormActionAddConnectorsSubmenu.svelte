<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { Blocks, Settings2 } from '@lucide/svelte';
	import { ATTACHMENT_MENU_TEXT, ICON_CLASS_DEFAULT, SETTINGS_SECTION_SLUGS } from '#lib/constants/index.ts';
	import { useToolsPanel } from '#lib/hooks/use-tools-panel.svelte.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { toolsStore, uiStore } from '#lib/stores/index.ts';

	const toolsPanel = useToolsPanel();

	// every group that is not the computer's: connectors such as MCP servers
	const connectors = $derived(toolsPanel.otherGroups);
</script>

{#if agenticMode.fromServer}
	<DropdownMenu.Sub onOpenChange={(open) => open && toolsPanel.handleOpen()}>
		<DropdownMenu.SubTrigger class="flex cursor-pointer items-center gap-2">
			<Blocks class={ICON_CLASS_DEFAULT} />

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
					{@const GroupIdentity = toolsStore.getGroupIdentity(group)}
					{@const favicon = toolsStore.getGroupIcon(group)}

					{#if GroupIdentity && group.serverId}
						<GroupIdentity groupId={group.serverId} label={group.label} />
					{:else if favicon}
						<img alt="" class="{ICON_CLASS_DEFAULT} shrink-0 rounded-sm" src={favicon} />
					{:else}
						<Blocks class="{ICON_CLASS_DEFAULT} shrink-0" />
					{/if}

					<span class="min-w-0 flex-1 truncate">{group.label}</span>

					<Switch
						checked={toolsPanel.isGroupChecked(group)}
						class="pointer-events-none"
						tabindex={-1}
					/>
				</DropdownMenu.Item>
			{/each}

			{#if connectors.length > 0}
				<DropdownMenu.Separator />
			{/if}

			<DropdownMenu.Item
				class="cursor-pointer"
				onSelect={() => uiStore.openSettingsSection(SETTINGS_SECTION_SLUGS.EXTENSIONS)}
			>
				<Settings2 class={ICON_CLASS_DEFAULT} />

				<span>{ATTACHMENT_MENU_TEXT.MANAGE_CONNECTORS}</span>
			</DropdownMenu.Item>
		</DropdownMenu.SubContent>
	</DropdownMenu.Sub>
{/if}
