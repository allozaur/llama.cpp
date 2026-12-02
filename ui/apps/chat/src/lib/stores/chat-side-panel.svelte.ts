/**
 * chatSidePanelStore - the panels docked in the chat screen's side panel
 *
 * A panel leaves its popover when its grip is dragged to the window's right edge, and stays beside
 * the chat from then on. The store keeps which panels are docked, and follows a drag on its way
 * there: the drop zone it is heading for and whether the pointer has reached it.
 */
import {
	CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_DEFAULT_ORDER,
	CHAT_SIDE_PANEL_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_MIN_VIEWPORT_PX,
	CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY,
	SIDEBAR_MAX_WIDTH,
	SIDEBAR_MIN_WIDTH
} from '#lib/constants/index.ts';
import { ChatSidePanel } from '#lib/enums/index.ts';
import { deviceStore } from '#lib/stores/device.svelte.ts';
import { remToPx } from '#lib/utils/css.ts';
import { browser } from '$app/env';
import { page } from '$app/state';
import { MediaQuery } from 'svelte/reactivity';

const KNOWN_PANELS = new Set<string>(Object.values(ChatSidePanel));

/** The panels kept under a storage key, the ones this build no longer knows left out. */
function loadPanels(key: string): ChatSidePanel[] {
	if (!browser) return [];

	try {
		const parsed = JSON.parse(localStorage.getItem(key) ?? '[]');

		if (!Array.isArray(parsed)) return [];

		return parsed.filter((panel): panel is ChatSidePanel => KNOWN_PANELS.has(panel));
	} catch {
		return [];
	}
}

/** The width the user dragged the panel to, pulled back inside the bounds it may have now. */
function loadWidth(): number | null {
	if (!browser) return null;

	const width = Number(localStorage.getItem(CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY));

	if (!Number.isFinite(width) || width <= 0) return null;

	return clampWidth(width);
}

/** A width in px kept between the bounds the sidebar and the side panel share. */
function clampWidth(width: number): number {
	return Math.round(
		Math.min(remToPx(SIDEBAR_MAX_WIDTH), Math.max(remToPx(SIDEBAR_MIN_WIDTH), width))
	);
}

class ChatSidePanelStore {
	/** The panel on its way to the side, and whether the pointer is over the drop zone. */
	drag = $state<{ isOverZone: boolean; panel: ChatSidePanel } | null>(null);
	/** The card asked to light up, a new object each time so the same card can be asked again. */
	flashed = $state<{ panel: ChatSidePanel } | null>(null);
	/** The panel's edge is being dragged: its width follows the pointer with no transition. */
	isResizing = $state(false);
	/** The panel's width in px once its edge was dragged, null for the default. */
	width = $state<number | null>(loadWidth());

	/** Where a dragged panel is dropped, set by the zone while it is on screen. */
	zone: HTMLElement | null = null;
	/** The cards folded down to their title, kept across reloads. */
	#collapsed = $state<ChatSidePanel[]>(loadPanels(CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY));

	#docked = $state<ChatSidePanel[]>(loadPanels(CHAT_SIDE_PANEL_LOCALSTORAGE_KEY));

	#wide = new MediaQuery(`min-width: ${CHAT_SIDE_PANEL_MIN_VIEWPORT_PX}px`);

	/** A phone and a narrow window have no room beside the chat: their panels stay in popovers. */
	/**
	 * A panel can go to the side on a wide screen, beside a session: the new-chat screen has no side
	 * panel, so there no popover offers its grip and the + menu keeps its own lists.
	 */
	get canDock(): boolean {
		return this.#wide.current && !deviceStore.isMobile && !!page.params.id;
	}

	/** The docked panels, in the order they were docked. */
	get panels(): ChatSidePanel[] {
		return this.canDock ? this.#docked : [];
	}

	dock(panel: ChatSidePanel): void {
		if (this.#docked.includes(panel)) return;

		// in its default place: before the first card shown that comes after it there
		const rank = (other: ChatSidePanel) => CHAT_SIDE_PANEL_DEFAULT_ORDER.indexOf(other);
		const at = this.#docked.findIndex((other) => rank(other) > rank(panel));

		this.#docked =
			at === -1
				? [...this.#docked, panel]
				: [...this.#docked.slice(0, at), panel, ...this.#docked.slice(at)];
		this.#save();
	}

	/** Ends the drag, docking the panel when it was let go over the zone; returns whether it was. */
	endDrag(): boolean {
		const drag = this.drag;

		this.drag = null;

		if (!drag?.isOverZone) return false;

		this.dock(drag.panel);

		return true;
	}

	/** Points at a docked card: it scrolls into view and its ground lights up for a moment. */
	flash(panel: ChatSidePanel): void {
		this.flashed = { panel };
	}

	isCollapsed(panel: ChatSidePanel): boolean {
		return this.#collapsed.includes(panel);
	}

	isDocked(panel: ChatSidePanel): boolean {
		return this.panels.includes(panel);
	}

	/** Follows the pointer: the zone is reached once the pointer is past its left edge. */
	moveDrag(pointerX: number): void {
		if (!this.drag) return;

		this.drag.isOverZone = this.zone !== null && pointerX >= this.zone.getBoundingClientRect().left;
	}

	/** Back to how the side panel starts out: nothing docked, at its default width. */
	reset(): void {
		this.#docked = [];
		this.#save();
		this.setWidth(null);
	}

	/** Follows the edge while it is dragged, inside the bounds; `setWidth` keeps the result. */
	resizeTo(width: number): void {
		this.width = clampWidth(width);
	}

	setCollapsed(panel: ChatSidePanel, collapsed: boolean): void {
		const rest = this.#collapsed.filter((other) => other !== panel);

		this.#collapsed = collapsed ? [...rest, panel] : rest;

		if (browser) {
			localStorage.setItem(
				CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY,
				JSON.stringify(this.#collapsed)
			);
		}
	}

	/** Keeps the panel's width, or goes back to the default with null. */
	setWidth(width: number | null): void {
		this.width = width === null ? null : clampWidth(width);

		if (!browser) return;

		if (this.width === null) {
			localStorage.removeItem(CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY);
		} else {
			localStorage.setItem(CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY, String(this.width));
		}
	}

	startDrag(panel: ChatSidePanel): void {
		this.drag = { isOverZone: false, panel };
	}

	/** Trades the places of two docked panels, as a card dragged past its neighbour does. */
	swap(first: ChatSidePanel, second: ChatSidePanel): void {
		const from = this.#docked.indexOf(first);
		const to = this.#docked.indexOf(second);

		if (from === -1 || to === -1 || from === to) return;

		const order = [...this.#docked];

		[order[from], order[to]] = [order[to], order[from]];
		this.#docked = order;
		this.#save();
	}

	undock(panel: ChatSidePanel): void {
		this.#docked = this.#docked.filter((docked) => docked !== panel);
		this.#save();
	}

	#save(): void {
		if (browser) {
			localStorage.setItem(CHAT_SIDE_PANEL_LOCALSTORAGE_KEY, JSON.stringify(this.#docked));
		}
	}
}

export const chatSidePanelStore = new ChatSidePanelStore();
