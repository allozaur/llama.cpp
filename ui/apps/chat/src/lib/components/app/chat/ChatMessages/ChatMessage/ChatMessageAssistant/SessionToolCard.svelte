<script lang="ts">
	import * as Card from '@ggml-org/llama-ui/ui/card';
	import type { CircleHelp } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	let {
		action,
		children,
		icon: Icon,
		label
	}: {
		action?: Snippet;
		children: Snippet;
		icon: typeof CircleHelp;
		label: string;
	} = $props();
</script>

<Card.Root
	aria-label={label}
	class="my-6 w-full max-w-[34rem] min-w-0 gap-0 divide-y divide-foreground/10 py-0 text-body-sm"
	role="region"
>
	<header
		class="flex min-h-11 items-center gap-2 px-4 text-caption-lg font-medium text-muted-foreground"
	>
		<Icon aria-hidden="true" class="size-4 shrink-0" />

		<span class="flex-1">{label}</span>

		{@render action?.()}
	</header>

	{@render children()}
</Card.Root>
