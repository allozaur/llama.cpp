import {
	ROW_LONG_PRESS_MS,
	ROW_LONG_PRESS_SLOP_PX,
	ROW_PRESS_FEEDBACK_DELAY_MS
} from '#lib/chat/constants/index.ts';
import { hapticTap } from '#lib/chat/utils/index.ts';

/** Where the finger rests when its hold fires. */
export interface LongPressPoint {
	pointerId: number;
	x: number;
	y: number;
}

interface LongPressOptions {
	/** Read on every press, so a hold only counts while this holds. */
	enabled: () => boolean;
	onLongPress: (point: LongPressPoint) => void;
}

interface Press {
	pointerId: number;
	startX: number;
	startY: number;
	/** Where the finger is now, which may have drifted within the slop. */
	x: number;
	y: number;
	timer: ReturnType<typeof setTimeout>;
	/** Shows the press once the finger has outlasted a tap. */
	feedbackTimer: ReturnType<typeof setTimeout>;
}

/**
 * Touch press-and-hold: a finger that rests on an element fires onLongPress, and the click
 * that follows the release is swallowed. A drift past the slop is a scroll and cancels it.
 */
export function useLongPress({ enabled, onLongPress }: LongPressOptions) {
	/**
	 * True while a finger holds the element and the hold has not fired yet, once it has rested
	 * there longer than a tap: a tap shows no press.
	 */
	let isPressing = $state(false);
	let press: Press | null = null;
	let suppressClick = false;

	function cancel() {
		if (!press) return;

		clearTimeout(press.timer);
		clearTimeout(press.feedbackTimer);
		press = null;
		isPressing = false;
	}

	function fire() {
		if (!press) return;

		const point = { pointerId: press.pointerId, x: press.x, y: press.y };

		clearTimeout(press.feedbackTimer);
		press = null;
		isPressing = false;
		suppressClick = true;
		// a hold lands with a tap of the haptic engine, as a native one does (Android: iOS plays
		// its tick only inside a gesture's handler, and the hold fires from a timer)
		hapticTap();
		onLongPress(point);
	}

	function handlePointerDown(event: PointerEvent) {
		suppressClick = false;
		cancel();

		if (event.pointerType === 'mouse' || !event.isPrimary || !enabled()) return;

		press = {
			feedbackTimer: setTimeout(() => (isPressing = true), ROW_PRESS_FEEDBACK_DELAY_MS),
			pointerId: event.pointerId,
			startX: event.clientX,
			startY: event.clientY,
			timer: setTimeout(fire, ROW_LONG_PRESS_MS),
			x: event.clientX,
			y: event.clientY
		};
	}

	function handlePointerMove(event: PointerEvent) {
		if (!press || event.pointerId !== press.pointerId) return;

		const drift = Math.hypot(event.clientX - press.startX, event.clientY - press.startY);

		press.x = event.clientX;
		press.y = event.clientY;

		if (drift > ROW_LONG_PRESS_SLOP_PX) cancel();
	}

	/** Swallows the click that follows a hold. */
	function handleClickCapture(event: MouseEvent) {
		if (!suppressClick) return;

		suppressClick = false;
		event.stopPropagation();
		event.preventDefault();
	}

	// Android raises its own context menu for a long touch, which stands in for the hold here
	function handleContextMenu(event: MouseEvent) {
		if (!press && !suppressClick) return;

		event.preventDefault();

		if (press) {
			clearTimeout(press.timer);
			fire();
		}
	}

	return {
		handleClickCapture,
		handleContextMenu,
		handlePointerDown,
		handlePointerEnd: cancel,
		handlePointerMove,
		get isPressing() {
			return isPressing;
		}
	};
}
