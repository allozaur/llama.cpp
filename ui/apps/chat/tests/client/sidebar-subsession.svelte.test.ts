import '../../src/app.css';
import SidebarNavigationHarness from './components/SidebarNavigationHarness.svelte';
import {
	nestedSection,
	sidebarTree
} from '#lib/components/app/navigation/SidebarNavigation/sidebar-rows.ts';
import { SessionMethod } from '#lib/enums/index.ts';
import { environmentSessions } from '#lib/stores/environment-sessions.svelte.ts';
import { conversationsStore, uiStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

function sessions() {
	const root = { currNode: null, id: 'root', lastModified: 100, name: 'Review' };
	const child = { ...root, id: 'one', name: 'First', order: 0, parentSessionId: root.id };

	return [
		{ ...child, id: 'two', lastModified: 300, name: 'Second', order: -1 },
		{ ...child, id: 'leaf', lastModified: 200, name: 'Grandchild', parentSessionId: child.id },
		child,
		root,
		{ ...root, id: 'other', lastModified: 90, name: 'Other chat' }
	];
}

afterEach(() => {
	vi.restoreAllMocks();
	for (const id of ['root', 'one']) {
		if (!uiStore.isSidebarSectionOpen(nestedSection(id)))
			uiStore.toggleSidebarSection(nestedSection(id));
	}
});

it('keeps siblings stable across activity and places a dropped child only among siblings', async () => {
	const rows = sessions();
	const tree = () => sidebarTree(rows, new Set());
	const order = () => tree().map(({ conversation }) => conversation.id);

	expect(order()).toEqual(['root', 'one', 'leaf', 'two', 'other']);
	rows[2].lastModified = 500;
	rows[4].lastModified = 600;
	expect(order()).toEqual(['other', 'root', 'one', 'leaf', 'two']);

	vi.spyOn(environmentSessions, 'client').mockReturnValue(serverSessions.client);
	const update = vi.spyOn(serverSessions.client, 'request').mockResolvedValue({});

	await conversationsStore.placeConversation('two', tree(), 'root');
	expect(update).not.toHaveBeenCalled();
	await conversationsStore.placeConversation('two', tree(), null);
	expect(update).toHaveBeenCalledExactlyOnceWith(SessionMethod.UPDATE, {
		order: 1,
		session: 'two'
	});
	Object.assign(rows[0], { order: 1 });
	expect(order()).toEqual(['other', 'root', 'two', 'one', 'leaf']);
});

it('folds a branch without losing the fold inside it', async () => {
	await page.viewport(1280, 900);
	uiStore.isSidebarExpanded = true;
	conversationsStore.conversations = sessions();
	render(SidebarNavigationHarness);
	const toggle = (id: string) =>
		page
			.getByText(id, { exact: true })
			.element()
			.closest('[data-conversation-row]')!
			.querySelector<HTMLElement>('[aria-expanded]')!;

	await expect.element(page.getByText('Grandchild')).toBeVisible();
	toggle('First').click();
	await expect.element(page.getByText('Grandchild')).not.toBeInTheDocument();
	toggle('Review').click();
	await expect.element(page.getByText('First')).not.toBeInTheDocument();
	await expect.element(page.getByText('Second')).not.toBeInTheDocument();
	await expect.element(page.getByText('Other chat')).toBeVisible();
	expect(toggle('Review').getAttribute('aria-label')).toBe('Show nested sessions');
	toggle('Review').click();
	await expect.element(page.getByText('First')).toBeVisible();
	await expect.element(page.getByText('Grandchild')).not.toBeInTheDocument();
	toggle('First').click();
	await expect.element(page.getByText('Grandchild')).toBeVisible();
});
