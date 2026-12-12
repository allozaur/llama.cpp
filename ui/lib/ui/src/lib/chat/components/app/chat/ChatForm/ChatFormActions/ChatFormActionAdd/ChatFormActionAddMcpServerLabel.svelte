<script lang="ts">
	// An MCP server as its lists name it, in the + menu and in the side panel's card: its logo, or
	// the blocks that stand for an MCP server with none, and its name. A group whose provider draws
	// its own identity gets that in place of both.
	import { McpLogo } from '#lib/chat/components/app/misc/index.ts';
	import { ICON_CLASS_DEFAULT } from '#lib/chat/constants/index.ts';
	import { toolsStore } from '#lib/chat/stores/index.ts';
	import type { ToolGroup } from '#lib/chat/types/index.ts';

	interface Props {
		/** The MCP server's tools, when it is on: its icon and identity come from them. */
		group?: ToolGroup;
		/** The icon of an MCP server that is set up but switched off. */
		icon?: string | null;
		label: string;
	}

	let { group, icon = null, label }: Props = $props();

	const GroupIdentity = $derived(group ? toolsStore.getGroupIdentity(group) : null);
	const favicon = $derived(group ? toolsStore.getGroupIcon(group) : icon);
</script>

{#if GroupIdentity && group?.serverId}
	<!-- the identity draws the logo and the name itself -->
	<span class="flex min-w-0 flex-1">
		<GroupIdentity groupId={group.serverId} {label} />
	</span>
{:else}
	{#if favicon}
		<img alt="" class="{ICON_CLASS_DEFAULT} shrink-0 rounded-sm" src={favicon} />
	{:else}
		<McpLogo class="{ICON_CLASS_DEFAULT} shrink-0" />
	{/if}

	<span class="min-w-0 flex-1 truncate">{label}</span>
{/if}
