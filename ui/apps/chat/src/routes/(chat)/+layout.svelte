<script lang="ts">
	import { ChatPagesLayout } from '@ggml-org/llama-ui/chat/components/app/index.ts';

	let { children } = $props();
</script>

<ChatPagesLayout>
	{@render children?.()}
</ChatPagesLayout>
