/**
 * usePeekArea - a hidden sidebar peeks when the pointer rests where the open sidebar would be.
 * The area is watched, not covered, so what is under it keeps every click.
 */
import {
	CHAT_SIDE_PANEL_PEEK_DELAY_MS,
	SIDEBAR_PEEK_BLOCK_ATTRIBUTE,
	SIDEBAR_PEEK_BLOCK_MARGIN_PX,
	SIDEBAR_PEEK_EDGE_PX,
	SIDEBAR_PEEK_FULL_AREA_WIDTHS
} from '#lib/constants/index.ts';
import { remToPx } from '#lib/utils/index.ts';

/** The chat's column: its messages and its form share one width, the form's always on screen. */
const CHAT_COLUMN_SELECTOR = '.conversation-chat-form';
/** The inset the sidebars stand from the window's edges, which their area takes in too. */
const SIDEBAR_INSET_VAR = '--sidebar-inset';

export interface PeekAreaOptions {
	side: 'left' | 'right';
	rightInset?: () => number;
	/** The open sidebar's width in px, without the inset. */
	width: () => number;
	enabled: () => boolean;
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

	function reach(): number {
		return options.width() + 2 * insetPx();
	}

	/** The free space between the sidebar's screen edge and the chat's column; all of it with none. */
	function freeSpace(): number {
		const column = document.querySelector(CHAT_COLUMN_SELECTOR)?.getBoundingClientRect();

		if (!column) return Infinity;

		return options.side === 'left' ? column.left : distance(column.right);
	}

	function distance(x: number): number {
		return options.side === 'left' ? x : window.innerWidth - (options.rightInset?.() ?? 0) - x;
	}

	/** The area narrows with the free space beside the chat, and is an edge strip when the sidebar would cover the chat. */
	function isInArea(x: number): boolean {
		const width = reach();

		if (distance(x) < 0 || distance(x) > width) return false;

		const free = freeSpace();

		if (free < width) return distance(x) <= SIDEBAR_PEEK_EDGE_PX;

		return distance(x) <= Math.min(width, free / SIDEBAR_PEEK_FULL_AREA_WIDTHS);
	}

	/** Over a peek block (the tab bar) or within its margin, the pointer only slipped off it and does not rest at the edge. */
	function isTaken(event: PointerEvent): boolean {
		const selector = `[${SIDEBAR_PEEK_BLOCK_ATTRIBUTE}]`;

		if (
			event.target instanceof Element &&
			event.target.closest(`${selector}, [role="separator"][aria-valuenow]`)
		)
			return true;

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

			if (options.enabled() && !suppressed) options.onPeek();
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
