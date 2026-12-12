<script lang="ts">
	import SidebarNavigationConversationItem from '@ggml-org/llama-ui/chat/components/app/navigation/SidebarNavigation/SidebarNavigationConversationItem.svelte';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import type { ComponentProps } from 'svelte';

	let props: ComponentProps<typeof SidebarNavigationConversationItem> = $props();
</script>

<!-- the row's menu sits in a tooltip, whose provider the app layout mounts -->
<Tooltip.Provider>
	<SidebarNavigationConversationItem {...props} />
</Tooltip.Provider>
