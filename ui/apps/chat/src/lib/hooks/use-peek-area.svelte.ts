/**
 * usePeekArea - a hidden sidebar's reveal area along a screen edge.
 *
 * With a sidebar hidden, the space it would cover when open is where the pointer reveals it: resting
 * there a moment peeks it over the page. With little free space beside the chat (under two sidebar
 * widths) the area narrows with it, and with less than the sidebar's own width it reveals nothing. The area is watched rather than
 * covered, so what is under it (messages, the chat form) keeps every click. Right after the
 * sidebar is hidden under the pointer, the area stays quiet until the pointer has left it once,
 * so it does not pop straight back.
 */
import {
	CHAT_SIDE_PANEL_PEEK_DELAY_MS,
	SIDEBAR_PEEK_FULL_AREA_WIDTHS
} from '#lib/constants/index.ts';
import { remToPx } from '#lib/utils/css.ts';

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

	function insetPx(): number {
		const value = getComputedStyle(document.documentElement).getPropertyValue(SIDEBAR_INSET_VAR);

		return value ? remToPx(value) : 0;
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

	/**
	 * The peek area from the sidebar's screen edge: its full width while the free space beside the
	 * chat is twice that or more, and a matching share of the free space when it is less.
	 */
	function isInside(x: number): boolean {
		const area = Math.min(reach(), freeSpace() / SIDEBAR_PEEK_FULL_AREA_WIDTHS);

		return options.side === 'left' ? x <= area : x >= window.innerWidth - area;
	}

	/**
	 * The area reveals only where it is free space: the chat's column (its messages and form share
	 * one width) stays clear of it. A window too narrow for that leaves the column alone.
	 */
	function isClearOfChat(): boolean {
		return freeSpace() >= reach();
	}

	function handlePointerMove(event: PointerEvent): void {
		// a drag (a card, a resize, a selection) is not a hover
		if (event.buttons !== 0 || event.pointerType === 'touch') return;

		if (!isInside(event.clientX) || !isClearOfChat()) {
			suppressed = false;
			clearTimeout(timer);
			timer = undefined;

			return;
		}

		if (suppressed || !options.enabled() || timer !== undefined) return;

		timer = setTimeout(() => {
			timer = undefined;

			if (options.enabled() && !suppressed && isClearOfChat()) options.onPeek();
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
