<script lang="ts">
	import SidebarNavigation from '@ggml-org/llama-ui/chat/components/app/navigation/SidebarNavigation/SidebarNavigation.svelte';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
</script>

<!-- the sidebar with the tooltip provider +layout.svelte gives it -->
<Tooltip.Provider>
	<SidebarNavigation />
</Tooltip.Provider>
