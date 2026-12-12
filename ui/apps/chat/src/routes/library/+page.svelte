<script lang="ts">
	import { LibraryPage } from '@ggml-org/llama-ui/chat/components/app/index.ts';
	import { ADVANCED_ENABLED } from '@ggml-org/llama-ui/chat/constants/app.constants.ts';
</script>

{#if ADVANCED_ENABLED}
	<LibraryPage />
{/if}
