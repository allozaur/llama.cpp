<script lang="ts">
	import McpConnectionLogs from '../McpConnectionLogs.svelte';
	import McpServerIdentity from '../McpServerIdentity.svelte';
	import { useMcpServerView } from './mcp-server-view.svelte';
	import McpServerCardDeleteDialog from './McpServerCardDeleteDialog.svelte';
	import McpServerCardEditForm from './McpServerCardEditForm.svelte';
	import McpServerCardHuggingFace from './McpServerCardHuggingFace.svelte';
	import McpServerCardSignIn from './McpServerCardSignIn.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import {
		ChevronLeft,
		Database,
		MessageSquare,
		Pencil,
		RefreshCw,
		Trash2,
		Wrench
	} from '@lucide/svelte';
	import { MCP_SERVER_CARD_TEXT as TEXT, MCP_TRANSPORT_LABELS } from '#lib/constants/index.ts';
	import type { MCPServerSettingsEntry } from '#lib/types/index.ts';
	import { tick } from 'svelte';

	interface Props {
		server: MCPServerSettingsEntry;
		/** Back to the list of servers. */
		onBack: () => void;
		onToggle: (enabled: boolean) => void;
		onUpdate: (updates: Partial<MCPServerSettingsEntry>) => void;
		onDelete: () => void;
		onBrowseResources?: () => void;
	}

	let { onBack, onBrowseResources, onDelete, onToggle, onUpdate, server }: Props = $props();

	const view = useMcpServerView(() => server);

	let isEditing = $state(false);
	let showDeleteDialog = $state(false);
	let editFormRef: McpServerCardEditForm | null = $state(null);

	let connectionRows = $derived(
		[
			{ label: TEXT.ADDRESS, mono: true, value: server.url },
			{
				label: TEXT.CONNECTION_TYPE,
				value: view.transportType ? MCP_TRANSPORT_LABELS[view.transportType] : undefined
			},
			{ label: TEXT.THROUGH_PROXY, value: server.useProxy ? TEXT.YES : TEXT.NO },
			{ label: TEXT.PROTOCOL_VERSION, value: view.protocolVersion },
			{
				label: TEXT.CONNECTED_IN,
				value: view.connectionTimeMs === undefined ? undefined : `${view.connectionTimeMs} ms`
			}
		].filter((row) => row.value)
	);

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

	function saveEditing(url: string, headers: string, useProxy: boolean, name?: string) {
		view.saveEdit(onUpdate, url, headers, useProxy, name);
		isEditing = false;
	}
</script>

{#snippet sectionTitle(title: string, hint?: string)}
	<div class="flex flex-col">
		<h3 class="text-label">{title}</h3>

		{#if hint}
			<p class="text-caption text-muted-foreground">{hint}</p>
		{/if}
	</div>
{/snippet}

{#snippet offer(Icon: typeof Database, title: string, hint: string)}
	<Icon class="mt-0.5 size-icon-md shrink-0 text-muted-foreground" />

	<div class="flex min-w-0 flex-1 flex-col">
		<span class="text-body-sm">{title}</span>

		<span class="text-caption text-muted-foreground">{hint}</span>
	</div>
{/snippet}

<!-- one server, a level below the list: everything its card leaves out. What it offers, how
     it is reached and how the last connection went -->
<div class="flex flex-col gap-6">
	<div class="flex flex-col gap-3">
		<Button class="-ml-2 self-start" onclick={onBack} size="sm" variant="ghost">
			<ChevronLeft />

			{TEXT.BACK}
		</Button>

		<div class="flex items-start justify-between gap-3">
			<div class="flex min-w-0 flex-col gap-1">
				<McpServerIdentity
					displayName={view.displayName}
					faviconUrl={view.faviconUrl}
					iconClass="size-icon-lg"
					iconRounded="rounded"
					nameClass="text-title"
					serverInfo={view.serverInfo}
				/>

				<span class="flex items-center gap-1.5 text-caption text-muted-foreground">
					<span class="size-2 shrink-0 rounded-full {view.status.lamp}"></span>

					{view.status.label}
				</span>
			</div>

			<Switch
				aria-label="Use {view.displayName}"
				checked={view.isOn}
				class="mt-1 shrink-0"
				disabled={view.isError}
				onCheckedChange={onToggle}
			/>
		</div>

		{#if view.errorMessage}
			<p class="rounded-md bg-surface-danger px-3 py-2 text-caption text-fg-danger">
				{view.errorMessage}
			</p>
		{/if}

		{#if view.serverInfo?.description}
			<p class="text-body-sm text-muted-foreground">{view.serverInfo.description}</p>
		{/if}

		<McpServerCardSignIn connected={view.isConnected} {server} />

		<McpServerCardHuggingFace {server} />
	</div>

	{#if isEditing}
		<McpServerCardEditForm
			bind:this={editFormRef}
			onCancel={() => (isEditing = false)}
			onSave={saveEditing}
			serverId={server.id}
			serverLabel={view.displayName}
			serverUrl={server.url}
			serverUseProxy={server.useProxy}
		/>
	{:else}
		{#if view.tools.length > 0 || view.capabilities?.server.resources || view.capabilities?.server.prompts}
			<section class="flex flex-col gap-3">
				{@render sectionTitle(TEXT.WHAT_IT_OFFERS)}

				<div class="flex flex-col divide-y divide-border/50 rounded-xl border border-border/50">
					{#if view.capabilities?.server.resources}
						<div class="flex items-center gap-3 px-3 py-2.5">
							{@render offer(Database, TEXT.RESOURCES, TEXT.RESOURCES_HINT)}

							{#if onBrowseResources}
								<Button onclick={onBrowseResources} size="sm" variant="outline">
									{TEXT.BROWSE_RESOURCES}
								</Button>
							{/if}
						</div>
					{/if}

					{#if view.capabilities?.server.prompts}
						<div class="flex items-start gap-3 px-3 py-2.5">
							{@render offer(MessageSquare, TEXT.PROMPTS, TEXT.PROMPTS_HINT)}
						</div>
					{/if}

					{#if view.tools.length > 0}
						<div class="flex flex-col gap-2 px-3 py-2.5">
							<div class="flex items-start gap-3">
								{@render offer(Wrench, `${TEXT.TOOLS} · ${view.tools.length}`, TEXT.TOOLS_HINT)}
							</div>

							<ul class="flex flex-col gap-2 pl-7">
								{#each view.tools as tool (tool.name)}
									<li class="flex flex-col">
										<span class="font-mono text-caption">{tool.name}</span>

										{#if tool.description}
											<span class="line-clamp-3 text-caption text-muted-foreground">
												{tool.description}
											</span>
										{/if}
									</li>
								{/each}
							</ul>
						</div>
					{/if}
				</div>
			</section>
		{/if}

		{#if view.instructions}
			<section class="flex flex-col gap-3">
				{@render sectionTitle(TEXT.INSTRUCTIONS, TEXT.INSTRUCTIONS_HINT)}

				<p
					class="max-h-48 overflow-y-auto rounded-lg bg-muted/50 p-3 text-caption whitespace-pre-wrap text-muted-foreground"
				>
					{view.instructions}
				</p>
			</section>
		{/if}

		<section class="flex flex-col gap-3">
			{@render sectionTitle(TEXT.CONNECTION)}

			<dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-caption">
				{#each connectionRows as row (row.label)}
					<dt class="text-muted-foreground">{row.label}</dt>

					<dd class={['min-w-0 break-all', row.mono && 'font-mono']}>{row.value}</dd>
				{/each}
			</dl>

			{#if view.logs.length > 0}
				<McpConnectionLogs connectionTimeMs={view.connectionTimeMs} logs={view.logs} />
			{/if}
		</section>

		<div class="flex flex-wrap items-center justify-between gap-2 border-t border-border/30 pt-4">
			<div class="flex gap-2">
				<Button onclick={startEditing} size="sm" variant="outline">
					<Pencil />

					{TEXT.EDIT}
				</Button>

				<Button disabled={view.isConnecting} onclick={view.reconnect} size="sm" variant="outline">
					<RefreshCw class={view.isConnecting ? 'animate-spin' : ''} />

					{TEXT.RECONNECT}
				</Button>
			</div>

			<Button
				class="text-fg-danger hover:text-fg-danger"
				onclick={() => (showDeleteDialog = true)}
				size="sm"
				variant="ghost"
			>
				<Trash2 />

				{TEXT.REMOVE}
			</Button>
		</div>
	{/if}
</div>

<McpServerCardDeleteDialog
	bind:open={showDeleteDialog}
	displayName={view.displayName}
	onConfirm={onDelete}
	onOpenChange={(open) => (showDeleteDialog = open)}
/>
