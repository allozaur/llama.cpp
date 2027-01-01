<script lang="ts">
	import ChatLayout from '../../../src/routes/(chat)/+layout.svelte';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import ChatScreen from '#lib/components/app/chat/ChatScreen/ChatScreen.svelte';
	import ChatScreenCanvas from '#lib/components/app/chat/ChatScreen/ChatScreenCanvas.svelte';
	import SidebarNavigation from '#lib/components/app/navigation/SidebarNavigation/SidebarNavigation.svelte';

	let { canvas = false, layout = false, showCenteredEmpty = false } = $props();
</script>

{#snippet emptyPage()}{/snippet}

<Tooltip.Provider>
	{#if canvas}
		<ChatScreenCanvas />
	{:else if layout}
		<div class="flex flex-col overflow-x-clip md:flex-row">
			<SidebarNavigation isRevealed={false} />

			<div class="min-w-0 flex-1 bg-background md:pt-(--titlebar-area-height)">
				<ChatLayout children={emptyPage} />
			</div>
		</div>
	{:else}
		<ChatScreen {showCenteredEmpty} />
	{/if}
</Tooltip.Provider>
