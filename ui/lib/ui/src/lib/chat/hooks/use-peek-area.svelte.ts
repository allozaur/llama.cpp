/**
 * usePeekArea - a hidden sidebar's reveal area along a screen edge.
 *
 * With a sidebar hidden, the space it would cover when open is where the pointer reveals it: resting
 * there a moment peeks it over the page. With little free space beside the chat (under two sidebar
 * widths) the area narrows with it, and with less than the sidebar's own width it reveals nothing. The area is watched rather than
 * covered, so what is under it (messages, the chat form) keeps every click. Right after the
 * sidebar is hidden under the pointer, the area stays quiet until the pointer has left it once,
 * so it does not pop straight back. What lies over the area and wants the pointer for itself (the
 * tab bar) is marked with SIDEBAR_PEEK_BLOCK_ATTRIBUTE: over it nothing peeks, nor level with it
 * or just under it, so a pointer that slips off it does not show the sidebar by accident.
 */
import {
	CHAT_SIDE_PANEL_PEEK_DELAY_MS,
	SIDEBAR_PEEK_BLOCK_ATTRIBUTE,
	SIDEBAR_PEEK_BLOCK_MARGIN_PX,
	SIDEBAR_PEEK_FULL_AREA_WIDTHS
} from '#lib/chat/constants/index.ts';
import { remToPx } from '#lib/chat/utils/index.ts';

/** The chat's column: its messages and its form share one width, the form's always on screen. */
const CHAT_COLUMN_SELECTOR = '.conversation-chat-form';
/** The inset the sidebars stand from the window's edges, which their area takes in too. */
const SIDEBAR_INSET_VAR = '--sidebar-inset';

export interface PeekAreaOptions {
	/** The screen edge the sidebar sits at. */
	side: 'left' | 'right';
	/** The open sidebar's width in px, without the inset. */
	width: () => number;
	/** Whether the area reveals now: the sidebar is hidden and there is room for it. */
	enabled: () => boolean;
	/** Peeks the sidebar. */
	onPeek: () => void;
}

export function usePeekArea(options: PeekAreaOptions) {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let suppressed = false;
	let inset: number | undefined;

	/** The sidebars' inset, a constant of the page: read once. */
	function insetPx(): number {
		if (inset === undefined) {
			const value = getComputedStyle(document.documentElement).getPropertyValue(SIDEBAR_INSET_VAR);

			inset = value ? remToPx(value) : 0;
		}

		return inset;
	}

	/** How far from its edge the open sidebar reaches, its insets taken in. */
	function reach(): number {
		return options.width() + 2 * insetPx();
	}

	/** The free space between the sidebar's screen edge and the chat's column; all of it with none. */
	function freeSpace(): number {
		const column = document.querySelector(CHAT_COLUMN_SELECTOR)?.getBoundingClientRect();

		if (!column) return Infinity;

		return options.side === 'left' ? column.left : window.innerWidth - column.right;
	}

	/** How far the pointer is from the sidebar's screen edge. */
	function distance(x: number): number {
		return options.side === 'left' ? x : window.innerWidth - x;
	}

	/**
	 * Whether the pointer rests where the sidebar peeks from. The area is the sidebar's full width
	 * while the free space beside the chat is twice that or more, and a matching share of the free
	 * space when it is less; with less free space than the sidebar's width, so that the chat's
	 * column would be under it, there is none. The page is measured only for a pointer near the edge.
	 */
	function isInArea(x: number): boolean {
		const width = reach();

		if (distance(x) > width) return false;

		const free = freeSpace();

		return free >= width && distance(x) <= Math.min(width, free / SIDEBAR_PEEK_FULL_AREA_WIDTHS);
	}

	/**
	 * Whether the pointer is over what keeps it for itself (the tab bar), or in the part of the
	 * area beside and just under it: there it has only slipped off, and is not resting at the edge.
	 */
	function isTaken(event: PointerEvent): boolean {
		const selector = `[${SIDEBAR_PEEK_BLOCK_ATTRIBUTE}]`;

		if (event.target instanceof Element && event.target.closest(selector)) return true;

		return Array.from(document.querySelectorAll(selector), (block) =>
			block.getBoundingClientRect()
		).some(
			(box) =>
				box.height > 0 &&
				event.clientY >= box.top - SIDEBAR_PEEK_BLOCK_MARGIN_PX &&
				event.clientY <= box.bottom + SIDEBAR_PEEK_BLOCK_MARGIN_PX
		);
	}

	function handlePointerMove(event: PointerEvent): void {
		// a drag (a card, a resize, a selection) is not a hover
		if (event.buttons !== 0 || event.pointerType === 'touch') return;

		// nothing to watch for: no peek to start, none pending, none held back
		if (!suppressed && timer === undefined && !options.enabled()) return;

		if (!isInArea(event.clientX) || isTaken(event)) {
			suppressed = false;
			clearTimeout(timer);
			timer = undefined;

			return;
		}

		if (suppressed || !options.enabled() || timer !== undefined) return;

		timer = setTimeout(() => {
			timer = undefined;

			if (options.enabled() && !suppressed && freeSpace() >= reach()) options.onPeek();
		}, CHAT_SIDE_PANEL_PEEK_DELAY_MS);
	}

	$effect(() => {
		window.addEventListener('pointermove', handlePointerMove);

		return () => {
			window.removeEventListener('pointermove', handlePointerMove);
			clearTimeout(timer);
		};
	});

	return {
		/** The sidebar was just hidden under the pointer: wait for the pointer to leave first. */
		suppress(): void {
			suppressed = true;
			clearTimeout(timer);
			timer = undefined;
		}
	};
}
