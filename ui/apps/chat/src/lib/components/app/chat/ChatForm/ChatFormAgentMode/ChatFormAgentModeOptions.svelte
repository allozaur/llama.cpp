<script lang="ts">
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { Check, Plus, X } from '@lucide/svelte';
	import { AGENT_SERVER_TEXT as TEXT, ICON_CLASS_DEFAULT } from '#lib/constants/index.ts';
	import { useEnvironments } from '#lib/hooks/use-environments.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';

	const environments = useEnvironments();
</script>

<!-- Remove is a separate menu item, so the keyboard can reach it -->
{#each environments.entries as entry (entry.base)}
	<div class="group/environment flex items-start gap-1">
		<DropdownMenu.Item
			class="min-w-0 flex-1 items-start rounded-md"
			onSelect={() => environments.pick(entry.base)}
			title={entry.description}
		>
			<entry.icon class={[ICON_CLASS_DEFAULT, 'mt-0.5 shrink-0']} />

			<span class="flex min-w-0 flex-1 flex-col">
				<span class="truncate">{entry.name || entry.kind}</span>

				{#if !entry.removable}
					<span class="text-caption text-muted-foreground">{entry.description}</span>
				{/if}
			</span>

			{#if environments.isCurrent(entry.base)}
				<Check class={[ICON_CLASS_DEFAULT, 'mt-0.5 shrink-0']} />
			{/if}
		</DropdownMenu.Item>

		{#if entry.removable}
			<DropdownMenu.Item
				aria-label={`${TEXT.REMOVE} ${entry.name}`}
				class="shrink-0 rounded-md text-muted-foreground opacity-0 group-hover/environment:opacity-100 focus:opacity-100 pointer-coarse:opacity-100"
				onSelect={() => (agentServers.removing = entry.base)}
				title={TEXT.REMOVE}
			>
				<X class="size-icon-sm" />
			</DropdownMenu.Item>
		{/if}
	</div>

	{#if !entry.removable}
		<DropdownMenu.Separator />
	{/if}
{/each}

<DropdownMenu.Item class="rounded-md" onSelect={() => (agentServers.adding = true)}>
	<Plus class={[ICON_CLASS_DEFAULT, 'shrink-0']} />

	<span>{TEXT.ADD}</span>
</DropdownMenu.Item>
