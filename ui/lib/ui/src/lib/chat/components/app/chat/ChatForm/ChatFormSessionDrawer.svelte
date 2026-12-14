<!--
	A phone has no side panel and no row of controls under its chat form: the gauge key in the screen's
	top right corner opens this drawer instead. An agent session finds here every card the side panel
	has, under the approvals its tools run with; a plain chat only how full its context is.
-->
<script lang="ts">
	import * as Drawer from '@ggml-org/llama-ui/ui/drawer';
	import ChatFormBackgroundTasksList from '#lib/chat/components/app/chat/ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTasksList.svelte';
	import ContextGaugePanel from '#lib/chat/components/app/chat/ChatForm/ChatFormContextGauge/ContextGaugePanel.svelte';
	import ContextGaugeUsage from '#lib/chat/components/app/chat/ChatForm/ChatFormContextGauge/ContextGaugeUsage.svelte';
	import { gaugePopup } from '#lib/chat/components/app/chat/ChatForm/ChatFormContextGauge/gauge-popup.svelte.ts';
	import ChatFormSessionDrawerMcpServers from '#lib/chat/components/app/chat/ChatForm/ChatFormSessionDrawerMcpServers.svelte';
	import ChatScreenEnvironment from '#lib/chat/components/app/chat/ChatScreen/ChatScreenEnvironment.svelte';
	import ChatScreenSystemMessage from '#lib/chat/components/app/chat/ChatScreen/ChatScreenSystemMessage.svelte';
	import { ChatFormPermissionMode } from '#lib/chat/components/app/chat/index.ts';
	import {
		CHAT_SIDE_PANEL_ROW_ENDED_PANELS,
		CHAT_SIDE_PANEL_TITLES,
		CONTEXT_PANEL_TITLE,
		SESSION_DRAWER_TEXT as TEXT
	} from '#lib/chat/constants/index.ts';
	import { ChatSidePanel } from '#lib/chat/enums/index.ts';
	import { availableChatSidePanels } from '#lib/chat/hooks/use-chat-side-panel-cards.svelte.ts';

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
	// a card: the inset group surface a phone sheet's settings sit in, its text in the body's size
	const CARD_CLASS = 'inset-group-surface text-body';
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
			<!-- every card is a rounded surface of its own under a quiet title, as a phone's settings group
			     their rows: the titles smaller and muted, what the cards hold in the body's size -->
			<div
				class="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pt-2 pb-[max(1.5rem,var(--safe-area-bottom))]"
			>
				{#if showPermissionMode}
					<div class="{CARD_CLASS} flex min-h-12 items-center gap-2 px-4 py-2">
						<span>{TEXT.APPROVALS}</span>

						<span class="ml-auto flex"><ChatFormPermissionMode {disabled} /></span>
					</div>
				{/if}

				{#each panels as panel (panel)}
					<section class="flex flex-col gap-2">
						<h3 class="flex items-center gap-2 px-4 text-label text-muted-foreground">
							{CHAT_SIDE_PANEL_TITLES[panel]}

							{#if panel === ChatSidePanel.CONTEXT}
								<span class="ml-auto min-w-0 truncate text-caption font-normal">
									<ContextGaugeUsage />
								</span>
							{/if}
						</h3>

						{#if panel === ChatSidePanel.MCP_SERVERS}
							<!-- the add to chat sheet's rows, a group surface of their own -->
							<ChatFormSessionDrawerMcpServers />
						{:else}
							<!-- rows carry their own height, so a card that holds them pads only their sides -->
							<div
								class={[
									CARD_CLASS,
									CHAT_SIDE_PANEL_ROW_ENDED_PANELS.has(panel) ? 'px-4 py-2' : 'p-4'
								]}
							>
								{#if panel === ChatSidePanel.BACKGROUND_TASKS}
									<ChatFormBackgroundTasksList compact />
								{:else if panel === ChatSidePanel.ENVIRONMENT}
									<ChatScreenEnvironment />
								{:else if panel === ChatSidePanel.SYSTEM_MESSAGE}
									<ChatScreenSystemMessage {disabled} />
								{:else if panel === ChatSidePanel.CONTEXT}
									<ContextGaugePanel headless showAutoCompact />
								{/if}
							</div>
						{/if}
					</section>
				{/each}
			</div>
		{:else}
			<ContextGaugePanel inDrawer />
		{/if}
	</Drawer.Content>
</Drawer.Root>
