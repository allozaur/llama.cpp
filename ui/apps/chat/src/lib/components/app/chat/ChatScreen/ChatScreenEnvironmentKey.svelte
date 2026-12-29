<script lang="ts">
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import * as DropdownMenu from '@ggml-org/llama-ui/ui/dropdown-menu';
	import { ArrowLeftRight } from '@lucide/svelte';
	import GlassKey from '#lib/components/app/actions/GlassKey.svelte';
	import ChatScreenEnvironment from '#lib/components/app/chat/ChatScreen/ChatScreenEnvironment.svelte';
	import { ChatFormAgentModeOptions } from '#lib/components/app/chat/index.ts';
	import {
		AGENT_MODE_DESCRIPTION,
		AGENT_MODE_TITLE,
		AGENT_SERVER_ICON,
		AGENT_SERVER_TEXT,
		CHAT_SIDE_PANEL_ROW_ACTION_CLASS,
		CHAT_SIDE_PANEL_ROW_CLASS
	} from '#lib/constants/index.ts';
	import { canPickEnvironment, homeMode } from '#lib/hooks/use-environments.svelte.ts';
	import { agentServers } from '#lib/stores/agent-servers.svelte.ts';

	interface Props {
		class?: string;
	}

	let { class: className = '' }: Props = $props();

	let open = $state(false);

	const local = homeMode();
	const Icon = $derived(agentServers.active ? AGENT_SERVER_ICON : local.icon);
</script>

<GlassKey
	aria-expanded={open}
	aria-haspopup="dialog"
	class={className}
	icon={Icon}
	iconClass="size-5"
	label={AGENT_MODE_TITLE}
	onclick={() => (open = !open)}
/>

<Drawer.Root bind:open>
	<Drawer.Content>
		<Drawer.Header>
			<Drawer.Title>{AGENT_MODE_TITLE}</Drawer.Title>

			<Drawer.Description class="sr-only">{AGENT_MODE_DESCRIPTION}</Drawer.Description>
		</Drawer.Header>

		<div class="px-4 pb-4">
			<ChatScreenEnvironment />

			{#if canPickEnvironment()}
				<DropdownMenu.Root>
					<DropdownMenu.Trigger
						class={[CHAT_SIDE_PANEL_ROW_CLASS, CHAT_SIDE_PANEL_ROW_ACTION_CLASS]}
					>
						<ArrowLeftRight class="size-icon-md text-muted-foreground" />

						{AGENT_SERVER_TEXT.SWITCH}
					</DropdownMenu.Trigger>

					<DropdownMenu.Content align="start" class="w-80 max-w-[calc(100vw-2rem)]">
						<ChatFormAgentModeOptions />
					</DropdownMenu.Content>
				</DropdownMenu.Root>
			{/if}
		</div>
	</Drawer.Content>
</Drawer.Root>
