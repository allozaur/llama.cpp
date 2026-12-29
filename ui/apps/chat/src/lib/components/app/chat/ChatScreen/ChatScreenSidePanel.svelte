<script lang="ts">
	import { Checkbox } from '@ggml-org/llama-ui/ui/checkbox';
	import * as ContextMenu from '@ggml-org/llama-ui/ui/context-menu';
	import ChatScreenSidePanelCard from '#lib/components/app/chat/ChatScreen/ChatScreenSidePanelCard.svelte';
	import ChatScreenSidePanelEmpty from '#lib/components/app/chat/ChatScreen/ChatScreenSidePanelEmpty.svelte';
	import {
		CHAT_SIDE_PANEL_MENU_TEXT,
		CHAT_SIDE_PANEL_SLIDE_MS,
		CHAT_SIDE_PANEL_TEXT,
		CHAT_SIDE_PANEL_TITLES,
		CHAT_SIDE_PANEL_TOP_INSET
	} from '#lib/constants/index.ts';
	import { ChatSidePanel, KeyboardKey, MouseButton } from '#lib/enums/index.ts';
	import {
		availableChatSidePanels,
		isChatSidePanelAvailable
	} from '#lib/hooks/use-chat-side-panel-cards.svelte.ts';
	import { chatSidePanelStore, deviceStore } from '#lib/stores/index.ts';
	import type { AnimationConfig } from 'svelte/animate';
	import { cubicOut } from 'svelte/easing';
	import { prefersReducedMotion } from 'svelte/motion';
	import type { TransitionConfig } from 'svelte/transition';

	interface Props {
		/** Peeks over the page while the panel is hidden: shown even with no cards, takes no page room. */
		floating?: boolean;
	}

	let { floating = false }: Props = $props();

	// mirrors the sidebar frame; the margin takes back the chat column's room for the title bar strip
	const FRAME_CLASS =
		'top-(--side-panel-top) mt-[calc(var(--side-panel-top)-var(--titlebar-area-height))] h-[calc(100dvh-var(--side-panel-top)-var(--sidebar-inset))] w-(--chat-side-panel-width)';
	const CARD_ATTRIBUTE = 'data-side-panel-card';
	const CORNER_CLASS = 'rounded-(--surface-sidebar-radius)';

	const panels = $derived(chatSidePanelStore.panels.filter(isChatSidePanelAvailable));
	const menuPanels = $derived(availableChatSidePanels());

	function toggleDocked(panel: ChatSidePanel): void {
		if (chatSidePanelStore.isDocked(panel)) chatSidePanelStore.undock(panel);
		else chatSidePanelStore.dock(panel);
	}

	// undefined keeps the stylesheet default
	const draggedWidth = $derived(
		chatSidePanelStore.width === null ? undefined : `${chatSidePanelStore.width}px`
	);

	let asideEl = $state<HTMLElement | null>(null);

	// the dragged card, and its offset from its place in the layout
	let carriedCard = $state<{ offset: number; panel: ChatSidePanel } | null>(null);

	const cardOf = (panel: ChatSidePanel) =>
		asideEl?.querySelector<HTMLElement>(`[${CARD_ATTRIBUTE}="${panel}"]`) ?? null;

	/** The column's room opens or closes beside the chat; the cards stay at the right edge and only fade. */
	function makeRoom(node: HTMLElement, { duration }: { duration: number }): TransitionConfig {
		if (prefersReducedMotion.current) return { duration: 0 };

		const marginRight = parseFloat(getComputedStyle(node).marginRight) || 0;
		// animate the column and its inset as width; the inset stays as padding, so the cards keep their place
		const room = node.offsetWidth + marginRight;

		return {
			css: (t) =>
				`width: ${t * room}px; margin-right: 0; padding-right: ${marginRight}px; box-sizing: border-box; overflow: visible; opacity: ${t * t};`,
			duration,
			easing: cubicOut
		};
	}

	// whether the last list change moved the remaining cards (a swap or a removal); not state, the glide reads it after the update
	let shownPanels: ChatSidePanel[] = [];
	let isRearranged = false;

	$effect.pre(() => {
		const next = panels;
		const before = shownPanels.filter((panel) => next.includes(panel));
		const after = next.filter((panel) => shownPanels.includes(panel));

		isRearranged =
			before.length < shownPanels.length || before.some((panel, index) => panel !== after[index]);
		shownPanels = next;
	});

	/** Glide only on a swap or removal: a card that grows already moves the ones under it, and a glide on top would throw them off. */
	function glide(
		_node: HTMLElement,
		{ from, to }: { from: DOMRect; to: DOMRect },
		{ duration }: { duration: number }
	): AnimationConfig {
		const distance = from.top - to.top;

		if (!isRearranged || distance === 0 || prefersReducedMotion.current) return { duration: 0 };

		return {
			css: (_t, u) => `transform: translateY(${u * distance}px);`,
			duration,
			easing: cubicOut
		};
	}

	/** Folds the card's padding and the gap under it too, so the cards below move smoothly. */
	function fold(node: HTMLElement, { duration }: { duration: number }): TransitionConfig {
		if (prefersReducedMotion.current) return { duration: 0 };

		const style = getComputedStyle(node);
		const height = node.offsetHeight;
		const paddingTop = parseFloat(style.paddingTop) || 0;
		const paddingBottom = parseFloat(style.paddingBottom) || 0;
		const gap = parseFloat(getComputedStyle(node.parentElement ?? node).rowGap) || 0;

		return {
			css: (t) =>
				`height: ${t * height}px; padding-top: ${t * paddingTop}px; padding-bottom: ${t * paddingBottom}px; margin-bottom: ${(t - 1) * gap}px; opacity: ${t * t}; overflow: clip;`,
			duration,
			easing: cubicOut
		};
	}

	/** Swaps the card with its neighbour on that side, if there is one. */
	function tradePlaces(panel: ChatSidePanel, step: -1 | 1): ChatSidePanel | null {
		const neighbour = panels[panels.indexOf(panel) + step] ?? null;

		if (neighbour) chatSidePanelStore.swap(panel, neighbour);

		return neighbour;
	}

	/** Read places from the layout, not the screen, or a card that still glides would swap back at once. */
	function handleReorderPointerDown(event: PointerEvent, panel: ChatSidePanel): void {
		if (event.button !== MouseButton.PRIMARY) return;

		event.preventDefault();

		const handle = event.currentTarget as HTMLElement;

		// the pointer's Y with the card at rest; it changes with every swap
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
				// the card's place moves down by the neighbour's height and the gap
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

	function handleReorderKeydown(event: KeyboardEvent, panel: ChatSidePanel): void {
		if (event.key !== KeyboardKey.ARROW_UP && event.key !== KeyboardKey.ARROW_DOWN) return;

		event.preventDefault();
		tradePlaces(panel, event.key === KeyboardKey.ARROW_UP ? -1 : 1);
	}

	/** Saves the width once, when the pointer is released. */
	function handleResizePointerDown(event: PointerEvent): void {
		if (!asideEl || event.button !== MouseButton.PRIMARY) return;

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

<!-- a right click on the column shows or hides cards; the trigger has no box of its own -->
<ContextMenu.Root>
	<ContextMenu.Trigger class="contents">
		{#if panels.length > 0 || floating}
			<aside
				bind:this={asideEl}
				style:--chat-side-panel-width={draggedWidth}
				style:--side-panel-top={CHAT_SIDE_PANEL_TOP_INSET[deviceStore.titlebarLayout]}
				transition:makeRoom|global={{
					// a floating panel moves with the box it floats in
					duration: floating ? 0 : CHAT_SIDE_PANEL_SLIDE_MS
				}}
				aria-label={CHAT_SIDE_PANEL_TEXT.LABEL}
				class={floating
					? 'relative h-full w-full'
					: [
							FRAME_CLASS,
							// the cards stay at the right edge and only fade; the chat beside them moves
							'sticky z-20 mr-(--sidebar-inset) flex shrink-0 justify-end self-start'
						]}
			>
				<!-- resize handle, like the sidebar's: in the gap between the cards and the chat, full window height -->
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class={[
						'group/resize absolute -inset-y-(--sidebar-inset) -left-2 z-20 w-2 cursor-ew-resize touch-none select-none',
						floating && 'hidden'
					]}
					data-slot="side-panel-resize-handle"
					ondblclick={() => chatSidePanelStore.setWidth(null)}
					onpointerdown={handleResizePointerDown}
					title={CHAT_SIDE_PANEL_TEXT.RESIZE_HINT}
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

				<!-- fixed width, so nothing reflows during the slide; it reaches the window edges, or it would clip the card shadows -->
				<div
					class="-m-(--sidebar-inset) flex h-[calc(100%+2*var(--sidebar-inset))] w-[calc(var(--chat-side-panel-width)+2*var(--sidebar-inset))] shrink-0 flex-col gap-(--sidebar-inset) overflow-y-auto p-(--sidebar-inset) text-body-sm"
				>
					{#each panels as panel (panel)}
						{@const isCarried = carriedCard?.panel === panel}

						<!-- the dragged card moves over the others, which glide to their new places -->
						<section
							animate:glide={{ duration: isCarried ? 0 : CHAT_SIDE_PANEL_SLIDE_MS }}
							style:transition-duration="{CHAT_SIDE_PANEL_SLIDE_MS}ms"
							style:translate="0 {isCarried ? carriedCard?.offset : 0}px"
							transition:fold={{ duration: CHAT_SIDE_PANEL_SLIDE_MS }}
							class={[
								CORNER_CLASS,
								'group/card sidebar-surface shrink-0 p-4',
								isCarried
									? 'relative z-10 transition-none'
									: 'transition-[translate] motion-reduce:transition-none'
							]}
							{...{ [CARD_ATTRIBUTE]: panel }}
						>
							<ChatScreenSidePanelCard
								onReorderKeydown={(event) => handleReorderKeydown(event, panel)}
								onReorderPointerDown={(event) => handleReorderPointerDown(event, panel)}
								{panel}
								reorderable={panels.length > 1}
							/>
						</section>
					{/each}

					{#if floating && panels.length === 0}
						<ChatScreenSidePanelEmpty class="{CORNER_CLASS} sidebar-surface" panels={menuPanels} />
					{/if}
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
					// keep the menu open, so more boxes can be ticked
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

		<!-- a hidden panel comes back on hover over the chat screen's right edge -->
		{#if !floating && chatSidePanelStore.isOpen}
			<ContextMenu.Separator />

			<ContextMenu.Item class="cursor-pointer" onSelect={() => chatSidePanelStore.toggleOpen()}>
				{CHAT_SIDE_PANEL_MENU_TEXT.HIDE}
			</ContextMenu.Item>
		{/if}
	</ContextMenu.Content>
</ContextMenu.Root>
