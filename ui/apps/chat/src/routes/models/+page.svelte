<script lang="ts">
	import { ModelsPage } from '@ggml-org/llama-ui/chat/components/app/index.ts';
	import { ADVANCED_ENABLED } from '@ggml-org/llama-ui/chat/constants/app.constants.ts';
</script>

{#if ADVANCED_ENABLED}
	<ModelsPage />
{/if}
