<!--
	The chat screen's side panel, across the chat from the sidebar: the panels the user dragged out
	of their popovers, kept beside the conversation. The panel itself is only a column on the page:
	each thing docked in it is a surface of its own, as far from the next as the column stands from
	the window's edge. It takes no room until something is docked. While a panel is on its way, the
	place it would land is drawn at the window's right edge and lights up once the pointer reaches
	it. The column is as wide as the sidebar by default, and its left edge drags between the same
	bounds; a double click on the edge goes back to the default. A card is carried up or down by the
	grip in its corner: it follows the pointer, and trades places with a neighbour once it is past
	that neighbour's middle.
-->
<script lang="ts">
	import ChatFormBackgroundTasksList from '../ChatForm/ChatFormBackgroundTasks/ChatFormBackgroundTasksList.svelte';
	import ContextGaugePanel from '../ChatForm/ChatFormContextGauge/ContextGaugePanel.svelte';
	import ChatScreenEnvironment from './ChatScreenEnvironment.svelte';
	import ChatScreenMcpServers from './ChatScreenMcpServers.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Grip, PanelRight, X } from '@lucide/svelte';
	import {
		BACKGROUND_TASKS_DIALOG_TITLE,
		BACKGROUND_TASKS_STOP_ALL_LABEL,
		CHAT_SIDE_PANEL_SLIDE_MS,
		SETTINGS_KEYS
	} from '#lib/constants/index.ts';
	import { ChatSidePanel, KeyboardKey, MouseButton } from '#lib/enums/index.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { backgroundTasksStore, chatSidePanelStore, settingsStore } from '#lib/stores/index.ts';
	import { flip } from 'svelte/animate';
	import { fade, slide } from 'svelte/transition';

	// the sidebar's own frame, mirrored: the same inset from the window, the same height and corners
	const FRAME_CLASS = 'top-2 w-(--chat-side-panel-width)';
	const CORNER_CLASS = 'rounded-(--surface-sidebar-radius)';

	// the background tasks are the server's to run, and the environment is where its tools run:
	// without them these panels have nothing to show
	const panels = $derived(
		chatSidePanelStore.panels.filter((panel) => {
			if (panel === ChatSidePanel.BACKGROUND_TASKS) return backgroundTasksStore.available;

			if (panel === ChatSidePanel.ENVIRONMENT) return agenticMode.fromServer;

			// the Enable MCP setting, on by default, as for the + menu's row
			if (panel === ChatSidePanel.MCP_SERVERS) {
				return agenticMode.enabled && settingsStore.config[SETTINGS_KEYS.ENABLE_MCP] !== false;
			}

			return true;
		})
	);

	// the width the user dragged the column to, over the default the stylesheet gives it
	const draggedWidth = $derived(
		chatSidePanelStore.width === null ? undefined : `${chatSidePanelStore.width}px`
	);

	let asideEl = $state<HTMLElement | null>(null);

	// the card being carried to a new place, and how far it is from where the column lays it out
	let carriedCard = $state<{ offset: number; panel: ChatSidePanel } | null>(null);

	const cardOf = (panel: ChatSidePanel) =>
		asideEl?.querySelector<HTMLElement>(`[data-side-panel-card="${panel}"]`) ?? null;

	/** Trades the card's place with a neighbour's; a card with none on that side stays. */
	function tradePlaces(panel: ChatSidePanel, step: -1 | 1): ChatSidePanel | null {
		const neighbour = panels[panels.indexOf(panel) + step] ?? null;

		if (neighbour) chatSidePanelStore.swap(panel, neighbour);

		return neighbour;
	}

	/**
	 * The card follows the pointer; past the middle of the card above or below, the two trade
	 * places. Places are read from the layout rather than from the screen, where a card still
	 * gliding to its new place would be traded back at once.
	 */
	function handleReorderPointerDown(event: PointerEvent, panel: ChatSidePanel): void {
		if (event.button !== MouseButton.PRIMARY) return;

		event.preventDefault();

		const handle = event.currentTarget as HTMLElement;

		// where the pointer would be with the card at rest: it moves on with every trade
		let restY = event.clientY;

		function onPointerMove(moveEvent: PointerEvent): void {
			const card = cardOf(panel);

			if (!card) return;

			let offset = moveEvent.clientY - restY;

			const index = panels.indexOf(panel);
			const above = index > 0 ? cardOf(panels[index - 1]) : null;
			const below = index < panels.length - 1 ? cardOf(panels[index + 1]) : null;
			const top = card.offsetTop + offset;

			if (below && top + card.offsetHeight > below.offsetTop + below.offsetHeight / 2) {
				// the card's own place moves down by the neighbour and the gap between them
				const shift = below.offsetTop + below.offsetHeight - (card.offsetTop + card.offsetHeight);

				tradePlaces(panel, 1);
				restY += shift;
				offset -= shift;
			} else if (above && top < above.offsetTop + above.offsetHeight / 2) {
				const shift = card.offsetTop - above.offsetTop;

				tradePlaces(panel, -1);
				restY -= shift;
				offset += shift;
			}

			carriedCard = { offset, panel };
		}

		function onPointerUp(): void {
			handle.removeEventListener('pointermove', onPointerMove);
			handle.removeEventListener('pointerup', onPointerUp);
			handle.removeEventListener('pointercancel', onPointerUp);

			carriedCard = null;
		}

		handle.setPointerCapture(event.pointerId);
		carriedCard = { offset: 0, panel };

		handle.addEventListener('pointermove', onPointerMove);
		handle.addEventListener('pointerup', onPointerUp);
		handle.addEventListener('pointercancel', onPointerUp);
	}

	/** A keyboard has no pointer to carry a card with: the arrows move it a place at a time. */
	function handleReorderKeydown(event: KeyboardEvent, panel: ChatSidePanel): void {
		if (event.key !== KeyboardKey.ARROW_UP && event.key !== KeyboardKey.ARROW_DOWN) return;

		event.preventDefault();
		tradePlaces(panel, event.key === KeyboardKey.ARROW_UP ? -1 : 1);
	}

	/** The left edge follows the pointer; the width is kept once, when the edge is let go. */
	function handleResizePointerDown(event: PointerEvent): void {
		if (!asideEl) return;

		event.preventDefault();

		const handle = event.currentTarget as HTMLElement;
		const right = asideEl.getBoundingClientRect().right;
		const onPointerMove = (moveEvent: PointerEvent) =>
			chatSidePanelStore.resizeTo(right - moveEvent.clientX);

		function onPointerUp(): void {
			handle.removeEventListener('pointermove', onPointerMove);
			handle.removeEventListener('pointerup', onPointerUp);
			handle.removeEventListener('pointercancel', onPointerUp);

			chatSidePanelStore.isResizing = false;
			chatSidePanelStore.setWidth(chatSidePanelStore.width);
		}

		handle.setPointerCapture(event.pointerId);
		chatSidePanelStore.isResizing = true;

		handle.addEventListener('pointermove', onPointerMove);
		handle.addEventListener('pointerup', onPointerUp);
		handle.addEventListener('pointercancel', onPointerUp);
	}
</script>

{#snippet undock(panel: ChatSidePanel)}
	<!-- only where there is another card to trade places with -->
	{#if panels.length > 1}
		<button
			aria-label="Reorder"
			class="-my-1 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground select-none hover:bg-(--action-ghost-hover) hover:text-foreground active:cursor-grabbing"
			onkeydown={(event) => handleReorderKeydown(event, panel)}
			onpointerdown={(event) => handleReorderPointerDown(event, panel)}
			title="Drag to reorder"
			type="button"
		>
			<Grip class="size-icon-sm" />
		</button>
	{/if}

	<button
		aria-label="Close"
		class="-my-1 -mr-1 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-(--action-ghost-hover) hover:text-foreground"
		onclick={() => chatSidePanelStore.undock(panel)}
		title="Back to its popover"
		type="button"
	>
		<X class="size-icon-sm" />
	</button>
{/snippet}

{#if panels.length > 0}
	<aside
		bind:this={asideEl}
		style:--chat-side-panel-width={draggedWidth}
		transition:slide={{ axis: 'x', duration: CHAT_SIDE_PANEL_SLIDE_MS }}
		aria-label="Side panel"
		class={[FRAME_CLASS, 'sticky z-20 mt-2 mr-2 h-[calc(100dvh-1.125rem)] shrink-0 self-start']}
	>
		<!-- the column's left edge, dragged to resize it as the sidebar's right edge is; a faint bar
		     shows where it is under the pointer and while it moves -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="group/resize absolute inset-y-3 -left-2 z-10 flex w-2 cursor-ew-resize touch-none justify-center select-none"
			data-slot="side-panel-resize-handle"
			ondblclick={() => chatSidePanelStore.setWidth(null)}
			onpointerdown={handleResizePointerDown}
			title="Drag to resize, double-click to reset"
		>
			<span
				class={[
					'h-full w-0.5 rounded-full transition-opacity duration-150',
					chatSidePanelStore.isResizing
						? 'bg-foreground/15 opacity-100'
						: 'bg-foreground/6 opacity-0 group-hover/resize:opacity-100'
				]}
			></span>
		</div>

		<!-- as wide as the column at rest, so nothing reflows while it slides in or out. The scroller
		     reaches past the column by the room the surfaces' shadows need, or it would cut them off;
		     the gap between two surfaces is the column's own inset from the window -->
		<div
			class="-m-2 flex h-[calc(100%+1rem)] w-[calc(var(--chat-side-panel-width)+1rem)] flex-col gap-2 overflow-y-auto p-2 text-body-sm"
		>
			{#each panels as panel (panel)}
				{@const isCarried = carriedCard?.panel === panel}

				<!-- the carried card rides over the others, which glide to their new places; let go,
				     it glides into its own -->
				<section
					animate:flip={{ duration: isCarried ? 0 : CHAT_SIDE_PANEL_SLIDE_MS }}
					style:translate="0 {isCarried ? carriedCard?.offset : 0}px"
					class={[
						CORNER_CLASS,
						'sidebar-surface shrink-0 p-4',
						isCarried ? 'relative z-10' : 'transition-[translate] duration-200'
					]}
					data-side-panel-card={panel}
				>
					{#if panel === ChatSidePanel.BACKGROUND_TASKS}
						<div class="flex items-center gap-2">
							<span class="font-medium">{BACKGROUND_TASKS_DIALOG_TITLE}</span>

							{#if backgroundTasksStore.tasks.length > 1}
								<Button
									onclick={() => void backgroundTasksStore.stopAll()}
									size="xs"
									variant="secondary"
								>
									{BACKGROUND_TASKS_STOP_ALL_LABEL}
								</Button>
							{/if}

							<span class="ml-auto flex shrink-0">{@render undock(panel)}</span>
						</div>

						<ChatFormBackgroundTasksList class="mt-3" compact />
					{:else if panel === ChatSidePanel.MCP_SERVERS}
						<ChatScreenMcpServers>
							{#snippet action()}
								{@render undock(panel)}
							{/snippet}
						</ChatScreenMcpServers>
					{:else if panel === ChatSidePanel.ENVIRONMENT}
						<ChatScreenEnvironment>
							{#snippet action()}
								{@render undock(panel)}
							{/snippet}
						</ChatScreenEnvironment>
					{:else if panel === ChatSidePanel.CONTEXT}
						<ContextGaugePanel showAutoCompact>
							{#snippet action()}
								{@render undock(panel)}
							{/snippet}
						</ContextGaugePanel>
					{/if}
				</section>
			{/each}
		</div>
	</aside>
{/if}

{#if chatSidePanelStore.drag}
	<!-- under the dragged popover, and never in the pointer's way -->
	<div
		bind:this={chatSidePanelStore.zone}
		style:--chat-side-panel-width={draggedWidth}
		transition:fade={{ duration: CHAT_SIDE_PANEL_SLIDE_MS }}
		aria-hidden="true"
		class={[
			FRAME_CLASS,
			CORNER_CLASS,
			'pointer-events-none fixed right-2 bottom-2 z-40 flex flex-col items-center justify-center gap-2 border-2 border-dashed text-body-sm transition-colors',
			chatSidePanelStore.drag.isOverZone
				? 'border-primary/60 bg-primary/10 text-foreground'
				: 'border-border bg-muted/60 text-muted-foreground'
		]}
	>
		<PanelRight class="size-icon-lg" />

		{chatSidePanelStore.drag.isOverZone ? 'Release to dock' : 'Drop here to dock'}
	</div>
{/if}
