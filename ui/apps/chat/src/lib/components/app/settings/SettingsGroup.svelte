<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		title: string;
		/** A group inside a section: a quieter heading, one level below the section's. */
		sub?: boolean;
		children: Snippet;
	}

	let { children, sub = false, title }: Props = $props();
</script>

<div>
	{#if sub}
		<h4 class="mb-4 text-label text-muted-foreground">{title}</h4>
	{:else}
		<h3 class="mb-6 text-body font-semibold">{title}</h3>
	{/if}

	<div class="space-y-8">
		{@render children()}
	</div>
</div>
