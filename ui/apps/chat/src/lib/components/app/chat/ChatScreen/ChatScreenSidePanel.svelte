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
	import ContextGaugeUsage from '../ChatForm/ChatFormContextGauge/ContextGaugeUsage.svelte';
	import ChatScreenEnvironment from './ChatScreenEnvironment.svelte';
	import ChatScreenMcpServers from './ChatScreenMcpServers.svelte';
	import { Button } from '@ggml-org/llama-ui/ui/button';
	import { Checkbox } from '@ggml-org/llama-ui/ui/checkbox';
	import * as Collapsible from '@ggml-org/llama-ui/ui/collapsible';
	import * as ContextMenu from '@ggml-org/llama-ui/ui/context-menu';
	import { ChevronDown, Grip, PanelRight } from '@lucide/svelte';
	import {
		BACKGROUND_TASKS_STOP_ALL_LABEL,
		CHAT_SIDE_PANEL_DEFAULT_ORDER,
		CHAT_SIDE_PANEL_FLASH_MS,
		CHAT_SIDE_PANEL_FLASH_TINT,
		CHAT_SIDE_PANEL_MENU_TEXT,
		CHAT_SIDE_PANEL_SLIDE_MS,
		CHAT_SIDE_PANEL_TITLES,
		SETTINGS_KEYS
	} from '#lib/constants/index.ts';
	import { ChatSidePanel, KeyboardKey, MouseButton } from '#lib/enums/index.ts';
	import { agenticMode } from '#lib/stores/agentic-mode.svelte.ts';
	import { backgroundTasksStore, chatSidePanelStore, settingsStore } from '#lib/stores/index.ts';
	import { flip } from 'svelte/animate';
	import { fade, slide } from 'svelte/transition';

	// the sidebar's own frame, mirrored: the same inset from the window, the same height and corners
	const FRAME_CLASS = 'top-(--sidebar-inset) w-(--chat-side-panel-width)';
	const CORNER_CLASS = 'rounded-(--surface-sidebar-radius)';
	// a card's own controls stay out of sight until the pointer is on it, or the keyboard on them
	const REVEAL_ON_CARD_HOVER_CLASS =
		'opacity-0 group-hover/card:opacity-100 group-focus-within/card:opacity-100';

	// the background tasks are the server's to run, and the environment is where its tools run:
	// without them these panels have nothing to show
	function isAvailable(panel: ChatSidePanel): boolean {
		if (panel === ChatSidePanel.BACKGROUND_TASKS) return backgroundTasksStore.available;

		if (panel === ChatSidePanel.ENVIRONMENT) return agenticMode.fromServer;

		// the Enable MCP setting, on by default, as for the + menu's row
		if (panel === ChatSidePanel.MCP_SERVERS) {
			return agenticMode.enabled && settingsStore.config[SETTINGS_KEYS.ENABLE_MCP] !== false;
		}

		return true;
	}

	const panels = $derived(chatSidePanelStore.panels.filter(isAvailable));
	// what a right click on the column offers to show or put away: every card there is one for
	const menuPanels = $derived(CHAT_SIDE_PANEL_DEFAULT_ORDER.filter(isAvailable));

	// the side panel is the one place background tasks are shown: a task starting puts its card
	// there; one put away stays away until another task starts
	let taskCount = 0;

	$effect(() => {
		const count = backgroundTasksStore.available ? backgroundTasksStore.tasks.length : 0;

		if (count > taskCount) chatSidePanelStore.dock(ChatSidePanel.BACKGROUND_TASKS);

		taskCount = count;
	});

	function toggleDocked(panel: ChatSidePanel): void {
		if (chatSidePanelStore.isDocked(panel)) chatSidePanelStore.undock(panel);
		else chatSidePanelStore.dock(panel);
	}

	// the width the user dragged the column to, over the default the stylesheet gives it
	const draggedWidth = $derived(
		chatSidePanelStore.width === null ? undefined : `${chatSidePanelStore.width}px`
	);

	let asideEl = $state<HTMLElement | null>(null);

	// the card being carried to a new place, and how far it is from where the column lays it out
	let carriedCard = $state<{ offset: number; panel: ChatSidePanel } | null>(null);

	const cardOf = (panel: ChatSidePanel) =>
		asideEl?.querySelector<HTMLElement>(`[data-side-panel-card="${panel}"]`) ?? null;

	// a card pointed at from under the form: in view, its ground lit and fading back. The tint is
	// laid inside the card's own shadows, which keeps what the surface already casts
	$effect(() => {
		const request = chatSidePanelStore.flashed;
		const card = request ? cardOf(request.panel) : null;

		if (!card) return;

		const shadow = getComputedStyle(card).boxShadow;
		const lit = (tint: string) => `inset 0 0 0 100vmax ${tint}, ${shadow}`;

		card.scrollIntoView({ block: 'nearest' });
		card.animate(
			[{ boxShadow: lit(CHAT_SIDE_PANEL_FLASH_TINT) }, { boxShadow: lit('transparent') }],
			{ duration: CHAT_SIDE_PANEL_FLASH_MS, easing: 'ease-out' }
		);
	});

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

<!-- a card's corner: the grip it is reordered by. It is put away from the column's right-click menu -->
{#snippet reorder(panel: ChatSidePanel)}
	<!-- only where there is another card to trade places with -->
	{#if panels.length > 1}
		<button
			aria-label="Reorder"
			class="{REVEAL_ON_CARD_HOVER_CLASS} -my-1 -mr-1 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground select-none hover:bg-(--action-ghost-hover) hover:text-foreground active:cursor-grabbing"
			onkeydown={(event) => handleReorderKeydown(event, panel)}
			onpointerdown={(event) => handleReorderPointerDown(event, panel)}
			title="Drag to reorder"
			type="button"
		>
			<Grip class="size-icon-sm" />
		</button>
	{/if}
{/snippet}

<!-- a right click anywhere on the column lists its cards, each with a tick to show it or put it
     away; the trigger takes no box of its own -->
<ContextMenu.Root>
	<ContextMenu.Trigger class="contents">
		{#if panels.length > 0}
			<aside
				bind:this={asideEl}
				style:--chat-side-panel-width={draggedWidth}
				transition:slide={{ axis: 'x', duration: CHAT_SIDE_PANEL_SLIDE_MS }}
				aria-label="Side panel"
				class={[
					FRAME_CLASS,
					'sticky z-20 mt-(--sidebar-inset) mr-(--sidebar-inset) h-[calc(100dvh-2*var(--sidebar-inset))] shrink-0 self-start'
				]}
			>
				<!-- the handle the column is resized by, the sidebar's own in width and tint: a straight
		     strip to the left of the cards, in the gap between them and the chat, from the window's
		     top edge to its bottom; faint under the pointer and solid while it moves -->
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class="group/resize absolute -inset-y-(--sidebar-inset) -left-2 z-20 w-2 cursor-ew-resize touch-none select-none"
					data-slot="side-panel-resize-handle"
					ondblclick={() => chatSidePanelStore.setWidth(null)}
					onpointerdown={handleResizePointerDown}
					title="Drag to resize, double-click to reset"
				>
					<div
						class={[
							'h-full w-1.5 transition-opacity duration-150',
							chatSidePanelStore.isResizing
								? 'bg-foreground/15 opacity-100'
								: 'bg-foreground/6 opacity-0 group-hover/resize:opacity-100'
						]}
					></div>
				</div>

				<!-- as wide as the column at rest, so nothing reflows while it slides in or out. The scroller
		     reaches past the column to the window's edges, or it would cut the surfaces' shadows off;
		     the gap between two surfaces is the column's own inset from the window -->
				<div
					class="-m-(--sidebar-inset) flex h-[calc(100%+2*var(--sidebar-inset))] w-[calc(var(--chat-side-panel-width)+2*var(--sidebar-inset))] flex-col gap-(--sidebar-inset) overflow-y-auto p-(--sidebar-inset) text-body-sm"
				>
					{#each panels as panel (panel)}
						{@const isCarried = carriedCard?.panel === panel}
						{@const open = !chatSidePanelStore.isCollapsed(panel)}

						<!-- the carried card rides over the others, which glide to their new places; let go,
				     it glides into its own -->
						<section
							animate:flip={{ duration: isCarried ? 0 : CHAT_SIDE_PANEL_SLIDE_MS }}
							style:translate="0 {isCarried ? carriedCard?.offset : 0}px"
							class={[
								CORNER_CLASS,
								'group/card sidebar-surface shrink-0 p-4',
								isCarried ? 'relative z-10' : 'transition-[translate] duration-200'
							]}
							data-side-panel-card={panel}
						>
							<!-- the title folds the card down to itself and lets it out again; the chevron
							     beside it and the grip in the corner show while the pointer is on the card -->
							<Collapsible.Root
								onOpenChange={(next) => chatSidePanelStore.setCollapsed(panel, !next)}
								{open}
							>
								<div class="flex items-center gap-2">
									<Collapsible.Trigger
										class="group/title -my-1 -ml-1 flex min-w-0 cursor-pointer items-center gap-1 rounded-md px-1 py-1 font-medium"
									>
										<span class="shrink-0">{CHAT_SIDE_PANEL_TITLES[panel]}</span>

										<!-- the context's reading stays beside its title, folded or not, before
										     the chevron -->
										{#if panel === ChatSidePanel.CONTEXT}
											<span class="ml-1 min-w-0 truncate font-normal"><ContextGaugeUsage /></span>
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
											onclick={() => void backgroundTasksStore.stopAll()}
											size="xs"
											variant="secondary"
										>
											{BACKGROUND_TASKS_STOP_ALL_LABEL}
										</Button>
									{/if}

									<span class="ml-auto flex shrink-0">{@render reorder(panel)}</span>
								</div>

								<!-- the folding region clips what leaves it: it reaches into the card's padding as
								     far as the rows do, or their rounded hover would be cut square at the sides -->
								<Collapsible.Content class="-mx-2 px-2">
									<!-- the room under the title folds away with the body -->
									<div class="pt-3">
										{#if panel === ChatSidePanel.BACKGROUND_TASKS}
											<ChatFormBackgroundTasksList compact />
										{:else if panel === ChatSidePanel.MCP_SERVERS}
											<ChatScreenMcpServers />
										{:else if panel === ChatSidePanel.ENVIRONMENT}
											<ChatScreenEnvironment />
										{:else if panel === ChatSidePanel.CONTEXT}
											<ContextGaugePanel headless showAutoCompact />
										{/if}
									</div>
								</Collapsible.Content>
							</Collapsible.Root>
						</section>
					{/each}
				</div>
			</aside>
		{/if}
	</ContextMenu.Trigger>

	<ContextMenu.Content class="w-52">
		<ContextMenu.Label class="text-caption font-normal text-muted-foreground">
			{CHAT_SIDE_PANEL_MENU_TEXT.SHOW}
		</ContextMenu.Label>

		{#each menuPanels as panel (panel)}
			<ContextMenu.Item
				class="flex cursor-pointer items-center gap-2"
				onSelect={(event) => {
					// the menu stays open, as a box is ticked in place
					event.preventDefault();
					toggleDocked(panel);
				}}
			>
				<Checkbox
					checked={chatSidePanelStore.isDocked(panel)}
					class="pointer-events-none"
					tabindex={-1}
				/>

				<span>{CHAT_SIDE_PANEL_TITLES[panel]}</span>
			</ContextMenu.Item>
		{/each}

		<ContextMenu.Separator />

		<ContextMenu.Item class="cursor-pointer" onSelect={() => chatSidePanelStore.reset()}>
			{CHAT_SIDE_PANEL_MENU_TEXT.RESET}
		</ContextMenu.Item>
	</ContextMenu.Content>
</ContextMenu.Root>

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
			'pointer-events-none fixed right-(--sidebar-inset) bottom-(--sidebar-inset) z-40 flex flex-col items-center justify-center gap-2 border-2 border-dashed text-body-sm transition-colors',
			chatSidePanelStore.drag.isOverZone
				? 'border-primary/60 bg-primary/10 text-foreground'
				: 'border-border bg-muted/60 text-muted-foreground'
		]}
	>
		<PanelRight class="size-icon-lg" />

		{chatSidePanelStore.drag.isOverZone ? 'Release to dock' : 'Drop here to dock'}
	</div>
{/if}
