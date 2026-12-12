<script lang="ts">
	import ModelsSelectorSheet from '@ggml-org/llama-ui/chat/components/app/models/ModelsSelector/ModelsSelectorSheet.svelte';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import type { ComponentProps } from 'svelte';

	let props: ComponentProps<typeof ModelsSelectorSheet> = $props();
</script>

<!-- The held-row menu mounts a tooltip, which needs the provider +layout.svelte supplies. -->
<Tooltip.Provider>
	<ModelsSelectorSheet {...props} />
</Tooltip.Provider>
