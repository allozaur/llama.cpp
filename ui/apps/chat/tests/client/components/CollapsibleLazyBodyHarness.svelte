<script lang="ts">
	import CollapsibleContentBlock from '@ggml-org/llama-ui/chat/components/app/content/CollapsibleContentBlock.svelte';
	import CollapsibleTerminalBlock from '@ggml-org/llama-ui/chat/components/app/content/CollapsibleTerminalBlock.svelte';

	interface Props {
		variant: 'content' | 'terminal';
		open: boolean;
	}

	let { open, variant }: Props = $props();
</script>

{#if variant === 'content'}
	<CollapsibleContentBlock {open} title="Block">
		<span>collapsible-body-marker</span>
	</CollapsibleContentBlock>
{:else}
	<CollapsibleTerminalBlock {open} title="Block">
		<span>collapsible-body-marker</span>
	</CollapsibleTerminalBlock>
{/if}
