/**
 * chatSidePanelStore - the panels docked in the chat screen's side panel
 *
 * A panel leaves its popover when its grip is dragged to the window's right edge, and stays beside
 * the chat from then on. The store keeps which panels are docked, and follows a drag on its way
 * there: the drop zone it is heading for and whether the pointer has reached it.
 */
import {
	CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_DEFAULT_ORDER,
	CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_MIN_VIEWPORT_PX,
	CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY,
	ROUTES,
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
function loadPanels(key: string, fallback: ChatSidePanel[] = []): ChatSidePanel[] {
	if (!browser) return [...fallback];

	try {
		const stored = localStorage.getItem(key);

		if (stored === null) return [...fallback];

		const parsed = JSON.parse(stored);

		if (!Array.isArray(parsed)) return [];

		return parsed.filter((panel): panel is ChatSidePanel => KNOWN_PANELS.has(panel));
	} catch {
		return [];
	}
}

/** The cards each session keeps in its side panel, by session id; those this build knows only. */
function loadLayouts(): Record<string, ChatSidePanel[]> {
	if (!browser) return {};

	try {
		const parsed = JSON.parse(
			localStorage.getItem(CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY) ?? '{}'
		);

		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

		return Object.fromEntries(
			Object.entries(parsed)
				.filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
				.map(([id, panels]) => [
					id,
					panels.filter((panel): panel is ChatSidePanel => KNOWN_PANELS.has(panel as string))
				])
		);
	} catch {
		return {};
	}
}

/** The sessions whose side panel is closed. */
function loadClosed(): string[] {
	if (!browser) return [];

	try {
		const parsed = JSON.parse(
			localStorage.getItem(CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY) ?? '[]'
		);

		return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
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
	/** A panel just dropped at the side, and where it was let go: its card glides in from there. */
	landing = $state<{ from: DOMRect; panel: ChatSidePanel } | null>(null);
	/** The panel's width in px once its edge was dragged, null for the default. */
	width = $state<number | null>(loadWidth());

	/** Where a dragged panel is dropped, set by the zone while it is on screen. */
	zone: HTMLElement | null = null;
	/** The sessions whose panel is closed: its cards are kept, and peek from the corner button. */
	#closed = $state<string[]>(loadClosed());

	/** The cards folded down to their title, kept across reloads. */
	#collapsed = $state<ChatSidePanel[]>(loadPanels(CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY));

	/**
	 * The session whose panel stays drawn while the page fades to another route, null to follow the
	 * route: its cards and its width go only once the chat is out of sight.
	 */
	#heldId = $state<string | null>(null);
	/**
	 * Each session's cards, by its id: one may keep none, another every card, another a few. A
	 * session not arranged yet shows every card; the new-chat screen's peek keeps its own, every card
	 * too until it is arranged. The right-click menu switches them on and off.
	 */
	#layouts = $state<Record<string, ChatSidePanel[]>>(loadLayouts());

	#newChatLayout = $state<ChatSidePanel[]>(
		loadPanels(CHAT_SIDE_PANEL_LOCALSTORAGE_KEY, CHAT_SIDE_PANEL_DEFAULT_ORDER)
	);

	#wide = new MediaQuery(`min-width: ${CHAT_SIDE_PANEL_MIN_VIEWPORT_PX}px`);

	/** The cards of the session on screen. */
	get #docked(): ChatSidePanel[] {
		const id = this.sessionId;

		if (!id) return this.#newChatLayout;

		return this.#layouts[id] ?? CHAT_SIDE_PANEL_DEFAULT_ORDER;
	}

	/**
	 * A panel can go to the side on a wide screen, beside an agent session. The side panel is the
	 * agent sessions' only: a chat has none, whatever tools and MCP servers it uses, as it does not
	 * work on the computer, and neither has the new-chat screen. There no popover offers its grip,
	 * and the chat keeps what it had under and in its form.
	 */
	get canDock(): boolean {
		return this.hasRoom && this.isSessionPage;
	}

	/** A phone and a narrow window have no room beside the chat: their panels stay in popovers. */
	get hasRoom(): boolean {
		return this.#wide.current && !deviceStore.isMobile;
	}

	/** A session's panel is kept drawn through a route change (see `hold`). */
	get isHeld(): boolean {
		return this.#heldId !== null;
	}

	/** The panel of the session on screen is open (it is unless closed); a page with none is. */
	get isOpen(): boolean {
		const id = this.sessionId;

		return !id || !this.#closed.includes(id);
	}

	/**
	 * The page is an agent session's, or one is still drawn through a route change (see `hold`).
	 * It is one whether or not llama-server can run it now: read-only, it keeps its panel.
	 */
	get isSessionPage(): boolean {
		return this.#heldId !== null || page.route.id === ROUTES.SESSION;
	}

	/**
	 * The docked panels, in the order they were docked. They do not follow the route: whether the
	 * panel shows on a page is the chat layout's to say, at the moment it chooses.
	 */
	get panels(): ChatSidePanel[] {
		return this.hasRoom ? this.#docked : [];
	}

	/** The session the panel is drawn for: the one held through a route change, else the route's. */
	get sessionId(): string | undefined {
		return this.#heldId ?? page.params.id;
	}

	set #docked(panels: ChatSidePanel[]) {
		const id = this.sessionId;

		if (id) this.#layouts = { ...this.#layouts, [id]: panels };
		else this.#newChatLayout = panels;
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
	endDrag(from?: DOMRect): boolean {
		const drag = this.drag;

		this.drag = null;

		if (!drag?.isOverZone) return false;

		// set with the dock, in one update: the panel mounts knowing its card lands from there
		if (from) this.landing = { from, panel: drag.panel };

		this.dock(drag.panel);

		return true;
	}

	/** Points at a docked card: it scrolls into view and its ground lights up for a moment. */
	flash(panel: ChatSidePanel): void {
		this.flashed = { panel };
	}

	/** Lets the layouts of deleted sessions go. */
	forget(ids: string[]): void {
		if (!ids.some((id) => id in this.#layouts || this.#closed.includes(id))) return;

		this.#layouts = Object.fromEntries(
			Object.entries(this.#layouts).filter(([id]) => !ids.includes(id))
		);
		this.#closed = this.#closed.filter((id) => !ids.includes(id));
		this.#save();
	}

	/** Keeps that session's panel drawn whatever the route, until `release`. */
	hold(id: string): void {
		this.#heldId = id;
	}

	isCollapsed(panel: ChatSidePanel): boolean {
		return this.#collapsed.includes(panel);
	}

	/** On screen beside the chat: docked, on a page with a side panel. */
	isDocked(panel: ChatSidePanel): boolean {
		return this.canDock && this.#docked.includes(panel);
	}

	/**
	 * The card is beside the chat with its controls in sight: docked, in an open panel, unfolded.
	 * What the + menu offers of the same is left out of it meanwhile.
	 */
	isInSight(panel: ChatSidePanel): boolean {
		return this.isDocked(panel) && this.isOpen && !this.isCollapsed(panel);
	}

	/** Follows the pointer: the zone is reached once the pointer is past its left edge. */
	moveDrag(pointerX: number): void {
		if (!this.drag) return;

		this.drag.isOverZone = this.zone !== null && pointerX >= this.zone.getBoundingClientRect().left;
	}

	/** Lets the held session go: the panel follows the route again. */
	release(): void {
		this.#heldId = null;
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

	/** Where the card of that panel lands from, once: null for a card that was not dropped. */
	takeLanding(panel: ChatSidePanel): DOMRect | null {
		if (this.landing?.panel !== panel) return null;

		const { from } = this.landing;

		this.landing = null;

		return from;
	}

	/** That session's panel takes room beside the chat: open, with cards, on a screen wide enough. */
	takesRoom(id: string | undefined): boolean {
		if (!id || !this.hasRoom || this.#closed.includes(id)) return false;

		return (this.#layouts[id] ?? CHAT_SIDE_PANEL_DEFAULT_ORDER).length > 0;
	}

	/** Opens or closes the panel of the session on screen, keeping its cards either way. */
	toggleOpen(): void {
		const id = this.sessionId;

		if (!id) return;

		this.#closed = this.isOpen
			? [...this.#closed, id]
			: this.#closed.filter((other) => other !== id);
		this.#save();
	}

	undock(panel: ChatSidePanel): void {
		this.#docked = this.#docked.filter((docked) => docked !== panel);
		this.#save();
	}

	#save(): void {
		if (browser) {
			localStorage.setItem(CHAT_SIDE_PANEL_LOCALSTORAGE_KEY, JSON.stringify(this.#newChatLayout));
			localStorage.setItem(CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY, JSON.stringify(this.#layouts));
			localStorage.setItem(CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY, JSON.stringify(this.#closed));
		}
	}
}

export const chatSidePanelStore = new ChatSidePanelStore();
