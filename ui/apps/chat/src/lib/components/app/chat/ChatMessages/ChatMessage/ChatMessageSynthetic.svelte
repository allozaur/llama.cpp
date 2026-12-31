<script lang="ts">
	import SessionPreview from './ChatMessageAssistant/SessionPreview.svelte';
	import ChatMessageCwdChange from './ChatMessageCwdChange.svelte';
	import { ChevronRight } from '@lucide/svelte';
	import { RouterService } from '#lib/services/router.service.ts';
	import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
	import type { DatabaseMessage } from '#lib/types/index.ts';
	import { parseCwdMessage } from '#lib/utils/index.ts';
	import { goto } from '#lib/utils/navigation.ts';

	interface Props {
		class?: string;
		message: DatabaseMessage;
	}

	let { class: className = '', message }: Props = $props();

	const report = $derived.by(() => {
		const started = message.content.startsWith('User started a sub-session. ');

		if (!started && !message.content.startsWith('Nested session report. ')) return;

		try {
			const data = JSON.parse(message.content.slice(message.content.indexOf('\n') + 1));
			const text = started ? data?.task : data?.message;

			if (typeof data?.source === 'string' && typeof text === 'string')
				return {
					question: data.needs_input === true,
					source: data.source as string,
					started,
					text
				};
		} catch {
			// Unrecognized messages keep their plain text.
		}
	});
	const child = $derived.by(() => {
		if (!report) return;

		const sessions = serverSessions.conversations;
		const source = sessions.find((c) => c.id === report.source);

		let id = source?.parentSessionId;

		for (let i = 0; id && i < sessions.length; i++) {
			if (id === message.convId) return source;

			if (!report.started) return;

			id = sessions.find((c) => c.id === id)?.parentSessionId;
		}
	});
	let isCwdChange = $derived(parseCwdMessage(message.content) !== null);
</script>

{#if report?.started}
	<div class="text-body-sm text-muted-foreground {className}">
		<span>Started a sub-session</span>

		{#if child}
			<div class="text-foreground"><SessionPreview {child} task={report.text} /></div>
		{:else}
			<p class="mt-1 wrap-anywhere">{report.text || 'Sub-session unavailable'}</p>
		{/if}
	</div>
{:else if report}
	<div class="text-body-sm text-muted-foreground {className}">
		<div class="flex flex-wrap items-center gap-x-2 gap-y-1">
			<span>Message from nested session</span>

			{#if child}
				<button
					class="min-w-0 max-w-full truncate text-foreground underline underline-offset-4"
					onclick={() => void goto(RouterService.chat(child.id))}
					type="button">{child.name}</button
				>

				{#if child.needsInput}<span
						class="rounded-full bg-amber-500/10 px-2 py-0.5 text-caption text-amber-700 dark:text-amber-400"
						>Needs your input</span
					>{/if}
			{/if}
		</div>

		<details class="group mt-1" open={report.question}>
			<summary class="flex w-fit cursor-pointer items-center gap-1 text-caption"
				>{report.question ? 'Question' : 'View report'}<ChevronRight
					class="size-3 group-open:rotate-90"
				/></summary
			>

			<p class="mt-2 whitespace-pre-wrap wrap-anywhere">{report.text}</p>
		</details>
	</div>
{:else if isCwdChange}
	<ChatMessageCwdChange class={className} {message} />
{:else}
	<span class="text-muted-foreground block text-body-sm {className}">{message.content}</span>
{/if}
