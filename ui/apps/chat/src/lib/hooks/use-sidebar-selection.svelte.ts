import { useMarqueeSelection } from '#lib/hooks/use-marquee-selection.svelte.ts';
import { conversationsStore } from '#lib/stores/index.ts';
import type { DatabaseConversation } from '#lib/types/index.ts';
import { buildConversationTree } from '#lib/utils/index.ts';
import { SvelteSet } from 'svelte/reactivity';

/**
 * The sidebar's selection mode: which conversations are picked, how a click, shift+click or
 * marquee drag changes that, and the bulk actions on them.
 *
 * @param conversations The conversations the sidebar shows, in any order.
 */
export function useSidebarSelection(conversations: () => DatabaseConversation[]) {
	let isSelectionMode = $state(false);

	const selectedIds = new SvelteSet<string>();
	const renderedOrderIds = $derived(
		buildConversationTree(conversations()).map((t) => t.conversation.id)
	);
	const selectedConversations = $derived(
		conversationsStore.conversations.filter((c) => selectedIds.has(c.id))
	);
	const allSelectedArePinned = $derived(
		selectedIds.size > 0 && selectedConversations.every((c) => c.pinned)
	);
	const pinStateIsMixed = $derived(
		selectedConversations.some((c) => c.pinned) && selectedConversations.some((c) => !c.pinned)
	);
	const selectedVisibleCount = $derived(
		conversations().filter((c) => selectedIds.has(c.id)).length
	);
	const visibleCount = $derived(conversations().length);
	const marquee = useMarqueeSelection({
		enabled: () => isSelectionMode,
		orderedIds: () => renderedOrderIds,
		selectedIds: () => selectedIds
	});

	function enter(id?: string) {
		isSelectionMode = true;

		if (id !== undefined) selectedIds.add(id);
	}

	function exit() {
		isSelectionMode = false;
		selectedIds.clear();
	}

	function toggle(id: string) {
		if (!selectedIds.delete(id)) selectedIds.add(id);
	}

	function toggleAllVisible() {
		const ids = conversations().map((c) => c.id);
		const allSelected = ids.length > 0 && ids.every((id) => selectedIds.has(id));

		for (const id of ids) {
			if (allSelected) selectedIds.delete(id);
			else selectedIds.add(id);
		}
	}

	/** A chat filed away, with its fork family, leaves the sidebar and so the selection. */
	function dropHidden() {
		const shown = conversations().map((c) => c.id);

		for (const id of [...selectedIds]) {
			if (!shown.includes(id)) selectedIds.delete(id);
		}
	}

	/** Runs a bulk action on the selection, if anything is selected. */
	function bulk(run: (ids: string[]) => Promise<unknown>, after?: () => void) {
		return async () => {
			const ids = Array.from(selectedIds);

			if (ids.length === 0) return;

			await run(ids);
			after?.();
		};
	}

	return {
		get allSelectedArePinned() {
			return allSelectedArePinned;
		},
		get allVisibleSelected() {
			return visibleCount > 0 && selectedVisibleCount === visibleCount;
		},
		bulkArchive: bulk(
			(ids) => conversationsStore.bulkSetConversationsArchived(ids, true),
			dropHidden
		),
		bulkDelete: bulk((ids) => conversationsStore.bulkDeleteConversations(ids), exit),
		bulkExport: bulk((ids) => conversationsStore.bulkExportConversations(ids)),
		bulkPinToggle: bulk((ids) => conversationsStore.bulkToggleConversationPin(ids)),
		dropHidden,
		enter,
		exit,
		get isSelectionMode() {
			return isSelectionMode;
		},
		get pinStateIsMixed() {
			return pinStateIsMixed;
		},
		rowMouseDown(id: string, event: MouseEvent) {
			if (isSelectionMode) marquee.rowMouseDown(id, event);
		},
		selectedIds,
		selectionClick(id: string, options: { shiftKey: boolean }) {
			if (isSelectionMode) marquee.rowClick(id, options.shiftKey);
		},
		get someVisibleSelected() {
			return selectedVisibleCount > 0 && selectedVisibleCount < visibleCount;
		},
		toggle,
		toggleAllVisible,
		get visibleCount() {
			return visibleCount;
		}
	};
}
