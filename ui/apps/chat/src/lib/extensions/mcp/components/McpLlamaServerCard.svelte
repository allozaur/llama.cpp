<script lang="ts">
	import type { LlamaServerMcpServer } from '../llama-server';
	import McpServerCardToolsList from './McpServerCard/McpServerCardToolsList.svelte';
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import * as Card from '@ggml-org/llama-ui/ui/card';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { SquareTerminal } from '@lucide/svelte';
	import { MCP_SERVER_CARD_SURFACE_CLASS } from '#lib/constants/index.ts';
	import { ToolSource } from '#lib/enums/index.ts';
	// direct import of the store, not via the barrel, to avoid circular deps
	import { toolsStore } from '#lib/stores/tools.svelte.ts';

	interface Props {
		server: LlamaServerMcpServer;
		/** Opens the server's details, as an MCP server's by URL does. */
		onDetails: () => void;
	}

	let { onDetails, server }: Props = $props();

	// the same group key the tools settings switch the server's tools off with
	let groupKey = $derived(toolsStore.getGroupKey(ToolSource.MCP, server.groupId));
	let enabled = $derived(toolsStore.isToolEnabled(groupKey));
	let tools = $derived(
		server.tools.map(({ definition }) => ({
			description: definition.function.description,
			name: definition.function.name
		}))
	);
</script>

<!-- an MCP server llama-server runs from its config file: read-only here, its tools can be
     switched off like those of any other server. Laid out as an MCP server's by URL: the name and
     status open the details, the switch stays apart from them -->
<Card.Root class={['!gap-4 bg-muted/30 p-4', MCP_SERVER_CARD_SURFACE_CLASS]}>
	<div class="flex items-start gap-3">
		<button
			aria-label="{TEXT.DETAILS}: {server.name}"
			class="group/details -m-1 flex min-w-0 flex-1 cursor-pointer flex-col items-start gap-2 rounded-md p-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
			onclick={onDetails}
			type="button"
		>
			<span class="flex max-w-full min-w-0 items-center gap-1">
				<!-- llama-server reports no icon for its servers: the MCP logo stands in, as for a
				     MCP server by URL without one -->
				<McpServerIdentity
					displayName={server.name}
					iconClass="size-icon-lg"
					iconRounded="rounded"
					nameClass="leading-6 font-medium"
					showVersion={false}
					showWebsite={false}
				/>

				<ChevronRight
					class="size-icon-sm shrink-0 text-muted-foreground transition-transform duration-200 ease-out-quint group-hover/details:translate-x-0.5 group-hover/details:text-foreground"
				/>
			</span>

			<span class="flex items-center gap-1.5 text-caption text-muted-foreground">
				<span class="size-2 shrink-0 rounded-full {view.status.lamp}"></span>

				{view.status.label}
			</span>
		</button>

		<Switch
			aria-label="Use the tools of {server.name}"
			checked={enabled}
			onCheckedChange={(checked) => toolsStore.setToolEnabled(groupKey, checked)}
		/>
	</div>

	<p class="text-caption text-muted-foreground">
		llama-server starts this server from its config file. To change or remove it, edit the file and
		restart llama-server.
	</p>

	{#if tools.length > 0}
		<McpServerCardToolsList {tools} />
	{/if}
</Card.Root>
