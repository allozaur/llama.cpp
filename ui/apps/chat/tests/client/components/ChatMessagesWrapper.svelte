<script lang="ts">
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import ChatMessages from '#lib/components/app/chat/ChatMessages/ChatMessages.svelte';
	import type { ComponentProps } from 'svelte';

	let props: ComponentProps<typeof ChatMessages> = $props();
</script>

<Tooltip.Provider>
	<ChatMessages {...props} />
</Tooltip.Provider>
