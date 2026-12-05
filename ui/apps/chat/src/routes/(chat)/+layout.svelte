<script lang="ts">
	import { ChatScreen, ChatScreenSidePanel, ChatTabs } from '#lib/components/app/index.ts';
	import {
		CHAT_FORM_MOVE_WAIT_MAX_MS,
		CHAT_SIDE_PANEL_PEEK_LEAVE_MS,
		CHAT_SIDE_PANEL_SLIDE_MS,
		CHAT_TABS_OFFSET_CLASS,
		NEW_CHAT_TAB_ID,
		SIDEBAR_DEFAULT_WIDTH
	} from '#lib/constants/index.ts';
	import { ChatFormMovePhase } from '#lib/enums/index.ts';
	import { usePeekArea } from '#lib/hooks/use-peek-area.svelte.ts';
	import {
		chatSidePanelStore,
		conversationsStore,
		deviceStore,
		settingsStore,
		tabsStore,
		uiStore
	} from '#lib/stores/index.ts';
	import { remToPx } from '#lib/utils/css.ts';
	import { isAgentSession } from '#lib/utils/index.ts';
	import { onNavigate } from '$app/navigation';
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { fade } from 'svelte/transition';

	let { children } = $props();

	// the new-chat screen is the bare `#/` route (no conversation id)
	let showCenteredEmpty = $derived(!page.params.id);
	// whether the page wants the panel, and whether it shows. A route change that moves the chat
	// form (a new chat opened or left) or changes the room the panel takes (two sessions, one with
	// its panel closed) waits until the chat is out of sight: the session left keeps its panel
	// drawn while everything fades, the page takes its new width unseen, and all fades back in
	// the side panel is the agent sessions', a read-only one included; a chat has none
	let wantsPanel = $derived(chatSidePanelStore.canDock && chatSidePanelStore.isOpen);
	let isPanelShown = $state(untrack(() => wantsPanel));
	// an agent session opened while llama-server runs without `--agent`: its panel is to read only,
	// through the route change that leaves it too
	let isPanelReadOnly = $derived(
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
	let isPanelFaded = $derived(
		!wantsPanel ||
			isWaitingForChat ||
			uiStore.isChatSwitchAsked ||
			uiStore.chatFormMove === ChatFormMovePhase.LEAVING ||
			uiStore.chatFormMove === ChatFormMovePhase.HIDDEN
	);
	// leaving a session lets it go a moment before the route changes, and its cards would redraw
	// empty while still in view: they go out of sight at once instead, before anything in them changes
	// So does a panel held for a session the route has already left for the new-chat screen
	let isPanelCleared = $derived(
		page.params.id ? !conversationsStore.activeConversation : chatSidePanelStore.isHeld
	);

	// the panel can peek while it does not show, beside an agent session (a chat and the new-chat
	// screen have none)
	let canPeek = $derived(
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

	let showTabs = $derived(
		settingsStore.sessionTabs &&
			(page.params.id || tabsStore.openTabs.some((id) => id !== NEW_CHAT_TAB_ID))
	);

	$effect(() => {
		const id = page.params.id ?? (page.route.id === '/(chat)' ? NEW_CHAT_TAB_ID : undefined);

		if (id && settingsStore.sessionTabs) {
			tabsStore.syncWithRoute(id);
		}
	});
</script>

<!-- the offset is the tab bar's full height (its top padding + h-10), so the chat
     column still fits the viewport and only scrolls when the messages overflow -->
<!-- the chat and, beside it once a panel is docked there, the side panel; min-w-0 lets the chat give
     way to it -->
<div class="flex">
	<div class={['min-w-0 flex-1', showTabs && CHAT_TABS_OFFSET_CLASS]}>
		{#if showTabs}
			<ChatTabs />
		{/if}

		<ChatScreen {showCenteredEmpty} />
	</div>

	<!-- a conversation's own: the new-chat screen has nothing yet for it to show -->
	{#if isPanelShown}
		<ChatScreenSidePanel
			cleared={isPanelCleared}
			faded={isPanelFaded}
			instant={uiStore.chatFormMove === ChatFormMovePhase.HIDDEN}
			readOnly={isPanelReadOnly}
		/>
	{/if}

	<!-- hidden (a new chat, a session with it closed or no cards), the panel peeks over the page from
	     the part of the screen it covers when open, taking no room: it goes when the pointer leaves it -->

	{#if canPeek}
		{#if isPeeking}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				style:width={chatSidePanelStore.width === null
					? undefined
					: `${chatSidePanelStore.width}px`}
				transition:fade={{ duration: CHAT_SIDE_PANEL_SLIDE_MS }}
				class="fixed top-(--sidebar-inset) right-(--sidebar-inset) bottom-(--sidebar-inset) z-40 w-(--chat-side-panel-width)"
				data-slot="side-panel-peek"
				onclickcapture={pinPeek}
				onpointerenter={enterPeek}
				onpointerleave={leavePeek}
			>
				<ChatScreenSidePanel floating readOnly={isPanelReadOnly} />
			</div>
		{/if}
	{/if}
</div>

{@render children?.()}
