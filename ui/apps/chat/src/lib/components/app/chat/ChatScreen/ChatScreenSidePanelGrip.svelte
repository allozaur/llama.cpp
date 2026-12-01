<!--
	The grip a panel is carried by, out of its popover and to the window's right edge, where it docks
	in the chat screen's side panel. The popover follows the pointer by the offset the grip reports;
	let go short of the edge, the offset returns to nothing and the popover with it. A keyboard has
	no pointer to drag with, so Enter or Space docks the panel outright.
-->
<script lang="ts">
	import { Grip } from '@lucide/svelte';
	import { CHAT_SIDE_PANEL_DRAG_THRESHOLD_PX } from '#lib/constants/index.ts';
	import { ChatSidePanel, KeyboardKey, MouseButton } from '#lib/enums/index.ts';
	import { chatSidePanelStore } from '#lib/stores/index.ts';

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

	function handlePointerDown(event: PointerEvent): void {
		if (event.button !== MouseButton.PRIMARY) return;

		origin = { x: event.clientX, y: event.clientY };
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

		offset = travelled;
		chatSidePanelStore.moveDrag(event.clientX);
	}

	function handlePointerUp(): void {
		if (!origin) return;

		origin = null;

		if (chatSidePanelStore.endDrag()) onDock?.();
		else offset = REST;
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
