/**
 * chatSidePanelStore - the cards of the side panel beside a chat that runs in an environment
 * Keeps each conversation's cards and their order, whether its panel is closed, the folded cards and the dragged width.
 */
import {
	CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_DEFAULT_ORDER,
	CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_LOCALSTORAGE_KEY,
	CHAT_SIDE_PANEL_MIN_VIEWPORT_PX,
	CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY,
	NEW_CHAT_TAB_ID,
	SIDEBAR_MAX_WIDTH,
	SIDEBAR_MIN_WIDTH
} from '#lib/constants/index.ts';
import { ChatSidePanel } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { deviceStore } from '#lib/stores/device.svelte.ts';
import { remToPx } from '#lib/utils/index.ts';
import { browser } from '$app/env';
import { page } from '$app/state';
import { MediaQuery } from 'svelte/reactivity';

const KNOWN_PANELS = new Set<string>(Object.values(ChatSidePanel));
const readStoredText = (key: string) => (browser ? localStorage.getItem(key) : null);

/** What is kept under a storage key as JSON; null for nothing, or for what does not parse. */
function readStoredJson(key: string): unknown {
	try {
		return JSON.parse(readStoredText(key) ?? 'null');
	} catch {
		return null;
	}
}

const writeStoredJson = (key: string, value: unknown) =>
	localStorage.setItem(key, JSON.stringify(value));

/** The panels in a stored list, the ones this build no longer knows left out. */
function knownPanels(stored: unknown[]): ChatSidePanel[] {
	return stored.filter((panel): panel is ChatSidePanel => KNOWN_PANELS.has(panel as string));
}

/** The panels kept under a storage key; the fallback when none are kept. */
function loadPanels(key: string, fallback: ChatSidePanel[] = []): ChatSidePanel[] {
	const stored = readStoredJson(key);

	return Array.isArray(stored) ? knownPanels(stored) : [...fallback];
}

/** The cards each conversation keeps in its side panel, by conversation id. */
function loadLayouts(): Record<string, ChatSidePanel[]> {
	const stored = readStoredJson(CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY);

	if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};

	return Object.fromEntries(
		Object.entries(stored)
			.filter((entry): entry is [string, unknown[]] => Array.isArray(entry[1]))
			.map(([id, panels]) => [id, knownPanels(panels)])
	);
}

/** The conversations whose side panel is closed. */
function loadClosed(): string[] {
	const stored = readStoredJson(CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY);

	return Array.isArray(stored) ? stored.filter((id): id is string => typeof id === 'string') : [];
}

/** The width the user dragged the panel to, pulled back inside the bounds it may have now. */
function loadWidth(): number | null {
	const width = Number(readStoredText(CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY));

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
	/** The panel's edge is being dragged: its width follows the pointer with no transition. */
	isResizing = $state(false);
	/** The panel's width in px once its edge was dragged, null for the default. */
	width = $state<number | null>(loadWidth());

	/** The pages whose panel is closed: its cards are kept, and peek from the screen's edge. */
	#closed = $state<string[]>(loadClosed());

	/** The cards folded down to their title, kept across reloads. */
	#collapsed = $state<ChatSidePanel[]>(loadPanels(CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY));

	/** Each conversation's cards, by its id; a conversation not arranged yet, and the new-chat screen, show every card. */
	#layouts = $state<Record<string, ChatSidePanel[]>>(loadLayouts());

	#newChatLayout = $state<ChatSidePanel[]>(
		loadPanels(CHAT_SIDE_PANEL_LOCALSTORAGE_KEY, CHAT_SIDE_PANEL_DEFAULT_ORDER)
	);

	#wide = new MediaQuery(`min-width: ${CHAT_SIDE_PANEL_MIN_VIEWPORT_PX}px`);

	/** What the page's open state is kept under: the conversation's id, or the new-chat screen's. */
	get #closedKey(): string {
		return this.conversationId ?? NEW_CHAT_TAB_ID;
	}

	/** The cards of the conversation on screen. */
	get #docked(): ChatSidePanel[] {
		const id = this.conversationId;

		if (!id) return this.#newChatLayout;

		return this.#layouts[id] ?? CHAT_SIDE_PANEL_DEFAULT_ORDER;
	}

	/** Only a sent chat that runs in an environment has a side panel: a browser-only chat works on no computer. */
	get canDock(): boolean {
		return this.hasRoom && agentMode.server && this.conversationId !== undefined;
	}

	/** The conversation the panel is drawn for: the route's, none on the new-chat screen. */
	get conversationId(): string | undefined {
		return page.params.id;
	}

	/** A phone and a narrow window have no room beside the chat. */
	get hasRoom(): boolean {
		return this.#wide.current && !deviceStore.isMobile;
	}

	get isOpen(): boolean {
		return !this.#closed.includes(this.#closedKey);
	}

	get panels(): ChatSidePanel[] {
		return this.hasRoom ? this.#docked : [];
	}

	set #docked(panels: ChatSidePanel[]) {
		const id = this.conversationId;

		if (id) this.#layouts = { ...this.#layouts, [id]: panels };
		else this.#newChatLayout = panels;

		this.#saveLayouts();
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
	}

	/** Drops what deleted conversations kept: their cards and whether their panel was closed. */
	forget(ids: string[]): void {
		const kept = Object.fromEntries(
			Object.entries(this.#layouts).filter(([id]) => !ids.includes(id))
		);
		const closed = this.#closed.filter((id) => !ids.includes(id));

		if (Object.keys(kept).length !== Object.keys(this.#layouts).length) {
			this.#layouts = kept;
			this.#saveLayouts();
		}

		if (closed.length !== this.#closed.length) {
			this.#closed = closed;
			writeStoredJson(CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY, this.#closed);
		}
	}

	isCollapsed(panel: ChatSidePanel): boolean {
		return this.#collapsed.includes(panel);
	}

	/** On screen beside the chat: docked, on a page with a side panel. */
	isDocked(panel: ChatSidePanel): boolean {
		return this.canDock && this.#docked.includes(panel);
	}

	/** Follows the edge while it is dragged, inside the bounds; `setWidth` keeps the result. */
	resizeTo(width: number): void {
		this.width = clampWidth(width);
	}

	setCollapsed(panel: ChatSidePanel, collapsed: boolean): void {
		const rest = this.#collapsed.filter((other) => other !== panel);

		this.#collapsed = collapsed ? [...rest, panel] : rest;

		writeStoredJson(CHAT_SIDE_PANEL_COLLAPSED_LOCALSTORAGE_KEY, this.#collapsed);
	}

	setWidth(width: number | null): void {
		this.width = width === null ? null : clampWidth(width);

		if (this.width === null) localStorage.removeItem(CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY);
		else localStorage.setItem(CHAT_SIDE_PANEL_WIDTH_LOCALSTORAGE_KEY, String(this.width));
	}

	swap(first: ChatSidePanel, second: ChatSidePanel): void {
		const from = this.#docked.indexOf(first);
		const to = this.#docked.indexOf(second);

		if (from === -1 || to === -1 || from === to) return;

		const order = [...this.#docked];

		[order[from], order[to]] = [order[to], order[from]];
		this.#docked = order;
	}

	/** Opens or closes the panel of the page on screen, keeping its cards either way. */
	toggleOpen(): void {
		const key = this.#closedKey;

		this.#closed = this.isOpen
			? [...this.#closed, key]
			: this.#closed.filter((other) => other !== key);

		writeStoredJson(CHAT_SIDE_PANEL_CLOSED_LOCALSTORAGE_KEY, this.#closed);
	}

	undock(panel: ChatSidePanel): void {
		this.#docked = this.#docked.filter((docked) => docked !== panel);
	}

	#saveLayouts(): void {
		writeStoredJson(CHAT_SIDE_PANEL_LOCALSTORAGE_KEY, this.#newChatLayout);
		writeStoredJson(CHAT_SIDE_PANEL_LAYOUTS_LOCALSTORAGE_KEY, this.#layouts);
	}
}

export const chatSidePanelStore = new ChatSidePanelStore();
