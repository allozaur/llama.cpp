<script lang="ts">
	import { ChatScreen, ChatScreenSidePanel, ChatTabs } from '#lib/components/app/index.ts';
	import { CHAT_TABS_OFFSET_CLASS, NEW_CHAT_TAB_ID } from '#lib/constants/index.ts';
	import { conversationsStore, settingsStore, tabsStore } from '#lib/stores/index.ts';
	import { page } from '$app/state';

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
	{#if !showCenteredEmpty && !isUnavailable}
		<ChatScreenSidePanel />
	{/if}
</div>

{@render children?.()}
