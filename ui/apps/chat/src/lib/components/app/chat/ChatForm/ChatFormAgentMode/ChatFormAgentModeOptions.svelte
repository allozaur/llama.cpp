<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Check, Plus } from '@lucide/svelte';
	import { AGENT_SERVER_TEXT as TEXT, ICON_CLASS_DEFAULT } from '#lib/constants/index.ts';
	import { useEnvironments } from '#lib/hooks/use-environments.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';

	const environments = useEnvironments();
</script>

{#each environments.entries as entry (entry.base)}
	{@const local = !entry.removable && !agentServers.homeIsRemote}

	<DropdownMenu.Item
		class="min-w-0 items-start rounded-md"
		onSelect={() => environments.pick(entry.base)}
		title={entry.name || entry.description}
	>
		<entry.icon class={[ICON_CLASS_DEFAULT, 'mt-0.5 shrink-0']} />

		<span class="flex min-w-0 flex-1 flex-col">
			<span class="truncate">{local ? entry.kind : agentServers.nameOf(entry.base)}</span>

			<span class="text-caption break-words text-muted-foreground"
				>{local ? entry.name : entry.description}</span
			>
		</span>

		{#if environments.isCurrent(entry.base)}
			<Check class={[ICON_CLASS_DEFAULT, 'mt-0.5 shrink-0']} />
		{/if}
	</DropdownMenu.Item>
{/each}

<DropdownMenu.Item class="rounded-md" onSelect={() => (agentServers.adding = true)}>
	<Plus class={[ICON_CLASS_DEFAULT, 'shrink-0']} />

	<span>{TEXT.ADD}</span>
</DropdownMenu.Item>
