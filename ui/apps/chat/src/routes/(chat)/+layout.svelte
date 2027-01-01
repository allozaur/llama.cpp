<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { List, PanelRight } from '@lucide/svelte';
	import ChatScreenCanvas from '#lib/components/app/chat/ChatScreen/ChatScreenCanvas.svelte';
	import { ChatScreen, ChatScreenSidePanel, ChatTabs } from '#lib/components/app/index.ts';
	import { CHAT_SIDE_PANEL_SLIDE_MS, NEW_CHAT_TAB_ID, URL_PARAMS } from '#lib/constants/index.ts';
	import { useChatSidePanelLayout } from '#lib/hooks/use-chat-side-panel-layout.svelte.ts';
	import { useComputerName } from '#lib/hooks/use-computer-name.svelte.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import {
		chatCanvasStore,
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
	const showCanvasButton = $derived(
		!chatCanvasStore.open &&
			(chatSidePanelStore.canDock ||
				(agentMode.server && page.params.id) ||
				chatCanvasStore.tabs.length > 0)
	);
	const showTools = $derived(
		!deviceStore.isMobile && (chatSidePanelStore.canDock || showCanvasButton)
	);
	const reserveTools = $derived(showTools && !sidePanel.isPanelShown);
	const panelLabel = $derived(sidePanel.isPanelShown ? 'Hide side panel' : 'Show side panel');
	let toolsWidth = $state(0);
	let chatWidth = $state(0);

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
<div
	style:--chat-toolbar-top={deviceStore.isWindowControlsOverlay
		? 'max(0px, (var(--titlebar-area-height) - var(--chat-tabs-bar-height)) / 2)'
		: 'var(--chat-tabs-padding-top)'}
	class="flex [--side-panel-top:calc(var(--chat-toolbar-top)+var(--chat-tabs-bar-height)+var(--sidebar-inset))]"
>
	<div
		bind:clientWidth={chatWidth}
		style:--chat-toolbar-space={reserveTools
			? `calc(${toolsWidth}px + var(--sidebar-inset))`
			: undefined}
		class={[
			'min-w-0 flex-1',
			(showTabs || reserveTools) && 'md:[--chat-tabs-offset:var(--chat-tabs-height)]',
			(showTabs || reserveTools) &&
				(deviceStore.isWindowControlsOverlay
					? 'md:[--chat-tabs-height:max(0px,calc(var(--chat-tabs-bar-height)-var(--titlebar-area-height)))]'
					: 'md:[--chat-tabs-height:calc(var(--chat-tabs-padding-top)+var(--chat-tabs-bar-height))]')
		]}
	>
		{#if showTabs}
			<ChatTabs />
		{:else if reserveTools}
			<div class="h-(--chat-tabs-height)"></div>
		{/if}

		<ChatScreen {showCenteredEmpty} />
	</div>

	{#if sidePanel.isPanelShown}
		<ChatScreenSidePanel />
	{/if}

	{#if showTools}
		<div class="sticky top-0 z-30 -mt-(--titlebar-area-height) w-0 shrink-0 self-start">
			<div
				bind:offsetWidth={toolsWidth}
				class={[
					'titlebar-no-drag absolute top-(--chat-toolbar-top) right-(--sidebar-inset) flex h-(--chat-tabs-bar-height) w-max items-center gap-1',
					!chatCanvasStore.open && 'mr-(--titlebar-area-end-inset)'
				]}
				data-sidebar-peek-block
			>
				{#if chatSidePanelStore.canDock}
					<Button
						aria-expanded={sidePanel.isPanelShown}
						aria-label={panelLabel}
						class="size-8 rounded-full backdrop-blur-lg aria-expanded:bg-foreground/10"
						onclick={() => chatSidePanelStore.toggleOpen()}
						size="icon"
						title={panelLabel}
						variant="ghost"
					>
						<List class="size-icon-md" />
					</Button>
				{/if}

				{#if showCanvasButton}
					<Button
						aria-expanded={false}
						aria-label="Show canvas"
						class="size-8 rounded-full backdrop-blur-lg"
						onclick={() => (chatCanvasStore.open = true)}
						size="icon"
						title="Show canvas"
						variant="ghost"
					>
						<PanelRight class="size-icon-md" />
					</Button>
				{/if}
			</div>
		</div>
	{/if}

	<ChatScreenCanvas {chatWidth} />

	<!-- a hidden panel peeks over the page where it sits when open, taking no room; it goes when the pointer leaves -->
	{#if sidePanel.canPeek && sidePanel.isPeeking}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			style:right="calc(var(--sidebar-inset) + {chatCanvasStore.width}px)"
			style:width={chatSidePanelStore.width === null ? undefined : `${chatSidePanelStore.width}px`}
			transition:fade={{ duration: CHAT_SIDE_PANEL_SLIDE_MS }}
			class="fixed top-(--side-panel-top) bottom-(--sidebar-inset) z-40 w-(--chat-side-panel-width)"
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
