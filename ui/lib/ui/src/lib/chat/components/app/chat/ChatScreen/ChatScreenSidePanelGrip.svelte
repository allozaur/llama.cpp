<!--
	The grip a panel is carried by, out of its popover and to the window's right edge, where it docks
	in the chat screen's side panel. The popover follows the pointer by the offset the grip reports;
	let go short of the edge, the offset returns to nothing and the popover with it. A keyboard has
	no pointer to drag with, so Enter or Space docks the panel outright.
-->
<script lang="ts">
	import { Grip } from '@lucide/svelte';
	import {
		CHAT_SIDE_PANEL_CARRIED_SELECTOR,
		CHAT_SIDE_PANEL_DRAG_THRESHOLD_PX
	} from '#lib/chat/constants/index.ts';
	import { ChatSidePanel, KeyboardKey, MouseButton } from '#lib/chat/enums/index.ts';
	import { chatSidePanelStore } from '#lib/chat/stores/index.ts';

	interface Point {
		x: number;
		y: number;
	}

	interface Props {
		class?: string;
		/** How far the pointer has carried the panel from where it was picked up. */
		offset?: Point;
		/** The panel has landed in the side panel: its popover has nothing left to show. */
		onDock?: () => void;
		panel: ChatSidePanel;
	}

	const REST: Point = { x: 0, y: 0 };

	let { class: className = '', offset = $bindable(REST), onDock, panel }: Props = $props();

	// where the press began; a press that never travels the threshold stays a press
	let origin: Point | null = null;
	// what is carried, and where it sat when the press began: it is placed by its anchor, which
	// moves when the side panel opens under the drag, so the carried offset makes up for that
	let carriedEl: HTMLElement | null = null;
	let restingAt: Point = REST;

	/** Where the carried panel would sit now with no offset: its anchor's place. */
	function anchorDrift(): Point {
		if (!carriedEl) return REST;

		const rect = carriedEl.getBoundingClientRect();

		return { x: rect.left - offset.x - restingAt.x, y: rect.top - offset.y - restingAt.y };
	}

	function handlePointerDown(event: PointerEvent): void {
		if (event.button !== MouseButton.PRIMARY) return;

		origin = { x: event.clientX, y: event.clientY };
		carriedEl = (event.currentTarget as HTMLElement).closest<HTMLElement>(
			CHAT_SIDE_PANEL_CARRIED_SELECTOR
		);

		const rect = carriedEl?.getBoundingClientRect();

		restingAt = rect ? { x: rect.left - offset.x, y: rect.top - offset.y } : REST;
		(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
		// no text selection and no focus ring trailing the drag
		event.preventDefault();
	}

	function handlePointerMove(event: PointerEvent): void {
		if (!origin) return;

		const travelled = { x: event.clientX - origin.x, y: event.clientY - origin.y };

		if (!chatSidePanelStore.drag) {
			if (Math.hypot(travelled.x, travelled.y) < CHAT_SIDE_PANEL_DRAG_THRESHOLD_PX) return;

			chatSidePanelStore.startDrag(panel);
		}

		travel = travelled;
		pin();
		chatSidePanelStore.moveDrag(event.clientX);
	}

	// how far the pointer is from where the press began, and the frame that keeps the panel on it
	let travel: Point = REST;
	let pinFrame = 0;

	/**
	 * Keeps the carried panel under the pointer even while its anchor moves (the side panel
	 * sliding open narrows the chat), on every frame while it is carried, not only on a move.
	 */
	function pin(): void {
		const drift = anchorDrift();

		offset = { x: travel.x - drift.x, y: travel.y - drift.y };

		cancelAnimationFrame(pinFrame);

		if (chatSidePanelStore.drag) pinFrame = requestAnimationFrame(pin);
	}

	function handlePointerUp(event: PointerEvent): void {
		if (!origin) return;

		origin = null;
		cancelAnimationFrame(pinFrame);
		travel = REST;

		// what the grip carried: its card glides in from where it was let go, and the popover itself
		// steps out of sight at once rather than fading out over the glide
		const carried = (event.currentTarget as HTMLElement).closest<HTMLElement>(
			CHAT_SIDE_PANEL_CARRIED_SELECTOR
		);

		if (chatSidePanelStore.endDrag(carried?.getBoundingClientRect())) {
			if (carried) carried.style.visibility = 'hidden';

			onDock?.();
		} else {
			offset = REST;
		}
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (event.key !== KeyboardKey.ENTER && event.key !== KeyboardKey.SPACE) return;

		event.preventDefault();
		chatSidePanelStore.dock(panel);
		onDock?.();
	}
</script>

<button
	aria-label="Dock to the side"
	class={[
		'flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground select-none hover:bg-(--action-ghost-hover) hover:text-foreground active:cursor-grabbing',
		className
	]}
	onkeydown={handleKeydown}
	onlostpointercapture={handlePointerUp}
	onpointercancel={handlePointerUp}
	onpointerdown={handlePointerDown}
	onpointermove={handlePointerMove}
	onpointerup={handlePointerUp}
	title="Drag to the right edge to dock"
	type="button"
>
	<Grip class="size-icon-sm" />
</button>
