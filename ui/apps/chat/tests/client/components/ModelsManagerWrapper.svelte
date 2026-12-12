<script lang="ts">
	import ModelsManager from '@ggml-org/llama-ui/chat/components/app/models/ModelsManager/ModelsManager.svelte';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
</script>

<!-- The rows mount tooltips, which need the provider +layout.svelte supplies. -->
<Tooltip.Provider>
	<ModelsManager />
</Tooltip.Provider>
