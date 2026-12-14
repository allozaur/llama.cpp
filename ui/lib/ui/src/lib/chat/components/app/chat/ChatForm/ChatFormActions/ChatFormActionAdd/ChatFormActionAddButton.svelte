<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { Plus } from '@lucide/svelte';
	import {
		attachmentTooltipText,
		CHAT_FORM_KEY_ICON_CLASS,
		CHAT_FORM_KEY_SURFACE_CLASS
	} from '#lib/chat/constants/index.ts';
	import { ToolSource } from '#lib/chat/enums/index.ts';
	import { agentMode } from '#lib/chat/stores/agent-mode.svelte.ts';
	import { toolsStore } from '#lib/chat/stores/index.ts';

	interface Props {
		disabled?: boolean;
		onclick?: (e: MouseEvent) => void;
	}

	let { disabled = false, onclick }: Props = $props();

	// the tools store says whether MCP servers are in use: the MCP store belongs to the MCP extension
	const isMcpOn = $derived(toolsStore.isSourceEnabled(ToolSource.MCP));
</script>

<Tooltip.Root>
	<Tooltip.Trigger class="w-full">
		<Button
			class={['file-upload-button size-9 rounded-full p-0 md:size-8', CHAT_FORM_KEY_SURFACE_CLASS]}
			{disabled}
			{onclick}
			type="button"
			variant="ghost"
		>
			<span class="sr-only">{attachmentTooltipText(agentMode.enabled, isMcpOn)}</span>

			<Plus class={CHAT_FORM_KEY_ICON_CLASS} />
		</Button>
	</Tooltip.Trigger>

	<Tooltip.Content>
		<p>{attachmentTooltipText(agentMode.enabled, isMcpOn)}</p>
	</Tooltip.Content>
</Tooltip.Root>
