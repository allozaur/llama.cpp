<!--
	A phone has no side panel and no row of controls under its chat form: the gauge key in the screen's
	top right corner opens this drawer instead. An agent session finds here every card the side panel
	has, under the approvals its tools run with; a plain chat only how full its context is.
-->
<script lang="ts">
	import ChatScreenEnvironment from '../ChatScreen/ChatScreenEnvironment.svelte';
	import ChatScreenMcpServers from '../ChatScreen/ChatScreenMcpServers.svelte';
	import ChatScreenSystemMessage from '../ChatScreen/ChatScreenSystemMessage.svelte';
	import ChatFormBackgroundTasksList from './ChatFormBackgroundTasks/ChatFormBackgroundTasksList.svelte';
	import ContextGaugePanel from './ChatFormContextGauge/ContextGaugePanel.svelte';
	import ContextGaugeUsage from './ChatFormContextGauge/ContextGaugeUsage.svelte';
	import { gaugePopup } from './ChatFormContextGauge/gauge-popup.svelte';
	import ChatFormPermissionMode from './ChatFormPermissionMode/ChatFormPermissionMode.svelte';
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import {
		CHAT_SIDE_PANEL_TITLES,
		CONTEXT_PANEL_TITLE,
		SESSION_DRAWER_TEXT as TEXT
	} from '#lib/constants/index.ts';
	import { ChatSidePanel } from '#lib/enums/index.ts';
	import { availableChatSidePanels } from '#lib/hooks/use-chat-side-panel-cards.svelte.ts';

	interface Props {
		/** An agent session, or a chat on a server with the agent features: every card shows. */
		agent?: boolean;
		disabled?: boolean;
		/** A session read without the agent features: it still says where it worked. */
		readOnly?: boolean;
		/** The approvals the Computer's tools run with. */
		showPermissionMode?: boolean;
	}

	let {
		agent = false,
		disabled = false,
		readOnly = false,
		showPermissionMode = false
	}: Props = $props();

	const panels = $derived(availableChatSidePanels(readOnly));
</script>

<Drawer.Root bind:open={gaugePopup.open}>
	<Drawer.Content>
		<Drawer.Header>
			<Drawer.Title>{agent ? TEXT.TITLE : CONTEXT_PANEL_TITLE}</Drawer.Title>

			<Drawer.Description class="sr-only">
				{agent ? TEXT.DESCRIPTION : TEXT.CONTEXT_DESCRIPTION}
			</Drawer.Description>
		</Drawer.Header>

		{#if agent}
			<div
				class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pb-[max(1rem,var(--safe-area-bottom))]"
			>
				{#if showPermissionMode}
					<div class="flex flex-wrap items-center gap-2">
						<span class="font-medium">{TEXT.APPROVALS}</span>

						<span class="ml-auto flex"><ChatFormPermissionMode {disabled} /></span>
					</div>
				{/if}

				{#each panels as panel (panel)}
					<section class="flex flex-col gap-3">
						<h3 class="flex items-center gap-2 font-medium">
							{CHAT_SIDE_PANEL_TITLES[panel]}

							{#if panel === ChatSidePanel.CONTEXT}
								<span class="min-w-0 truncate font-normal"><ContextGaugeUsage /></span>
							{/if}
						</h3>

						{#if panel === ChatSidePanel.BACKGROUND_TASKS}
							<ChatFormBackgroundTasksList compact />
						{:else if panel === ChatSidePanel.MCP_SERVERS}
							<ChatScreenMcpServers />
						{:else if panel === ChatSidePanel.ENVIRONMENT}
							<ChatScreenEnvironment />
						{:else if panel === ChatSidePanel.SYSTEM_MESSAGE}
							<ChatScreenSystemMessage {disabled} />
						{:else if panel === ChatSidePanel.CONTEXT}
							<ContextGaugePanel headless showAutoCompact />
						{/if}
					</section>
				{/each}
			</div>
		{:else}
			<ContextGaugePanel inDrawer />
		{/if}
	</Drawer.Content>
</Drawer.Root>
