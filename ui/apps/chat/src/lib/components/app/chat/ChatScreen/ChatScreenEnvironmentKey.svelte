<script lang="ts">
	import { InsetList, SheetHeader } from '@ggml-org/llama-ui/app/sheets';
	import { SHEET_CONTENT_CLASS } from '@ggml-org/llama-ui/constants';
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
		CHAT_SIDE_PANEL_ROW_CLASS,
		SHEET_SHORT_HEIGHT_CLASS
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

<Drawer.Root bind:open shouldScaleBackground={false}>
	<Drawer.Content
		class="gap-0 overflow-hidden {SHEET_SHORT_HEIGHT_CLASS} {SHEET_CONTENT_CLASS}"
		onOpenAutoFocus={(event) => event.preventDefault()}
	>
		<SheetHeader title={AGENT_MODE_TITLE} />

		<Drawer.Description class="sr-only">{AGENT_MODE_DESCRIPTION}</Drawer.Description>

		<div
			class="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,var(--safe-area-bottom))]"
		>
			<InsetList class="px-4 py-2 [&>ul>li+li]:border-t [&>ul>li+li]:border-divider">
				<ChatScreenEnvironment />
			</InsetList>

			{#if canPickEnvironment()}
				<InsetList class="p-2"
					><DropdownMenu.Root>
						<DropdownMenu.Trigger
							class={[CHAT_SIDE_PANEL_ROW_CLASS, CHAT_SIDE_PANEL_ROW_ACTION_CLASS]}
						>
							<ArrowLeftRight class="size-icon-md text-muted-foreground" />

							{AGENT_SERVER_TEXT.SWITCH}
						</DropdownMenu.Trigger>

						<DropdownMenu.Content align="start" class="w-80 max-w-[calc(100vw-2rem)]">
							<ChatFormAgentModeOptions />
						</DropdownMenu.Content>
					</DropdownMenu.Root></InsetList
				>
			{/if}
		</div>
	</Drawer.Content>
</Drawer.Root>
