<!--
	A folded section keeps the session on screen in sight: its row alone, under the heading, so
	folding never hides where one is.
-->
<script lang="ts">
	import { SIDEBAR_ROW_SLIDE_MS } from '#lib/chat/constants/index.ts';
	import type { DatabaseSession } from '#lib/chat/types/index.ts';
	import type { ConversationTreeItem } from '#lib/chat/utils/index.ts';
	import { page } from '$app/state';
	import { type Snippet, tick } from 'svelte';
	import { slide } from 'svelte/transition';

	interface Props {
		class?: string;
		/** The section's chats, forks nested under their parents. */
		items: ConversationTreeItem[];
		/** Whether the section is unfolded: its rows are all there then, this one among them. */
		open: boolean;
		/** Row renderer from the list, which owns the per-chat actions. */
		row: Snippet<[DatabaseSession, number]>;
	}

	let { class: className = '', items, open, row }: Props = $props();

	/** Folding or unfolding swaps the rows for this one at once; opening a session here slides it in. */
	let isFoldChange = false;

	let shown = $derived(
		open ? undefined : items.find(({ conversation }) => conversation.id === page.params.id)
	);

	$effect.pre(() => {
		void open;

		isFoldChange = true;
		void tick().then(() => (isFoldChange = false));
	});

	function rowSlide(node: Element) {
		return slide(node, { duration: isFoldChange ? 0 : SIDEBAR_ROW_SLIDE_MS });
	}
</script>

{#if shown}
	<ul transition:rowSlide class="flex w-full min-w-0 flex-col {className}">
		<li class="group/item relative p-0">
			{@render row(shown.conversation, 0)}
		</li>
	</ul>
{/if}
