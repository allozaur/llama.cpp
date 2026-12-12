<script lang="ts">
	import { Card } from '@ggml-org/llama-ui/ui/card';
	import { ChatMessageUserBubble } from '#lib/chat/components/app/chat/index.ts';
	import { TruncatedText } from '#lib/chat/components/app/misc/index.ts';
	import { PROMPT_ICON } from '#lib/chat/constants/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		class?: string;
		/** The prompt's name, from the library or as kept with the message. */
		name: string;
		content: string;
		/** The smaller card of an attachment, in place of a message's. */
		compact?: boolean;
		/** A prompt sent with a message: its text in the bubble a message the user wrote gets. */
		bubble?: boolean;
		/** A prompt that is the chat's system message: the dashed outline a system message has. */
		system?: boolean;
		/** Shown at the end of the header, e.g. a link to sync the prompt. */
		status?: Snippet;
	}

	/** The bubble fills the attachment, which keeps the message's width itself. */
	const PROMPT_BUBBLE_WIDTH_CLASS = 'max-w-full';

	let {
		bubble = false,
		class: className = '',
		compact = false,
		content,
		name,
		status,
		system = false
	}: Props = $props();
</script>

<!-- a prompt of the library, laid out like an MCP prompt: its name above, its text in a card -->
<div class="flex flex-col gap-2 {className}">
	<div class="flex items-center justify-between gap-2">
		<div class="inline-flex min-w-0 items-center gap-1.25 text-caption text-muted-foreground">
			<PROMPT_ICON class="size-3.5 shrink-0" />

			<TruncatedText text={name} />
		</div>

		{@render status?.()}
	</div>

	{#if bubble}
		<ChatMessageUserBubble {content} renderMarkdown widthClass={PROMPT_BUBBLE_WIDTH_CLASS} />
	{:else if content.trim()}
		<Card
			class="relative overflow-hidden rounded-2xl py-0 text-foreground {system
				? 'border-2! border-dashed! border-border/50! bg-muted'
				: 'border border-border/60 bg-muted/50 dark:bg-muted/40'}"
		>
			<div
				class="overflow-y-auto {compact
					? 'max-h-24 px-3 py-2'
					: 'max-h-(--max-message-height) px-3.75 py-2.5'}"
				style="overflow-wrap: anywhere; word-break: break-word;"
			>
				<span class="{compact ? 'text-caption' : 'text-md'} whitespace-pre-wrap">{content}</span>
			</div>
		</Card>
	{/if}
</div>
