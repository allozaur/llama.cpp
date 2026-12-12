<script lang="ts" module>
	import ChatScreenDragOverlay from '@ggml-org/llama-ui/chat/components/app/chat/ChatScreen/ChatScreenDragOverlay.svelte';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	const { Story } = defineMeta({
		component: ChatScreenDragOverlay,
		parameters: {
			layout: 'fullscreen'
		},
		title: 'Llama Chat/Chat/ChatScreen/ChatScreenDragOverlay'
	});
</script>

<Story asChild name="Default">
	<div class="flex h-screen items-center justify-center p-8 text-muted-foreground">
		Page content behind the overlay
	</div>

	<ChatScreenDragOverlay />
</Story>
