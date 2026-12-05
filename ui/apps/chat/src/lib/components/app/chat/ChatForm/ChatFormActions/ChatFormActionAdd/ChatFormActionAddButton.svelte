<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { Plus } from '@lucide/svelte';
	import {
		attachmentTooltipText,
		CHAT_FORM_KEY_ICON_CLASS,
		CHAT_FORM_KEY_SURFACE_CLASS,
		SETTINGS_KEYS
	} from '#lib/constants/index.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { settingsStore } from '#lib/stores/index.ts';

	interface Props {
		disabled?: boolean;
		onclick?: (e: MouseEvent) => void;
	}

	let { disabled = false, onclick }: Props = $props();

	// the core reads the Enable MCP setting itself: the MCP store belongs to the MCP extension
	const isMcpOn = $derived(Boolean(settingsStore.config[SETTINGS_KEYS.ENABLE_MCP]));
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
			<span class="sr-only">{attachmentTooltipText(agenticMode.fromServer, isMcpOn)}</span>

			<Plus class={CHAT_FORM_KEY_ICON_CLASS} />
		</Button>
	</Tooltip.Trigger>

	<Tooltip.Content>
		<p>{attachmentTooltipText(agenticMode.fromServer, isMcpOn)}</p>
	</Tooltip.Content>
</Tooltip.Root>
