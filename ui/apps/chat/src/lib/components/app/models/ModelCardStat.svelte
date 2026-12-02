<script lang="ts">
	import type { Component, Snippet } from 'svelte';

	interface Props {
		children: Snippet;
		icon: Component<{ 'aria-hidden'?: 'true'; class?: string }>;
		/** What the figure measures, e.g. "Context length". */
		label: string;
	}

	let { children, icon: Icon, label }: Props = $props();
</script>

<!-- One fact in a model card's footer: an icon saying what it is, then the figure. -->
<span class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap tabular-nums" title={label}>
	<Icon aria-hidden="true" class="size-icon-xs" />

	<span class="sr-only">{label}:</span>

	{@render children()}
</span>
