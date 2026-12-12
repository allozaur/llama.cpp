<script lang="ts" module>
	import { capabilities } from './fixtures';
	import McpCapabilitiesBadges from '@ggml-org/llama-ui/chat/extensions/mcp/components/McpCapabilitiesBadges.svelte';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	const { Story } = defineMeta({
		component: McpCapabilitiesBadges,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/MCP/McpCapabilitiesBadges'
	});
</script>

<Story args={{ capabilities, onBrowseResources: () => console.log('browse') }} name="Default" />
