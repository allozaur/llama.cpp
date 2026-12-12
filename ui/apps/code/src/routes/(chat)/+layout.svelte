<script lang="ts">
	import { ChatPagesLayout } from '@ggml-org/llama-ui/chat/components/app/index.ts';

	let { children } = $props();
</script>

<!-- a new session starts as a conversation goes on: the form at the bottom, the side panel beside -->
<ChatPagesLayout centerFormOnNewChat={false} sidePanelOnNewChat>
	{@render children?.()}
</ChatPagesLayout>
