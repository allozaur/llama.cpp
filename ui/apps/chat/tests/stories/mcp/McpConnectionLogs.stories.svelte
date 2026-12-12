<script lang="ts" module>
	import { connectionLogs } from './fixtures';
	import McpConnectionLogs from '@ggml-org/llama-ui/chat/extensions/mcp/components/McpConnectionLogs.svelte';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	const { Story } = defineMeta({
		component: McpConnectionLogs,
		parameters: {
			layout: 'centered'
		},
		title: 'Llama Chat/MCP/McpConnectionLogs'
	});
</script>

<Story
	args={{ class: 'w-[32rem]', connectionTimeMs: 301, defaultExpanded: true, logs: connectionLogs }}
	name="Default"
/>
