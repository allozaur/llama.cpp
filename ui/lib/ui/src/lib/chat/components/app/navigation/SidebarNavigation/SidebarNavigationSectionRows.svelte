<script lang="ts">
	import SidebarNavigationShowMore from '#lib/chat/components/app/navigation/SidebarNavigation/SidebarNavigationShowMore.svelte';
	import {
		SIDEBAR_LIST_SCROLLER_ATTRIBUTE,
		SIDEBAR_ROW_SLIDE_MS,
		SIDEBAR_SECTION_CUT_ROWS,
		SIDEBAR_SECTION_PREVIEW_COUNT,
		SIDEBAR_SECTION_REVEAL_EASING,
		SIDEBAR_SECTION_REVEAL_MS,
		SIDEBAR_SECTION_ROWS_ATTRIBUTE,
		SIDEBAR_SECTION_SLOT_ATTRIBUTE,
		SIDEBAR_SHOW_MORE_ATTRIBUTE,
		SIDEBAR_SHOW_MORE_OVER_ROWS_CLASS,
		SIDEBAR_SHOW_MORE_ROW_CLASS
	} from '#lib/chat/constants/index.ts';
	import { deviceStore, sidebarDragStore, uiStore } from '#lib/chat/stores/index.ts';
	import type { DatabaseSession } from '#lib/chat/types/index.ts';
	import type { ConversationTreeItem } from '#lib/chat/utils/index.ts';
	import { type Snippet, tick } from 'svelte';
	import { slide } from 'svelte/transition';

	interface Props {
		class?: string;
		/** Shown in the list when the section has no chat. */
		empty?: Snippet;
		/** The section's chats, forks nested under their parents. */
		items: ConversationTreeItem[];
		/**
		 * Height the rows are cut to, for a section that takes the room the sidebar has left: its
		 * last row fades out under "Show more", which then ends where the sidebar does. 0 for none.
		 */
		cutHeight?: number;
		/** Chats shown before the "Show more" row. */
		previewCount?: number;
		/** Row renderer from the list, which owns the per-chat actions. */
		row: Snippet<[DatabaseSession, number]>;
		sectionId: string;
	}

	let {
		class: className = '',
		cutHeight = 0,
		empty,
		items,
		previewCount = SIDEBAR_SECTION_PREVIEW_COUNT,
		row,
		sectionId
	}: Props = $props();

	let mask: HTMLElement | undefined = $state();
	let list: HTMLElement | undefined = $state();
	let showMoreRow: HTMLElement | undefined = $state();

	/**
	 * How far a phone's "Show less" comes down from the last row: an opened section that ends the
	 * list short of its end puts the row there, where it would stick under a longer one.
	 */
	let lowerBy = $state(0);

	/** "Show less" was asked: the rows stay until the mask has covered them. */
	let isClosing = $state(false);

	/** Rows that come or go with the preview, not with a chat that was added or removed. */
	let isPreviewChange = false;

	let expanded = $derived(uiStore.isSidebarSectionExpanded(sectionId));
	let isCut = $derived(cutHeight > 0 && !expanded);

	let shownItems = $derived.by(() => {
		// a dragged chat leaves its section until it is dropped somewhere
		const shown = items.filter(({ conversation }) => conversation.id !== sidebarDragStore.convId);

		if (expanded) return shown;

		return shown.slice(0, cutHeight > 0 ? previewCount + SIDEBAR_SECTION_CUT_ROWS : previewCount);
	});

	// before the rows change: a row the preview brings or takes is there or not at once, where it
	// belongs, and only the mask moves over it; a chat that joins or leaves the section still slides
	$effect.pre(() => {
		void expanded;
		void previewCount;

		isPreviewChange = true;
		void tick().then(() => (isPreviewChange = false));
	});

	function rowSlide(node: Element) {
		return slide(node, { duration: isPreviewChange ? 0 : SIDEBAR_ROW_SLIDE_MS });
	}

	/** Where the preview ends, from the top of the rows: its cut, or its last row. */
	function previewHeight(): number {
		if (cutHeight > 0) return cutHeight;

		const lastRow = list?.children[previewCount - 1];

		if (!(lastRow instanceof HTMLElement) || !mask) return 0;

		return lastRow.getBoundingClientRect().bottom - mask.getBoundingClientRect().top;
	}

	function moveMask(from: number, to: number): Animation | undefined {
		if (!mask || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		return mask.animate(
			[
				{ height: `${from}px`, overflowY: 'clip' },
				{ height: `${to}px`, overflowY: 'clip' }
			],
			// held at its end until the rows it covers are gone
			{ duration: SIDEBAR_SECTION_REVEAL_MS, easing: SIDEBAR_SECTION_REVEAL_EASING, fill: 'both' }
		);
	}

	// measured again whenever the list or the room it has changes size, also while the mask moves,
	// so the row stays at the end as the rows are uncovered or covered
	$effect(() => {
		const row = showMoreRow;
		const rows = mask;
		const scroller = row?.closest<HTMLElement>(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`);
		const slot = row?.closest<HTMLElement>(`[${SIDEBAR_SECTION_SLOT_ATTRIBUTE}]`);
		const isLast = slot && slot.parentElement?.lastElementChild === slot;

		if (!expanded || !deviceStore.isMobile || !row || !rows || !scroller || !isLast) {
			lowerBy = 0;

			return;
		}

		const measure = () => {
			const end = scroller.clientHeight - parseFloat(getComputedStyle(scroller).paddingBottom);
			// where the row would end without being lowered, from the top of the list: under the
			// rows' mask, since a row that sticks reads where it is stuck
			const natural =
				rows.getBoundingClientRect().bottom -
				scroller.getBoundingClientRect().top +
				scroller.scrollTop +
				row.offsetHeight;

			lowerBy = Math.max(0, end - natural);
		};
		const observer = new ResizeObserver(measure);

		observer.observe(scroller);
		observer.observe(rows);
		measure();

		return () => observer.disconnect();
	});

	/** The rows stay where they are: a mask uncovers the ones "Show more" adds, or covers them. */
	async function toggle() {
		if (!mask || isClosing) return;

		const from = mask.offsetHeight;

		if (expanded) {
			isClosing = true;

			const cover = moveMask(from, previewHeight());

			await cover?.finished;
			uiStore.toggleSidebarSectionExpanded(sectionId);
			await tick();
			cover?.cancel();
			isClosing = false;

			return;
		}

		uiStore.toggleSidebarSectionExpanded(sectionId);
		await tick();

		const uncover = moveMask(from, mask.offsetHeight);

		await uncover?.finished;
		uncover?.cancel();
	}
</script>

<div
	bind:this={mask}
	style:max-height={isCut ? `${cutHeight}px` : undefined}
	style:overflow-y={isCut ? 'clip' : undefined}
	{...{ [SIDEBAR_SECTION_ROWS_ATTRIBUTE]: '' }}
>
	<ul bind:this={list} class="flex w-full min-w-0 flex-col {className}">
		{#each shownItems as { conversation, depth } (conversation.id)}
			<li transition:rowSlide class="group/item relative p-0">
				{@render row(conversation, depth)}
			</li>
		{/each}

		{#if shownItems.length === 0}
			{@render empty?.()}
		{/if}
	</ul>
</div>

{#if items.length > previewCount}
	<!-- outside the mask, so it follows the edge that covers or uncovers the rows; only an
	     opened section is long enough for its row to need to stick -->
	<div
		bind:this={showMoreRow}
		style:margin-top={lowerBy ? `${lowerBy}px` : undefined}
		class={[
			className,
			expanded ? SIDEBAR_SHOW_MORE_ROW_CLASS : isCut && SIDEBAR_SHOW_MORE_OVER_ROWS_CLASS
		]}
		{...{ [SIDEBAR_SHOW_MORE_ATTRIBUTE]: '' }}
	>
		<SidebarNavigationShowMore expanded={expanded && !isClosing} onToggle={() => void toggle()} />
	</div>
{/if}
