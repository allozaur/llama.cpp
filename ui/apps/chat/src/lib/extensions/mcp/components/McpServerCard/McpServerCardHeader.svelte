<script lang="ts">
	import McpServerIdentity from '../McpServerIdentity.svelte';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import { ChevronRight } from '@lucide/svelte';
	import {
		MCP_SERVER_CARD_ICON_CLASS,
		MCP_SERVER_CARD_NAME_CLASS,
		MCP_SERVER_CARD_TEXT as TEXT,
		SWITCH_SIZE
	} from '#lib/constants/index.ts';
	import { deviceStore } from '#lib/stores/index.ts';
	import type { MCPServerInfo } from '#lib/types/index.ts';
	import type { Snippet } from 'svelte';

	interface Props {
		displayName: string;
		faviconUrl?: string | null;
		enabled: boolean;
		disabled?: boolean;
		onToggle: (enabled: boolean) => void;
		/** Opens the server's details: the name and status are the way in. */
		onDetails: () => void;
		serverInfo?: MCPServerInfo;
		/** How the server is doing, in plain words, with its lamp. */
		statusLabel: string;
		statusLampClass: string;
		/** Controls drawn before the switch, such as the actions menu. */
		actions?: Snippet;
	}

	let {
		actions,
		disabled = false,
		displayName,
		enabled,
		faviconUrl,
		onDetails,
		onToggle,
		serverInfo,
		statusLabel,
		statusLampClass
	}: Props = $props();
</script>

<!-- who the server is and whether it works; the name opens the details, the controls at the end
     stay apart from it, and the status has the card's whole width to itself -->
<div class="flex flex-col gap-2">
	<div class="flex items-center gap-3">
		<button
			aria-label="{TEXT.DETAILS}: {displayName}"
			class="group/details -m-1 flex min-w-0 flex-1 cursor-pointer items-center gap-1 rounded-md p-1 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
			onclick={onDetails}
			type="button"
		>
			<McpServerIdentity
				{displayName}
				{faviconUrl}
				iconClass={MCP_SERVER_CARD_ICON_CLASS}
				iconRounded="rounded"
				nameClass={MCP_SERVER_CARD_NAME_CLASS}
				{serverInfo}
				showVersion={false}
				showWebsite={false}
			/>

			<ChevronRight
				class="size-icon-sm shrink-0 text-muted-foreground transition-transform duration-200 ease-out-quint group-hover/details:translate-x-0.5 group-hover/details:text-foreground"
			/>
		</button>

		<div class="flex shrink-0 items-center gap-1">
			{@render actions?.()}

			<Switch
				aria-label="Use {displayName}"
				checked={enabled}
				class="ml-1"
				{disabled}
				onCheckedChange={onToggle}
				size={deviceStore.isMobile ? SWITCH_SIZE.TOUCH : SWITCH_SIZE.DENSE}
			/>
		</div>
	</div>

	<!-- one line, however much the status says: what does not fit is cut off -->
	<span class="flex max-w-full min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
		<span class="size-2 shrink-0 rounded-full {statusLampClass}"></span>

		<span class="truncate">{statusLabel}</span>
	</span>
</div>
