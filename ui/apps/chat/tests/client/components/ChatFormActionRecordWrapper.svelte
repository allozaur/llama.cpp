<script lang="ts">
	import ChatFormActionRecord from '@ggml-org/llama-ui/chat/components/app/chat/ChatForm/ChatFormActions/ChatFormActionRecord.svelte';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';

	let {
		micWarning = null,
		onMicClick,
		unavailableReason = null
	}: {
		micWarning?: string | null;
		onMicClick?: () => void;
		unavailableReason?: string | null;
	} = $props();
</script>

<Tooltip.Provider>
	<ChatFormActionRecord {micWarning} {onMicClick} {unavailableReason} />
</Tooltip.Provider>
