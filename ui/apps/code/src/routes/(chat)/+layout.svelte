<script lang="ts">
	import { ChatPagesLayout } from '@ggml-org/llama-ui/chat/components/app/index.ts';

	let { children } = $props();
</script>

<!-- a new session starts with the form where a conversation has it, at the bottom -->
<ChatPagesLayout centerFormOnNewChat={false}>
	{@render children?.()}
</ChatPagesLayout>
