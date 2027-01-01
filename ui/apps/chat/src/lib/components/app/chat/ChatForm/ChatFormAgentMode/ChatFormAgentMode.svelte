<script lang="ts">
	import { buttonVariants } from '@ggml-org/llama-ui/ui/button';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import * as Tooltip from '@ggml-org/llama-ui/ui/tooltip';
	import { ChatFormAgentModeOptions } from '#lib/components/app/chat/index.ts';
	import {
		AGENT_MODE_TITLE,
		AGENT_SERVER_ICON,
		CHAT_FORM_CONTROL_TEXT_CLASS
	} from '#lib/constants/index.ts';
	import { homeMode } from '#lib/hooks/use-environments.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';

	interface Props {
		class?: string;
		disabled?: boolean;
	}

	let { class: className = '', disabled = false }: Props = $props();

	const local = homeMode();
	const added = $derived(agentServers.active);
	const Icon = $derived(added ? AGENT_SERVER_ICON : local.icon);
	const triggerClass = $derived([
		buttonVariants({ class: CHAT_FORM_CONTROL_TEXT_CLASS, size: 'xs', variant: 'ghost' }),
		'max-w-40',
		className
	]);
</script>

<DropdownMenu.Root>
	<Tooltip.Root disabled={!agentServers.isRemoteClient}>
		<Tooltip.Trigger>
			{#snippet child({ props })}
				<DropdownMenu.Trigger {...props} class={triggerClass} {disabled}>
					<Icon class="size-icon-sm shrink-0" />

					<span class="sr-only">{AGENT_MODE_TITLE}:</span>

					<span class="truncate"
						>{agentServers.isRemoteClient ? agentServers.activeHostName : local.label}</span
					>
				</DropdownMenu.Trigger>
			{/snippet}
		</Tooltip.Trigger>

		<Tooltip.Content><p class="break-all">{agentServers.activeHostName}</p></Tooltip.Content>
	</Tooltip.Root>

	<DropdownMenu.Content align="start" class="w-80 max-w-[calc(100vw-2rem)]">
		<div class="px-2 py-1 text-caption text-muted-foreground">Runs on</div>

		<ChatFormAgentModeOptions />
	</DropdownMenu.Content>
</DropdownMenu.Root>
