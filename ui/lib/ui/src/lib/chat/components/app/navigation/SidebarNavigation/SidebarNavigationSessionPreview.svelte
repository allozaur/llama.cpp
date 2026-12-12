<script lang="ts">
	import { DIVIDER_CLASS } from '@ggml-org/llama-ui/constants';
	import * as HoverCard from '@ggml-org/llama-ui/ui/hover-card';
	import { Folder } from '@lucide/svelte';
	import { MarkdownContent } from '#lib/chat/components/app/index.ts';
	import {
		SESSION_PREVIEW_MESSAGE_LIMIT,
		SESSION_PREVIEW_ZOOM,
		SIDEBAR_PEEK_HOLD_ATTRIBUTE
	} from '#lib/chat/constants/index.ts';
	import { MessageRole } from '#lib/chat/enums/index.ts';
	import { DatabaseService } from '#lib/chat/services/database.service.ts';
	import { conversationsStore, toolsStore } from '#lib/chat/stores/index.ts';
	import type { DatabaseMessage } from '#lib/chat/types/index.ts';
	import { abbreviateHome, filterByLeafNodeId } from '#lib/chat/utils/index.ts';
	import { tick } from 'svelte';

	interface Props {
		/** The sidebar row the miniature opens beside. */
		anchor: HTMLElement | null;
		/** The card, once open: the row keeps it open while the pointer moves onto it. */
		contentRef?: HTMLElement | null;
		convId: string;
		open: boolean;
	}

	let { anchor, contentRef = $bindable(null), convId, open }: Props = $props();

	// the whole session, with its summary, folder and current branch: a row has only part of it
	let session = $derived(conversationsStore.conversations.find((c) => c.id === convId));

	let messages = $state<DatabaseMessage[]>([]);
	let scroller = $state<HTMLElement | null>(null);
	// the messages fade in once read, into a card already at its full size
	let isLoaded = $state(false);
	let folder = $derived(session?.cwd ? abbreviateHome(session.cwd, toolsStore.serverHome) : null);

	// read when it opens, so the miniature shows the session as it is now
	$effect(() => {
		if (!open || !session) return;

		let isCurrent = true;

		const { currNode } = session;

		isLoaded = false;

		void DatabaseService.getSessionMessages(convId).then((all) => {
			if (!isCurrent) return;

			const branch = currNode ? filterByLeafNodeId(all, currNode) : all;

			messages = branch
				.filter(
					(m) =>
						(m.role === MessageRole.USER || m.role === MessageRole.ASSISTANT) && m.content.trim()
				)
				.slice(-SESSION_PREVIEW_MESSAGE_LIMIT);

			void tick().then(() => {
				scroller?.scrollTo({ top: scroller.scrollHeight });
				isLoaded = true;
			});
		});

		return () => {
			isCurrent = false;
		};
	});
</script>

<HoverCard.Root open={open && !!session}>
	<HoverCard.Content
		bind:ref={contentRef}
		{...{ [SIDEBAR_PEEK_HOLD_ATTRIBUTE]: '' }}
		align="start"
		class="flex h-96 w-104 flex-col overflow-hidden p-0"
		customAnchor={anchor}
		side="right"
		sideOffset={12}
	>
		<div class="flex shrink-0 flex-col gap-1 border-b {DIVIDER_CLASS} px-4 py-3">
			<p class="truncate text-label font-medium text-foreground">{session?.title}</p>

			{#if session?.summary}
				<p class="line-clamp-2 text-caption text-muted-foreground">{session.summary}</p>
			{/if}

			{#if folder}
				<p class="flex min-w-0 items-center gap-1 text-caption text-muted-foreground">
					<Folder aria-hidden="true" class="size-3 shrink-0" />

					<span class="truncate">{folder}</span>
				</p>
			{/if}
		</div>

		<!-- drawn at chat size and zoomed out; it opens at the latest messages and scrolls up -->
		<div
			bind:this={scroller}
			style:zoom={SESSION_PREVIEW_ZOOM}
			aria-hidden="true"
			class={[
				'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-12 py-8 transition-opacity duration-200 ease-out [&>:first-child]:mt-auto',
				!isLoaded && 'opacity-0'
			]}
		>
			{#each messages as message (message.id)}
				{#if message.role === MessageRole.USER}
					<div
						class="max-w-4/5 shrink-0 self-end rounded-2xl bg-(--user-bubble-background) px-3.75 py-2.5 text-md whitespace-pre-wrap"
					>
						{message.content}
					</div>
				{:else}
					<div class="shrink-0">
						<MarkdownContent content={message.content} />
					</div>
				{/if}
			{/each}
		</div>
	</HoverCard.Content>
</HoverCard.Root>
