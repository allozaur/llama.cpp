<script lang="ts">
	import { ChatScreen, ChatScreenSidePanel, ChatTabs } from '#lib/components/app/index.ts';
	import { CHAT_SIDE_PANEL_SLIDE_MS, NEW_CHAT_TAB_ID, URL_PARAMS } from '#lib/constants/index.ts';
	import { useChatSidePanelLayout } from '#lib/hooks/use-chat-side-panel-layout.svelte.ts';
	import { useComputerName } from '#lib/hooks/use-computer-name.svelte.ts';
	import {
		chatSidePanelStore,
		deviceStore,
		settingsStore,
		tabsStore,
		uiStore
	} from '#lib/stores/index.ts';
	import { page } from '$app/state';
	import { onDestroy } from 'svelte';
	import { fade } from 'svelte/transition';

	let { children } = $props();

	// set before ChatScreen starts, so a `?q=` link never draws the new-chat screen first
	uiStore.deepLinkPrompt = page.url.searchParams.get(URL_PARAMS.QUERY);

	// the new-chat screen is the bare `#/` route (no conversation id)
	let showCenteredEmpty = $derived(!page.params.id);

	const sidePanel = useChatSidePanelLayout();

	useComputerName();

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

	onDestroy(() => tabsStore.leaveTabs());
</script>

<!-- the tab bar's height with its padding, so the chat column still fits the viewport; in the
     title bar strip, only what of the bar the strip can't hold -->
<!-- min-w-0 lets the chat shrink for the side panel -->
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

	{#if sidePanel.isPanelShown}
		<ChatScreenSidePanel />
	{/if}

	<!-- a hidden panel peeks over the page where it sits when open, taking no room; it goes when the pointer leaves -->
	{#if sidePanel.canPeek && sidePanel.isPeeking}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			style:width={chatSidePanelStore.width === null ? undefined : `${chatSidePanelStore.width}px`}
			transition:fade={{ duration: CHAT_SIDE_PANEL_SLIDE_MS }}
			class="fixed top-(--sidebar-inset) right-(--sidebar-inset) bottom-(--sidebar-inset) z-40 w-(--chat-side-panel-width)"
			data-slot="side-panel-peek"
			onclickcapture={sidePanel.pinPeek}
			onpointerenter={sidePanel.enterPeek}
			onpointerleave={sidePanel.leavePeek}
		>
			<ChatScreenSidePanel floating />
		</div>
	{/if}
</div>

{@render children?.()}
