/** useChatSidePanelLayout - when the chat layout shows the side panel, and when the hidden panel peeks. */
import {
	CHAT_SIDE_PANEL_DEFAULT_WIDTH,
	CHAT_SIDE_PANEL_PEEK_LEAVE_MS
} from '#lib/constants/index.ts';
import { usePeekArea } from '#lib/hooks/use-peek-area.svelte.ts';
import { chatSidePanelStore } from '#lib/stores/index.ts';
import { remToPx } from '#lib/utils/index.ts';
import { untrack } from 'svelte';

export function useChatSidePanelLayout() {
	const isPanelShown = $derived(chatSidePanelStore.canDock && chatSidePanelStore.isOpen);
	// the panel can peek while it does not show: closed, or with no cards
	const canPeek = $derived(
		chatSidePanelStore.canDock && !(isPanelShown && chatSidePanelStore.panels.length > 0)
	);

	let isPeeking = $state(false);
	let peekTimer: ReturnType<typeof setTimeout> | undefined;

	// right after the panel is hidden under the pointer, the pointer must leave once before it peeks again
	const peekArea = usePeekArea({
		enabled: () => canPeek && !isPeeking,
		onPeek: () => (isPeeking = true),
		side: 'right',
		width: () => chatSidePanelStore.width ?? remToPx(CHAT_SIDE_PANEL_DEFAULT_WIDTH)
	});

	let wasOpen = untrack(() => chatSidePanelStore.isOpen);

	$effect(() => {
		const open = chatSidePanelStore.isOpen;

		if (wasOpen && !open) peekArea.suppress();

		wasOpen = open;
	});

	// the peek stays while the pointer is on it, and a moment more so a brief slip does not close it
	let isOverPeek = false;

	function enterPeek(): void {
		isOverPeek = true;
		clearTimeout(peekTimer);
	}

	function leavePeek(): void {
		isOverPeek = false;
		clearTimeout(peekTimer);
		peekTimer = setTimeout(() => {
			if (!isOverPeek) isPeeking = false;
		}, CHAT_SIDE_PANEL_PEEK_LEAVE_MS);
	}

	// a click on a peeked card docks the panel; the click still reaches its target (a switch, the folder picker)
	function pinPeek(): void {
		if (chatSidePanelStore.isOpen) return;

		isPeeking = false;
		chatSidePanelStore.toggleOpen();
	}

	// a card added while peeking docks it there: the peek gives way to the panel
	$effect(() => {
		if (!canPeek) isPeeking = false;
	});

	return {
		get canPeek() {
			return canPeek;
		},
		enterPeek,
		get isPanelShown() {
			return isPanelShown;
		},
		get isPeeking() {
			return isPeeking;
		},
		leavePeek,
		pinPeek
	};
}
