<script lang="ts">
	import ChatMessageStatistics from '@ggml-org/llama-ui/chat/components/app/chat/ChatMessages/ChatMessageStatistics/ChatMessageStatistics.svelte';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import type { ComponentProps } from 'svelte';

	let props: ComponentProps<typeof ChatMessageStatistics> = $props();
</script>

<Tooltip.Provider>
	<ChatMessageStatistics {...props} />
</Tooltip.Provider>
