<script lang="ts">
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import GlassKey from '#lib/components/app/actions/GlassKey.svelte';
	import ChatScreenEnvironment from '#lib/components/app/chat/ChatScreen/ChatScreenEnvironment.svelte';
	import {
		AGENT_MODE_DESCRIPTION,
		AGENT_MODE_TITLE,
		AGENT_SERVER_ICON
	} from '#lib/constants/index.ts';
	import { homeMode } from '#lib/hooks/use-environments.svelte.ts';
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
			<ChatScreenEnvironment onDisconnect={() => (open = false)} />
		</div>
	</Drawer.Content>
</Drawer.Root>
