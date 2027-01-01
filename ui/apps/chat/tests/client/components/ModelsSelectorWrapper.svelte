<script lang="ts">
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import ModelsSelector from '#lib/components/app/models/ModelsSelector/ModelsSelector.svelte';
	import type { ComponentProps } from 'svelte';

	let props: ComponentProps<typeof ModelsSelector> = $props();
</script>

<Tooltip.Provider>
	<ModelsSelector {...props} />
</Tooltip.Provider>
