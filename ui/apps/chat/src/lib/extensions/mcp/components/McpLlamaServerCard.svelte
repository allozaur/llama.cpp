<script lang="ts">
	import type { LlamaServerMcpServer } from '../llama-server';
	import { useLlamaServerView } from './llama-server-view.svelte';
	import McpServerIdentity from './McpServerIdentity.svelte';
	import McpServerTransportBadge from './McpServerTransportBadge.svelte';
	import { Badge } from '@ggml-org/llama-ui/ui/badge';
	import * as Card from '@ggml-org/llama-ui/ui/card';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { ChevronRight, SquareTerminal } from '@lucide/svelte';
	import {
		MCP_LLAMA_SERVER_TEXT as LLAMA_TEXT,
		MCP_SERVER_CARD_ICON_CLASS,
		MCP_SERVER_CARD_NAME_CLASS,
		MCP_SERVER_CARD_SURFACE_CLASS,
		MCP_SERVER_CARD_TEXT as TEXT,
		MCP_STDIO_TRANSPORT_LABEL,
		SWITCH_SIZE
	} from '#lib/constants/index.ts';
	import { deviceStore } from '#lib/stores/index.ts';

	interface Props {
		server: LlamaServerMcpServer;
		/** Opens the server's details, as an MCP server's by URL does. */
		onDetails: () => void;
	}

	let { onDetails, server }: Props = $props();

	const view = useLlamaServerView(() => server);
</script>

<!-- an MCP server llama-server runs from its config file: read-only here, its tools can be
     switched off like those of any other server. Laid out as an MCP server's by URL: the name opens
     the details, the switch stays apart from it, the status has a line of its own -->
<Card.Root class={['!gap-4 bg-muted/30 p-4', MCP_SERVER_CARD_SURFACE_CLASS]}>
	<div class="flex flex-col gap-2">
		<div class="flex items-center gap-3">
			<button
				aria-label="{TEXT.DETAILS}: {server.name}"
				class="group/details -m-1 flex min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-md p-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
				onclick={onDetails}
				type="button"
			>
				<!-- llama-server reports no icon for its servers: the MCP logo stands in, as for a
			     MCP server by URL without one -->
				<McpServerIdentity
					displayName={server.name}
					iconClass={MCP_SERVER_CARD_ICON_CLASS}
					iconRounded="rounded"
					nameClass={MCP_SERVER_CARD_NAME_CLASS}
					showVersion={false}
					showWebsite={false}
				/>

				<ChevronRight
					class="size-icon-sm shrink-0 text-muted-foreground transition-transform duration-200 ease-out-quint group-hover/details:translate-x-0.5 group-hover/details:text-foreground"
				/>
			</button>

			<Switch
				aria-label={LLAMA_TEXT.USE_TOOLS(server.name)}
				checked={view.enabled}
				class="shrink-0"
				onCheckedChange={view.setEnabled}
				size={deviceStore.isMobile ? SWITCH_SIZE.TOUCH : SWITCH_SIZE.DENSE}
			/>
		</div>

		<!-- one line, however much the status says: what does not fit is cut off -->
		<span class="flex max-w-full min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
			<span class="size-2 shrink-0 rounded-full {view.status.lamp}"></span>

			<span class="truncate">{view.status.label}</span>
		</span>
	</div>

	<!-- how it is reached, in the same row as an MCP server's by URL -->
	<div class="flex min-w-0 items-center gap-1.5">
		<McpServerTransportBadge icon={SquareTerminal} label={MCP_STDIO_TRANSPORT_LABEL} />

		<Badge class="h-5 px-1.5 text-caption-sm" variant="secondary">{LLAMA_TEXT.RUN_BY}</Badge>
	</div>

	<p class="line-clamp-2 text-caption text-muted-foreground">{LLAMA_TEXT.CONFIG_NOTE}</p>
</Card.Root>
