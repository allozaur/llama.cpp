<script lang="ts">
	import DialogMcpServers from '@ggml-org/llama-ui/chat/components/app/dialogs/DialogMcpServers.svelte';
	import DialogSettingsChat from '@ggml-org/llama-ui/chat/components/app/dialogs/DialogSettingsChat.svelte';

	let { panel }: { panel: 'mcp' | 'settings' } = $props();
</script>

{#if panel === 'settings'}
	<DialogSettingsChat open />
{:else}
	<DialogMcpServers open />
{/if}
