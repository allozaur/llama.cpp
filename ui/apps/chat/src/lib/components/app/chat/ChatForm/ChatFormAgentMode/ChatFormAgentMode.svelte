<script lang="ts">
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { ChatFormAgentModeOptions } from '#lib/components/app/chat/index.ts';
	import {
		AGENT_MODE_TITLE,
		AGENT_SERVER_ICON,
		CHAT_FORM_CONTROL_TEXT_CLASS
	} from '#lib/constants/index.ts';
	import { homeMode } from '#lib/hooks/use-environments.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
	import { conversationsStore } from '#lib/stores/index.ts';

	interface Props {
		class?: string;
		disabled?: boolean;
	}

	let { class: className = '', disabled = false }: Props = $props();

	const local = homeMode();
	const added = $derived(agentServers.active);
	const Icon = $derived(added ? AGENT_SERVER_ICON : local.icon);
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger
		class={[
			buttonVariants({ class: CHAT_FORM_CONTROL_TEXT_CLASS, size: 'xs', variant: 'ghost' }),
			className
		]}
		disabled={disabled || conversationsStore.switchingMode}
	>
		<Icon class="size-icon-sm" />

		<span class="sr-only">{AGENT_MODE_TITLE}:</span>

		{added ? agentServers.label(added) : agentServers.homeName || local.label}
	</DropdownMenu.Trigger>

	<DropdownMenu.Content align="start" class="w-72">
		<ChatFormAgentModeOptions />
	</DropdownMenu.Content>
</DropdownMenu.Root>
