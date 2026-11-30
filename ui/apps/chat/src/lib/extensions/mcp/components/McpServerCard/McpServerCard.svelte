<script lang="ts">
	import { useMcpServerView } from './mcp-server-view.svelte';
	import McpServerCardActions from './McpServerCardActions.svelte';
	import McpServerCardDeleteDialog from './McpServerCardDeleteDialog.svelte';
	import McpServerCardHeader from './McpServerCardHeader.svelte';
	import McpServerCardHuggingFace from './McpServerCardHuggingFace.svelte';
	import McpServerCardSignIn from './McpServerCardSignIn.svelte';
	import * as Card from '@ggml-org/llama-ui/ui/card';
	import { Skeleton } from '@ggml-org/llama-ui/ui/skeleton';
	import type { MCPServerSettingsEntry } from '#lib/types/index.ts';
	import { tick } from 'svelte';

	interface Props {
		server: MCPServerSettingsEntry;
		enabled?: boolean;
		onToggle: (enabled: boolean) => void;
		onUpdate: (updates: Partial<MCPServerSettingsEntry>) => void;
		onDelete: () => void;
		/** Opens the server's details, where everything the card leaves out is. */
		onDetails: () => void;
	}

	let { enabled, onDelete, onDetails, onToggle, onUpdate, server }: Props = $props();

	const view = useMcpServerView(
		() => server,
		() => enabled
	);

	let isEditing = $derived(!server.url.trim());
	let showDeleteDialog = $state(false);
	let editFormRef: McpServerCardEditForm | null = $state(null);

	async function startEditing() {
		isEditing = true;
		await tick();
		editFormRef?.setInitialValues(
			server.url,
			server.headers || '',
			server.useProxy || false,
			view.displayName
		);
	}

	function cancelEditing() {
		if (server.url.trim()) {
			isEditing = false;
		} else {
			onDelete();
		}
	}

	function saveEditing(url: string, headers: string, useProxy: boolean, name?: string) {
		view.saveEdit(onUpdate, url, headers, useProxy, name);
		isEditing = false;
	}
	import { MCP_SERVER_CARD_SURFACE_CLASS } from '#lib/constants/index.ts';
</script>

<!-- the essentials: who the server is, whether it works, and what it needs from you. The
     rest is in its details -->
<Card.Root class={['!gap-4 bg-muted/30 p-4', MCP_SERVER_CARD_SURFACE_CLASS]}>
	{#if isEditing}
		<McpServerCardEditForm
			bind:this={editFormRef}
			onCancel={cancelEditing}
			onSave={saveEditing}
			serverId={server.id}
			serverLabel={view.displayName}
			serverUrl={server.url}
			serverUseProxy={server.useProxy}
		/>
	{:else}
		<McpServerCardHeader
			disabled={view.isError}
			displayName={view.displayName}
			enabled={view.isOn}
			faviconUrl={view.faviconUrl}
			{onDetails}
			{onToggle}
			serverInfo={view.serverInfo}
			statusLabel={view.status.label}
			statusLampClass={view.status.lamp}
		>
			{#snippet actions()}
				<McpServerCardActions
					isHealthChecking={view.isConnecting}
					onDelete={() => (showDeleteDialog = true)}
					onEdit={startEditing}
					onRefresh={view.reconnect}
				/>
			{/snippet}
		</McpServerCardHeader>

		{#if view.isPending}
			<div class="space-y-1.5">
				<Skeleton class="h-3 w-full" />

				<Skeleton class="h-3 w-2/3" />
			</div>
		{:else if view.errorMessage}
			<p class="line-clamp-2 text-caption text-fg-danger">{view.errorMessage}</p>
		{:else if view.serverInfo?.description}
			<p class="line-clamp-2 text-caption text-muted-foreground">
				{view.serverInfo.description}
			</p>
		{/if}

		<McpServerCardSignIn connected={view.isConnected} {server} />

		<McpServerCardHuggingFace {server} />
	{/if}
</Card.Root>

<McpServerCardDeleteDialog
	bind:open={showDeleteDialog}
	displayName={view.displayName}
	onConfirm={onDelete}
	onOpenChange={(open) => (showDeleteDialog = open)}
/>
