// Recent fills the sidebar's remaining vertical space down to its "Show more" row.
// When the next hidden conversation is taller than the first row (for instance, a two-line row
// with an agent summary), fitting must settle instead of oscillating on every animation frame.

import '../../src/app.css';
import SidebarNavigationHarness from './components/SidebarNavigationHarness.svelte';
import {
	SIDEBAR_LIST_SCROLLER_ATTRIBUTE,
	SIDEBAR_SECTION_IDS,
	UI_DATA_ATTRS
} from '#lib/constants/index.ts';
import { conversationsStore, uiStore } from '#lib/stores/index.ts';
import { beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const WIDTH = 1280;

function nextFrame(): Promise<void> {
	return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

async function waitFrames(count: number): Promise<void> {
	for (let i = 0; i < count; i++) {
		await nextFrame();
	}
}

/** Plain rows with one taller two-line summary row at `summaryIndex`. */
function conversationsWithSummaryAt(total: number, summaryIndex: number): DatabaseConversation[] {
	const items: DatabaseConversation[] = [];

	for (let i = 0; i < total; i++) {
		items.push({
			currNode: null,
			id: `conv-${i}`,
			lastModified: 20_000 - i * 1000,
			name: i === summaryIndex ? 'Ran pwd in llama.cpp worktree' : `Conversation ${i}`,
			...(i === summaryIndex
				? { summary: 'User asked to run pwd; output was /Users/allozaur/git/llama.cpp' }
				: {})
		});
	}

	return items;
}

function recentListEl(): HTMLUListElement {
	const section = document.querySelector(`[data-sidebar-section="${SIDEBAR_SECTION_IDS.RECENT}"]`);
	const list = section?.querySelector('ul');

	if (!(list instanceof HTMLUListElement)) {
		throw new Error('Recent conversation list not found');
	}

	return list;
}

function recentRowCount(): number {
	return recentListEl().querySelectorAll(`[${UI_DATA_ATTRS.CONVERSATION_ROW}]`).length;
}

async function countMutations(list: HTMLElement, frames: number): Promise<number> {
	let mutations = 0;

	const observer = new MutationObserver(() => {
		mutations++;
	});

	observer.observe(list, { childList: true });
	await waitFrames(frames);
	observer.disconnect();

	return mutations;
}

describe('sidebar Recent preview fitting', () => {
	beforeEach(async () => {
		await page.viewport(WIDTH, 900);

		uiStore.isSidebarExpanded = true;
		conversationsStore.activeConversation = null;
	});

	it('settles without oscillating when the next hidden row is taller than the first row', async () => {
		conversationsStore.conversations = conversationsWithSummaryAt(12, 8);
		render(SidebarNavigationHarness);

		await expect.poll(() => recentRowCount()).toBeGreaterThanOrEqual(9);
		await waitFrames(4);

		const list = recentListEl();
		const scroller = list.closest<HTMLElement>(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`);
		const firstRow = list.children[0] as HTMLElement;
		const summaryRow = list
			.querySelector<HTMLElement>(`[${UI_DATA_ATTRS.CONVERSATION_ROW}="conv-8"]`)
			?.closest('li');

		if (!scroller || !summaryRow) {
			throw new Error('Expected scroller and summary row to be rendered at 900px viewport');
		}

		const plainHeight = firstRow.getBoundingClientRect().height;
		const summaryHeight = summaryRow.getBoundingClientRect().height;

		expect(summaryHeight).toBeGreaterThan(plainHeight + 8);

		// Size the viewport so 8 plain rows + "Show more" leave room strictly between plainHeight and
		// summaryHeight — enough for another plain row, not enough for the summary row at index 8.
		const paddingBottom = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
		const scrollerRect = scroller.getBoundingClientRect();
		const row7Bottom =
			(list.children[7] as HTMLElement).getBoundingClientRect().bottom -
			scrollerRect.top +
			scroller.scrollTop;
		const nonScrollerHeight = window.innerHeight - scroller.clientHeight;
		const targetRoom = Math.round((plainHeight + summaryHeight) / 2);
		const trapViewportHeight = Math.round(
			nonScrollerHeight + row7Bottom + plainHeight + paddingBottom + targetRoom
		);

		await page.viewport(WIDTH, trapViewportHeight);
		await waitFrames(6);

		expect(await countMutations(list, 12)).toBe(0);
		expect(recentRowCount()).toBe(8);

		// Growing the viewport enough for the summary row should reveal it and stay settled.
		await page.viewport(WIDTH, trapViewportHeight + Math.ceil(summaryHeight));
		await waitFrames(6);

		expect(await countMutations(list, 8)).toBe(0);
		expect(recentRowCount()).toBeGreaterThanOrEqual(9);
	});

	it('settles cleanly when the final row is a taller summary row that trades places with Show more', async () => {
		conversationsStore.conversations = conversationsWithSummaryAt(9, 8);
		render(SidebarNavigationHarness);

		await expect.poll(() => recentRowCount()).toBe(9);
		await waitFrames(4);

		const list = recentListEl();
		const scroller = list.closest<HTMLElement>(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`);
		const firstRow = list.children[0] as HTMLElement;
		const summaryRow = list
			.querySelector<HTMLElement>(`[${UI_DATA_ATTRS.CONVERSATION_ROW}="conv-8"]`)
			?.closest('li');

		if (!scroller || !summaryRow) {
			throw new Error('Expected scroller and final summary row to be rendered at 900px viewport');
		}

		const plainHeight = firstRow.getBoundingClientRect().height;
		const summaryHeight = summaryRow.getBoundingClientRect().height;
		const paddingBottom = parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
		const scrollerRect = scroller.getBoundingClientRect();
		const row7Bottom =
			(list.children[7] as HTMLElement).getBoundingClientRect().bottom -
			scrollerRect.top +
			scroller.scrollTop;
		const nonScrollerHeight = window.innerHeight - scroller.clientHeight;
		// Leave room for 8 plain rows + "Show more" (~plainHeight) plus half of (summaryHeight - plainHeight),
		// so removing "Show more" to render the taller final summary row would overflow by half the difference.
		const extra = Math.round((summaryHeight - plainHeight) / 2);
		const trapViewportHeight = Math.round(
			nonScrollerHeight + row7Bottom + plainHeight + paddingBottom + extra
		);

		await page.viewport(WIDTH, trapViewportHeight);
		await waitFrames(6);

		expect(await countMutations(list, 12)).toBe(0);
		expect(recentRowCount()).toBe(8);
	});
});

it('keeps bulk actions visible while scrolling through an expanded list', async () => {
	await page.viewport(WIDTH, 600);
	uiStore.isSidebarExpanded = true;
	conversationsStore.conversations = conversationsWithSummaryAt(40, -1);
	render(SidebarNavigationHarness);
	await expect.poll(() => recentRowCount()).toBeGreaterThan(0);

	if (!uiStore.isSidebarSectionExpanded(SIDEBAR_SECTION_IDS.RECENT)) {
		uiStore.toggleSidebarSectionExpanded(SIDEBAR_SECTION_IDS.RECENT);
	}

	await expect.poll(() => recentRowCount()).toBe(40);
	const list = recentListEl();
	const scroller = list.closest<HTMLElement>(`[${SIDEBAR_LIST_SCROLLER_ATTRIBUTE}]`)!;
	const row = list.querySelector(`[${UI_DATA_ATTRS.CONVERSATION_ROW}]`)!;

	row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
	const select = page.getByRole('menuitem', { exact: true, name: 'Select' });

	await expect.element(select).toBeVisible();
	(select.element() as HTMLElement).click();
	const toolbar = page.getByRole('toolbar', { name: 'Bulk actions for selected conversations' });

	await expect.element(toolbar).toBeVisible();
	await waitFrames(3);
	const before = toolbar.element().getBoundingClientRect();

	expect(before.bottom).toBeLessThanOrEqual(window.innerHeight);
	expect(before.top).toBeGreaterThanOrEqual(scroller.getBoundingClientRect().bottom);
	scroller.scrollTop = scroller.scrollHeight;
	await waitFrames(3);
	expect(scroller.scrollTop).toBeGreaterThan(0);
	expect(toolbar.element().getBoundingClientRect().top).toBeCloseTo(before.top);
});
