<script lang="ts">
	import * as Card from '@ggml-org/llama-ui/ui/card';
	import { ChevronRight, Copy } from '@lucide/svelte';
	import { RouterService } from '#lib/services/router.service.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import { copyToClipboard, formatRelativeTime } from '#lib/utils/index.ts';
	import { goto } from '#lib/utils/navigation.ts';
	import { CONTEXT_SEPARATOR } from '#lib/utils/suggested-tasks.ts';
	let { message, session }: { message: DatabaseMessage; session: DatabaseConversation } = $props();
	const parent = $derived(
		serverSessions.conversations.find((c) => c.id === session.parentSessionId)
	);
	const split = $derived(message.content.indexOf(CONTEXT_SEPARATOR));
	const prompt = $derived(split < 0 ? message.content : message.content.slice(0, split));
	const context = $derived(
		split < 0 ? '' : message.content.slice(split + CONTEXT_SEPARATOR.length)
	);
	let expanded = $state(false);
	let text = $state<HTMLParagraphElement>();
	let clipped = $state(false);
	$effect(() => {
		const node = text;

		if (!node || expanded) return;

		const observer = new ResizeObserver(() => (clipped = node.scrollHeight > node.clientHeight));

		observer.observe(node);

		return () => observer.disconnect();
	});
</script>

<section aria-label="Session handoff" class="mx-auto mt-8 w-full max-w-3xl text-body-sm">
	<div class="mb-3 flex flex-wrap items-baseline gap-x-2 px-1 text-muted-foreground">
		{#if parent}
			Started from <button
				class="max-w-full truncate text-foreground underline underline-offset-4"
				onclick={() => void goto(RouterService.chat(parent.id))}
				type="button">{parent.name}</button
			>
		{:else}Sub-session{/if}
		{formatRelativeTime(message.timestamp)}
	</div>

	<Card.Root class="gap-0 divide-y divide-foreground/10 py-0">
		<details class="group/task p-4" open>
			<summary class="flex cursor-pointer items-center gap-2 text-muted-foreground"
				>Task <span class="flex-1 truncate text-body font-semibold text-foreground"
					>{session.name}</span
				><ChevronRight class="size-4 shrink-0 group-open/task:rotate-90" /></summary
			>

			<p
				bind:this={text}
				class="mt-2 leading-relaxed text-foreground/80 whitespace-pre-wrap wrap-anywhere {expanded
					? ''
					: 'line-clamp-3'}"
			>
				{prompt}
			</p>

			{#if clipped || expanded}<button
					aria-expanded={expanded}
					class="mt-3 font-medium text-foreground hover:underline underline-offset-4"
					onclick={() => (expanded = !expanded)}
					type="button">{expanded ? 'Show less' : 'Show more'}</button
				>{/if}
		</details>

		{#if context}
			<details class="group/context p-4">
				<summary class="flex cursor-pointer items-center gap-1 text-muted-foreground"
					>Context <ChevronRight class="size-4 group-open/context:rotate-90" /></summary
				>

				<div class="mt-2 flex items-start gap-2">
					<p
						class="min-w-0 flex-1 leading-relaxed text-foreground/80 whitespace-pre-wrap wrap-anywhere"
					>
						{context}
					</p>

					<button
						aria-label="Copy context"
						class="rounded-md p-1 text-muted-foreground hover:bg-muted"
						onclick={() => void copyToClipboard(context, 'Context copied')}
						type="button"><Copy class="size-4" /></button
					>
				</div>
			</details>
		{/if}
	</Card.Root>
</section>
