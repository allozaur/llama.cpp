<script lang="ts">
	import { FileCode2, SquareTerminal } from '@lucide/svelte';
	import { backgroundTasksStore, chatCanvasStore, conversationsStore } from '#lib/stores/index.ts';
	import { sessionVisuals } from '#lib/utils/render-html.ts';

	let { onSelect }: { onSelect?: () => void } = $props();

	const visuals = $derived(sessionVisuals(conversationsStore.activeMessages));
	const tasks = $derived(backgroundTasksStore.tasks);
	const row =
		'flex w-full cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-body-sm hover:bg-foreground/5 focus-visible:bg-foreground/5';
</script>

{#if visuals.length || tasks.length}
	{#if visuals.length}
		<p class="px-3 py-2 text-caption font-medium text-muted-foreground">Artifacts</p>

		{#each visuals as visual (visual.id)}
			<button
				class={row}
				onclick={() => {
					chatCanvasStore.openVisual(visual);
					onSelect?.();
				}}
				type="button"
			>
				<FileCode2 class="size-icon-md shrink-0 text-muted-foreground" />

				<span class="truncate">{visual.title}</span>
			</button>
		{/each}
	{/if}

	{#if tasks.length}
		<p class="px-3 py-2 text-caption font-medium text-muted-foreground">Background tasks</p>

		{#each tasks as task (task.id)}
			<button
				class={row}
				onclick={() => {
					chatCanvasStore.openTask(task);
					onSelect?.();
				}}
				type="button"
			>
				<SquareTerminal class="size-icon-md shrink-0 text-muted-foreground" />

				<span class="truncate">{task.description || task.command}</span>
			</button>
		{/each}
	{/if}
{:else}
	<p class="px-3 py-2 text-body-sm text-muted-foreground">
		Artifacts and running background tasks from this session will appear here.
	</p>
{/if}
