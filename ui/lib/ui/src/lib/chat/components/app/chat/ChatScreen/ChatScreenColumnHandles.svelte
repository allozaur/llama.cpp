<script lang="ts">
	import { chatColumnStore } from '#lib/chat/stores/index.ts';

	const SIDES = ['left', 'right'] as const;

	let overlayEl = $state<HTMLElement | null>(null);
	let columnEl = $state<HTMLElement | null>(null);

	/** The room the chat screen has for the column: its width inside its padding. */
	function roomFor(overlay: HTMLElement): number {
		const style = getComputedStyle(overlay);

		return overlay.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
	}

	/** The column grows from its middle: each edge moves as far as the pointer does. */
	function handlePointerDown(event: PointerEvent): void {
		if (!overlayEl || !columnEl) return;

		event.preventDefault();

		const handle = event.currentTarget as HTMLElement;
		const rect = columnEl.getBoundingClientRect();
		const middle = rect.left + rect.width / 2;
		const startOffset = Math.abs(event.clientX - middle);
		const max = roomFor(overlayEl);
		const onPointerMove = (moveEvent: PointerEvent) =>
			chatColumnStore.resizeTo(
				rect.width + 2 * (Math.abs(moveEvent.clientX - middle) - startOffset),
				max
			);

		function onPointerUp(): void {
			handle.removeEventListener('pointermove', onPointerMove);
			handle.removeEventListener('pointerup', onPointerUp);
			handle.removeEventListener('pointercancel', onPointerUp);

			chatColumnStore.isResizing = false;
			chatColumnStore.setWidth(chatColumnStore.width);
		}

		handle.setPointerCapture(event.pointerId);
		chatColumnStore.isResizing = true;

		handle.addEventListener('pointermove', onPointerMove);
		handle.addEventListener('pointerup', onPointerUp);
		handle.addEventListener('pointercancel', onPointerUp);
	}
</script>

<!-- the column's edges, a strip just outside each from the window's top to its bottom, as the side
     panel's edge is: faint under the pointer and solid while it moves. The overlay spans the chat
     screen with its padding, so the column it frames is the messages' and the form's -->
<div bind:this={overlayEl} class="pointer-events-none absolute inset-0 px-4 max-md:hidden">
	<div
		bind:this={columnEl}
		class="sticky top-(--titlebar-area-height) mx-auto h-[calc(100dvh-var(--titlebar-area-height))] w-full max-w-(--chat-column-width)"
	>
		{#each SIDES as side (side)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class={[
					'group/resize pointer-events-auto absolute inset-y-0 z-10 flex w-3 cursor-ew-resize touch-none justify-center select-none',
					side === 'left' ? '-left-4' : '-right-4'
				]}
				data-slot="chat-column-resize-handle"
				ondblclick={() => chatColumnStore.setWidth(null)}
				onpointerdown={handlePointerDown}
				title="Drag to resize, double-click to reset"
			>
				<div
					class={[
						'h-full w-1.5 transition-opacity duration-150',
						chatColumnStore.isResizing
							? 'bg-foreground/15 opacity-100'
							: 'bg-foreground/6 opacity-0 group-hover/resize:opacity-100'
					]}
				></div>
			</div>
		{/each}
	</div>
</div>
