<script lang="ts">
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import { ChevronDown, Grip } from '@lucide/svelte';
	import ChatFormBackgroundTasksList from '#lib/components/app/chat/ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTasksList.svelte';
	import ContextGaugePanel from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/ContextGaugePanel.svelte';
	import ContextGaugeUsage from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/ContextGaugeUsage.svelte';
	import ChatScreenEnvironment from '#lib/components/app/chat/ChatScreen/ChatScreenEnvironment.svelte';
	import ChatScreenSystemMessage from '#lib/components/app/chat/ChatScreen/ChatScreenSystemMessage.svelte';
	import {
		BACKGROUND_TASKS_STOP_ALL_LABEL,
		CHAT_SIDE_PANEL_CARD_RESIZE_EASING,
		CHAT_SIDE_PANEL_CARD_RESIZE_MS,
		CHAT_SIDE_PANEL_ROW_ENDED_PANELS,
		CHAT_SIDE_PANEL_ROWS_END_CLASS,
		CHAT_SIDE_PANEL_ROWS_END_MARKED_CLASS,
		CHAT_SIDE_PANEL_TEXT,
		CHAT_SIDE_PANEL_TITLES
	} from '#lib/constants/index.ts';
	import { ChatSidePanel } from '#lib/enums/index.ts';
	import { backgroundTasksStore, chatSidePanelStore } from '#lib/stores/index.ts';
	import { smoothHeight } from '#lib/utils/index.ts';

	interface Props {
		panel: ChatSidePanel;
		/** Shows the drag grip; false when there is no other card to swap with. */
		reorderable: boolean;
		onReorderKeydown: (event: KeyboardEvent) => void;
		onReorderPointerDown: (event: PointerEvent) => void;
	}

	let { onReorderKeydown, onReorderPointerDown, panel, reorderable }: Props = $props();

	const REVEAL_ON_CARD_HOVER_CLASS =
		'opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100';

	const open = $derived(!chatSidePanelStore.isCollapsed(panel));
</script>

<Collapsible.Root onOpenChange={(next) => chatSidePanelStore.setCollapsed(panel, !next)} {open}>
	<div class="flex items-center gap-2">
		<Collapsible.Trigger
			class="group/title -my-1 -ml-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-md px-1 py-1 font-medium"
		>
			<span class="shrink-0">{CHAT_SIDE_PANEL_TITLES[panel]}</span>

			{#if panel === ChatSidePanel.CONTEXT}
				<span class="ml-1 flex h-5 min-w-0 items-center truncate font-normal"
					><ContextGaugeUsage /></span
				>
			{/if}

			<ChevronDown
				class={[
					REVEAL_ON_CARD_HOVER_CLASS,
					'size-icon-sm shrink-0 text-muted-foreground transition-[rotate,opacity] duration-200',
					!open && '-rotate-90'
				]}
			/>
		</Collapsible.Trigger>

		{#if panel === ChatSidePanel.BACKGROUND_TASKS && backgroundTasksStore.tasks.length > 1}
			<Button
				class="ml-auto"
				onclick={() => void backgroundTasksStore.stopAll()}
				size="xs"
				variant="secondary"
			>
				{BACKGROUND_TASKS_STOP_ALL_LABEL}
			</Button>
		{/if}

		{#if reorderable}
			<span class="ml-auto flex shrink-0">
				<button
					aria-label={CHAT_SIDE_PANEL_TEXT.REORDER}
					class="{REVEAL_ON_CARD_HOVER_CLASS} -my-1 -mr-1 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground select-none hover:bg-(--action-ghost-hover) hover:text-foreground active:cursor-grabbing"
					onkeydown={onReorderKeydown}
					onpointerdown={onReorderPointerDown}
					title={CHAT_SIDE_PANEL_TEXT.REORDER_HINT}
					type="button"
				>
					<Grip class="size-icon-sm" />
				</button>
			</span>
		{/if}
	</div>

	<!-- reach into the card padding like the rows do, or their rounded hover is clipped -->
	<Collapsible.Content
		class={[
			'-mx-2 px-2',
			open && CHAT_SIDE_PANEL_ROWS_END_MARKED_CLASS,
			open && CHAT_SIDE_PANEL_ROW_ENDED_PANELS.has(panel) && CHAT_SIDE_PANEL_ROWS_END_CLASS
		]}
	>
		<div
			{@attach smoothHeight({
				durationMs: CHAT_SIDE_PANEL_CARD_RESIZE_MS,
				easing: CHAT_SIDE_PANEL_CARD_RESIZE_EASING,
				isEnabled: () => !chatSidePanelStore.isResizing
			})}
		>
			<div class="pt-3">
				{#if panel === ChatSidePanel.ENVIRONMENT}
					<ChatScreenEnvironment />
				{:else if panel === ChatSidePanel.SYSTEM_MESSAGE}
					<ChatScreenSystemMessage />
				{:else if panel === ChatSidePanel.CONTEXT}
					<ContextGaugePanel headless />
				{:else if panel === ChatSidePanel.BACKGROUND_TASKS}
					<ChatFormBackgroundTasksList compact />
				{/if}
			</div>
		</div>
	</Collapsible.Content>
</Collapsible.Root>
