/**
 * useChatSidePanelLayout - when the chat layout shows the side panel, and when it peeks.
 *
 * A route change that moves the chat form (a new chat opened or left) or changes the room the
 * panel takes (two sessions, one with its panel closed) waits until the chat is out of sight: the
 * session left keeps its panel drawn while everything fades, the page takes its new width unseen,
 * and all fades back in. Hidden, the panel peeks over the page from the part of the screen it
 * covers when open.
 */
import {
	CHAT_FORM_MOVE_WAIT_MAX_MS,
	CHAT_SIDE_PANEL_PEEK_LEAVE_MS,
	SIDEBAR_DEFAULT_WIDTH
} from '#lib/chat/constants/index.ts';
import { ChatFormMovePhase } from '#lib/chat/enums/index.ts';
import { usePeekArea } from '#lib/chat/hooks/use-peek-area.svelte.ts';
import {
	chatSidePanelStore,
	conversationsStore,
	deviceStore,
	uiStore
} from '#lib/chat/stores/index.ts';
import { isAgentSession, remToPx } from '#lib/chat/utils/index.ts';
import { onNavigate } from '$app/navigation';
import { page } from '$app/state';
import { untrack } from 'svelte';

export function useChatSidePanelLayout() {
	// the side panel is the agent sessions', a read-only one included; a chat has none
	const wantsPanel = $derived(chatSidePanelStore.canDock && chatSidePanelStore.isOpen);

	let isPanelShown = $state(untrack(() => wantsPanel));

	// an agent session opened while llama-server runs without `--agent`: its panel is to read only,
	// through the route change that leaves it too
	const isPanelReadOnly = $derived(
		conversationsStore.isUnavailable(
			conversationsStore.conversations.find(({ id }) => id === chatSidePanelStore.sessionId)
		)
	);

	// set while a route change waits for the chat to be out of sight
	let isWaitingForChat = $state(false);
	let waitTimer: ReturnType<typeof setTimeout> | undefined;

	/** That page's panel takes room beside the chat: an agent session's, where it is open. */
	function takesRoom(id: string | undefined): boolean {
		const session = conversationsStore.conversations.find((other) => other.id === id);

		return chatSidePanelStore.takesRoom(id) && isAgentSession(session);
	}

	/** The page is out of sight, or will not be after all: the panel follows the route again. */
	function settlePanel(): void {
		clearTimeout(waitTimer);
		isWaitingForChat = false;
		chatSidePanelStore.release();
		isPanelShown = wantsPanel;
	}

	onNavigate((navigation) => {
		const from = navigation.from?.params?.id;
		const to = navigation.to?.params?.id;

		// a phone has no side panel and its form only switches: nothing to wait for
		if (from === to || deviceStore.isMobile) return;

		const movesForm = !from !== !to;

		if (!movesForm && takesRoom(from) === takesRoom(to)) return;

		if (from) chatSidePanelStore.hold(from);

		isWaitingForChat = true;

		// between two sessions the form stays where it is, so the fade is asked for
		if (!movesForm) uiStore.isChatSwitchAsked = true;

		// a chat that does not fade after all (a form that had no move to make) is not waited for long
		clearTimeout(waitTimer);
		waitTimer = setTimeout(() => {
			if (isWaitingForChat && uiStore.chatFormMove !== ChatFormMovePhase.LEAVING) settlePanel();
		}, CHAT_FORM_MOVE_WAIT_MAX_MS);
	});

	$effect(() => {
		const wants = wantsPanel;
		const move = uiStore.chatFormMove;
		const isWaiting = isWaitingForChat;

		untrack(() => {
			if (!isWaiting) isPanelShown = wants;
			else if (move === ChatFormMovePhase.HIDDEN) settlePanel();
		});
	});

	// a route change fades the cards out with the chat form, and back in with it once the page has
	// its new width: they never slide. The width changes only while both are out of sight
	const isPanelFaded = $derived(
		!wantsPanel ||
			isWaitingForChat ||
			uiStore.isChatSwitchAsked ||
			uiStore.chatFormMove === ChatFormMovePhase.LEAVING ||
			uiStore.chatFormMove === ChatFormMovePhase.HIDDEN
	);
	// leaving a session lets it go a moment before the route changes, and its cards would redraw
	// empty while still in view: they go out of sight at once instead, before anything in them changes
	// So does a panel held for a session the route has already left for the new-chat screen
	const isPanelCleared = $derived(
		page.params.id ? !conversationsStore.activeConversation : chatSidePanelStore.isHeld
	);
	// the panel can peek while it does not show, beside an agent session (a chat and the new-chat
	// screen have none)
	const canPeek = $derived(
		chatSidePanelStore.canDock && !(isPanelShown && chatSidePanelStore.panels.length > 0)
	);

	let isPeeking = $state(false);
	let peekTimer: ReturnType<typeof setTimeout> | undefined;

	// the panel peeks from the part of the screen it covers when open: the pointer resting there a
	// moment shows it; right after it is hidden there, the pointer has to leave first
	const peekArea = usePeekArea({
		enabled: () => canPeek && !isPeeking && !chatSidePanelStore.drag,
		onPeek: () => (isPeeking = true),
		side: 'right',
		width: () => chatSidePanelStore.width ?? remToPx(SIDEBAR_DEFAULT_WIDTH)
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

	// a click on a peeked card keeps the panel: in a session it opens there, beside the chat. The
	// click goes on to what it was for (a switch, the folder picker)
	function pinPeek(): void {
		if (!page.params.id || chatSidePanelStore.isOpen) return;

		isPeeking = false;
		chatSidePanelStore.toggleOpen();
	}

	// a card added while peeking in a session docks it there: the peek gives way to the panel
	$effect(() => {
		if (!canPeek) isPeeking = false;
	});

	return {
		get canPeek() {
			return canPeek;
		},
		enterPeek,
		get isPanelCleared() {
			return isPanelCleared;
		},
		get isPanelFaded() {
			return isPanelFaded;
		},
		get isPanelReadOnly() {
			return isPanelReadOnly;
		},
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
