<!-- The chat routes' layout: the tabs and the chat screen, which the new chat and a conversation share. -->
<script lang="ts">
	import { ChatScreen, ChatScreenSidePanel, ChatTabs } from '#lib/chat/components/app/index.ts';
	import { CHAT_SIDE_PANEL_SLIDE_MS, NEW_CHAT_TAB_ID } from '#lib/chat/constants/index.ts';
	import { ChatFormMovePhase } from '#lib/chat/enums/index.ts';
	import { useChatSidePanelLayout } from '#lib/chat/hooks/use-chat-side-panel-layout.svelte.ts';
	import {
		chatSidePanelStore,
		deviceStore,
		settingsStore,
		tabsStore,
		uiStore
	} from '#lib/chat/stores/index.ts';
	import { page } from '$app/state';
	import { type Snippet, untrack } from 'svelte';
	import { fade } from 'svelte/transition';

	interface Props {
		children?: Snippet;
		/** Whether a new chat lifts its form to the screen's middle, or keeps it at the bottom (see ChatScreen). */
		centerFormOnNewChat?: boolean;
		/** Whether the new-chat screen has the side panel beside it, as an agent session does. */
		sidePanelOnNewChat?: boolean;
	}

	let { centerFormOnNewChat = true, children, sidePanelOnNewChat = false }: Props = $props();

	// before the panel's layout first reads it, so a new chat opens with the panel already there
	chatSidePanelStore.onNewChat = untrack(() => sidePanelOnNewChat);

	$effect.pre(() => {
		chatSidePanelStore.onNewChat = sidePanelOnNewChat;
	});

	// the new-chat screen is the bare `#/` route (no conversation id)
	let showCenteredEmpty = $derived(!page.params.id);

	// when the side panel shows beside the chat, fades with it and peeks over the page
	const sidePanel = useChatSidePanelLayout();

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

<!-- the chat and, beside it once a panel is docked there, the side panel; min-w-0 lets the chat give
     way to it. The chat makes room for the tab bar's height with its padding, so its column still
     fits the viewport; in the title bar strip, only what of the bar the strip can't hold -->
<div class="flex">
	<div
		class={[
			'min-w-0 flex-1',
			showTabs && 'md:[--chat-tabs-offset:var(--chat-tabs-height)]',
			showTabs &&
				(deviceStore.isWindowControlsOverlay
					? 'md:[--chat-tabs-height:max(0px,calc(var(--chat-tabs-bar-height)-var(--titlebar-area-height)))]'
					: 'md:[--chat-tabs-height:calc(var(--chat-tabs-padding-top)+var(--chat-tabs-bar-height))]')
		]}
	>
		{#if showTabs}
			<ChatTabs />
		{/if}

		<ChatScreen {centerFormOnNewChat} {showCenteredEmpty} />
	</div>

	<!-- an agent session's, and the new-chat screen's where the app asks for it -->
	{#if sidePanel.isPanelShown}
		<ChatScreenSidePanel
			cleared={sidePanel.isPanelCleared}
			faded={sidePanel.isPanelFaded}
			instant={uiStore.chatFormMove === ChatFormMovePhase.HIDDEN}
			readOnly={sidePanel.isPanelReadOnly}
		/>
	{/if}

	<!-- hidden (a new chat, a session with it closed or no cards), the panel peeks over the page from
	     the part of the screen it covers when open, taking no room: it goes when the pointer leaves it -->

	{#if sidePanel.canPeek}
		{#if sidePanel.isPeeking}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				style:width={chatSidePanelStore.width === null
					? undefined
					: `${chatSidePanelStore.width}px`}
				transition:fade={{ duration: CHAT_SIDE_PANEL_SLIDE_MS }}
				class="fixed top-(--sidebar-inset) right-(--sidebar-inset) bottom-(--sidebar-inset) z-40 w-(--chat-side-panel-width)"
				data-slot="side-panel-peek"
				onclickcapture={sidePanel.pinPeek}
				onpointerenter={sidePanel.enterPeek}
				onpointerleave={sidePanel.leavePeek}
			>
				<ChatScreenSidePanel floating readOnly={sidePanel.isPanelReadOnly} />
			</div>
		{/if}
	{/if}
</div>

{@render children?.()}
