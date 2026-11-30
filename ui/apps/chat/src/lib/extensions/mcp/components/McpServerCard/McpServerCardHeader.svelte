<script lang="ts">
	import McpServerIdentity from '../McpServerIdentity.svelte';
	import { Switch } from '@ggml-org/llama-ui/ui/switch';
	import type { MCPServerInfo } from '#lib/types/index.ts';

	interface Props {
		displayName: string;
		faviconUrl?: string | null;
		enabled: boolean;
		disabled?: boolean;
		onToggle: (enabled: boolean) => void;
		serverInfo?: MCPServerInfo;
		/** How the server is doing, in plain words, with its lamp. */
		statusLabel: string;
		statusLampClass: string;
	}

	let {
		disabled = false,
		displayName,
		enabled,
		faviconUrl,
		onToggle,
		serverInfo,
		statusLabel,
		statusLampClass
	}: Props = $props();
</script>

<!-- who the server is and whether it works: the rest is in its details -->
<div class="flex items-start justify-between gap-3">
	<div class="flex min-w-0 flex-col gap-1">
		<McpServerIdentity
			{displayName}
			{faviconUrl}
			iconClass="size-icon-lg"
			iconRounded="rounded"
			nameClass="leading-6 font-medium"
			{serverInfo}
			showVersion={false}
			showWebsite={false}
		/>

		<span class="flex items-center gap-1.5 text-caption text-muted-foreground">
			<span class="size-2 shrink-0 rounded-full {statusLampClass}"></span>

			{statusLabel}
		</span>
	</div>

	<Switch
		aria-label="Use {displayName}"
		checked={enabled}
		class="mt-0.5 shrink-0"
		{disabled}
		onCheckedChange={onToggle}
	/>
</div>
