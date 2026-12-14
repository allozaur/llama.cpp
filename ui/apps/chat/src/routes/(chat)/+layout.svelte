<script lang="ts">
	import { ChatScreen, ChatScreenSidePanel, ChatTabs } from '#lib/components/app/index.ts';
	import { CHAT_SIDE_PANEL_SLIDE_MS, NEW_CHAT_TAB_ID, URL_PARAMS } from '#lib/constants/index.ts';
	import { ChatFormMovePhase } from '#lib/enums/index.ts';
	import { useChatSidePanelLayout } from '#lib/hooks/use-chat-side-panel-layout.svelte.ts';
	import {
		chatSidePanelStore,
		deviceStore,
		settingsStore,
		tabsStore,
		uiStore
	} from '#lib/stores/index.ts';
	import { page } from '$app/state';
	import { fade } from 'svelte/transition';

	let { children } = $props();

	// set before ChatScreen starts, so a `?q=` link never draws the new-chat screen first
	uiStore.deepLinkPrompt = page.url.searchParams.get(URL_PARAMS.QUERY);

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

		<ChatScreen {showCenteredEmpty} />
	</div>

	<!-- a conversation's own: the new-chat screen has nothing yet for it to show -->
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
