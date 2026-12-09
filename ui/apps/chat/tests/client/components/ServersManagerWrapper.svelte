<script lang="ts">
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { ServersManager } from '#lib/components/app/index.ts';
</script>

<!-- The cards mount tooltips, which need the server +layout.svelte supplies. -->
<Tooltip.Provider>
	<ServersManager />
</Tooltip.Provider>
