<script lang="ts">
	import { cn } from '@ggml-org/llama-ui/utils';
	import { Check, Folder } from '@lucide/svelte';
	import { UI_DATA_ATTRS } from '#lib/constants/index.ts';
	import { hasPointerMoved, highlightMatch, lastPathSegment } from '#lib/utils/index.ts';
	import { fly } from 'svelte/transition';

	// Fly-in transition for the results list.
	const FLY_Y_PX = -4;
	const FLY_DURATION_MS = 100;

	interface Props {
		results: string[];
		selected?: string | null;
		hoveredIndex: number;
		isSearching: boolean;
		error: string | null;
		rawQuery: string;
		container?: HTMLDivElement | null;
		onCommit?: (path: string) => void;
		onHover?: (index: number) => void;
	}

	let {
		container = $bindable(null),
		error,
		hoveredIndex,
		isSearching,
		onCommit,
		onHover,
		rawQuery,
		results,
		selected
	}: Props = $props();
</script>

<div
	bind:this={container}
	transition:fly={{ duration: FLY_DURATION_MS, y: FLY_Y_PX }}
	class="max-h-48 overflow-y-auto"
>
	{#if isSearching && results.length === 0}
		<div class="px-2 py-1.5 text-body-sm text-muted-foreground">Searching...</div>
	{:else if error}
		<div class="px-2 py-1.5 text-body-sm text-destructive">{error}</div>
	{:else if results.length === 0}
		<div class="px-2 py-1.5 text-body-sm text-muted-foreground">No matching folders</div>
	{:else}
		{#each results as path, index (path)}
			<button
				title={path}
				type="button"
				{...{ [UI_DATA_ATTRS.RESULT_INDEX]: index }}
				class={cn(
					'relative flex w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-body-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground'
				)}
				data-highlighted={index === hoveredIndex ? '' : undefined}
				onclick={() => onCommit?.(path)}
				onmousemove={(event) => {
					if (hasPointerMoved(event)) onHover?.(index);
				}}
			>
				<Folder class="size-4 shrink-0 text-muted-foreground" />

				{#if !rawQuery.trim()}
					<span class="shrink-0 max-w-1/2 truncate">{lastPathSegment(path) || path}</span>

					<span class="min-w-0 flex-1 truncate text-left text-caption text-muted-foreground"
						>{path}</span
					>
				{:else}
					<span class="min-w-0 flex-1 truncate font-mono text-left">
						{#each highlightMatch(path, rawQuery.trim()) as seg, segIndex (segIndex)}
							{#if seg.match}
								<mark class="rounded bg-yellow-200/60 px-0.5 text-foreground dark:bg-yellow-500/30"
									>{seg.text}</mark
								>
							{:else}
								{seg.text}
							{/if}
						{/each}
					</span>
				{/if}

				{#if selected === path}
					<Check class="size-icon-sm shrink-0" />
				{/if}
			</button>
		{/each}
	{/if}
</div>
