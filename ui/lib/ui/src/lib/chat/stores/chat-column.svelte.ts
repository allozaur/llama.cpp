/**
 * chatColumnStore - the width of the chat column: the messages and the chat form
 *
 * Either of the column's edges drags it, from the middle out, between its minimum and the room the
 * chat screen has between the sidebar and the side panel; the width is kept across reloads.
 */
import {
	CHAT_COLUMN_MIN_WIDTH,
	CHAT_COLUMN_WIDTH_LOCALSTORAGE_KEY
} from '#lib/chat/constants/index.ts';
import { readStoredText, remToPx, writeStoredText } from '#lib/chat/utils/index.ts';

/** A width in px no narrower than the minimum, nor wider than `max` when it is given. */
function clampWidth(width: number, max = Infinity): number {
	const min = remToPx(CHAT_COLUMN_MIN_WIDTH);

	return Math.round(Math.max(min, Math.min(max, width)));
}

/** The width the user dragged the column to; wider than the screen has room for, it fills it. */
function loadWidth(): number | null {
	const width = Number(readStoredText(CHAT_COLUMN_WIDTH_LOCALSTORAGE_KEY));

	return Number.isFinite(width) && width > 0 ? clampWidth(width) : null;
}

class ChatColumnStore {
	/** An edge is being dragged. */
	isResizing = $state(false);
	/** The column's width in px once an edge was dragged, null for the default. */
	width = $state<number | null>(loadWidth());

	/** Follows an edge while it is dragged, up to `max`; `setWidth` keeps the result. */
	resizeTo(width: number, max: number): void {
		this.width = clampWidth(width, max);
	}

	/** Keeps the column's width, or goes back to the default with null. */
	setWidth(width: number | null): void {
		this.width = width === null ? null : clampWidth(width);

		writeStoredText(
			CHAT_COLUMN_WIDTH_LOCALSTORAGE_KEY,
			this.width === null ? null : String(this.width)
		);
	}
}

export const chatColumnStore = new ChatColumnStore();
