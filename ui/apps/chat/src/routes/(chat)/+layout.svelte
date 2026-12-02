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
	import { page } from '$app/state';
	import { untrack } from 'svelte';
	import { fade } from 'svelte/transition';

	let { children } = $props();

	// the new-chat screen is the bare `#/` route (no conversation id)
	let showCenteredEmpty = $derived(!page.params.id);
	// a read-only session has no side panel. Looked up by the URL's id, not the active session:
	// leaving a session clears that first, a moment before the route changes, which would show
	// the panel for that moment
	let isUnavailable = $derived(
		conversationsStore.isUnavailable(
			conversationsStore.conversations.find((session) => session.id === page.params.id)
		)
	);

	// whether the page wants the panel, and whether it shows: a change that comes with the chat
	// form moving (a new chat opened or left) waits until the form is out of sight, so the column
	// changes its width with no form in view to slide sideways
	let wantsPanel = $derived(!showCenteredEmpty && !isUnavailable && chatSidePanelStore.isOpen);
	let isPanelShown = $state(untrack(() => wantsPanel));
	// set while a switch between the new-chat screen and a chat waits for its form to be out of sight
	let isWaitingForForm = false;
	let wasCentered = untrack(() => showCenteredEmpty);

	$effect(() => {
		const wants = wantsPanel;
		const centered = showCenteredEmpty;
		const move = uiStore.chatFormMove;

		untrack(() => {
			if (centered !== wasCentered) {
				wasCentered = centered;
				isWaitingForForm = true;

				// a phone's form only switches, leaving nothing to wait for; elsewhere a form that does
				// not move after all (a chat with nothing in it yet) is not waited for for long
				if (deviceStore.isMobile) {
					isWaitingForForm = false;
				} else {
					setTimeout(() => {
						if (isWaitingForForm && !uiStore.chatFormMove) {
							isWaitingForForm = false;
							isPanelShown = wantsPanel;
						}
					}, CHAT_FORM_MOVE_WAIT_MAX_MS);
				}
			}

			if (isWaitingForForm && move !== ChatFormMovePhase.HIDDEN) return;

			isWaitingForForm = false;
			isPanelShown = wants;
		});
	});

	// a route change fades the cards out with the chat form, and back in with it once the page has
	// its new width: they never slide. The width changes only while both are out of sight
	let isPanelFaded = $derived(!wantsPanel || uiStore.chatFormMove === ChatFormMovePhase.HIDDEN);
	// leaving a session lets it go a moment before the route changes, and its cards would redraw
	// empty while still in view: they go out of sight at once instead, before anything in them changes
	let isPanelCleared = $derived(!!page.params.id && !conversationsStore.activeConversation);

	// the panel can peek while it does not show, beside a session (the new-chat screen has none):
	// room for it, and not a read-only session
	let canPeek = $derived(
		!showCenteredEmpty &&
			chatSidePanelStore.hasRoom &&
			!isUnavailable &&
			!(isPanelShown && chatSidePanelStore.panels.length > 0)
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
		Boolean(settingsStore.config.conversationTabs) &&
			(page.params.id || tabsStore.openTabs.some((id) => id !== NEW_CHAT_TAB_ID))
	);

	$effect(() => {
		const id = page.params.id ?? (page.route.id === '/(chat)' ? NEW_CHAT_TAB_ID : undefined);

		if (id && settingsStore.config.conversationTabs) {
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
		<ChatScreenSidePanel cleared={isPanelCleared} faded={isPanelFaded} />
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
				<ChatScreenSidePanel floating />
			</div>
		{/if}
	{/if}
</div>

{@render children?.()}
