import '../../src/app.css';
import SidebarNavigationHarness from './components/SidebarNavigationHarness.svelte';
import ChatScreenEnvironmentKey from '#lib/components/app/chat/ChatScreen/ChatScreenEnvironmentKey.svelte';
import { conversationsStore, uiStore } from '#lib/stores/index.ts';
import { goto } from '#lib/utils/navigation.ts';
import { tick } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

vi.mock('#lib/utils/navigation.ts', async (original) => ({
	...(await original<typeof import('#lib/utils/navigation.ts')>()),
	goto: vi.fn(async () => {})
}));

afterEach(async () => {
	vi.clearAllMocks();
	conversationsStore.conversations = [];
	uiStore.isSidebarExpanded = false;
	await page.viewport(1280, 900);
});

it.each([true, false])(
	'waits for the mobile sidebar to close before navigating (reopen: %s)',
	async (reopen) => {
		await page.viewport(390, 844);
		uiStore.isSidebarExpanded = true;
		conversationsStore.conversations = [
			{ currNode: null, id: 'one', lastModified: 100, name: 'First session' }
		];
		const screen = render(SidebarNavigationHarness, { isRevealed: true });

		await screen.getByText('First session').first().click();
		await tick();
		expect(uiStore.isSidebarExpanded).toBe(false);
		expect(goto).not.toHaveBeenCalled();

		if (reopen) {
			uiStore.isSidebarExpanded = true;
			await tick();
		}

		await screen.rerender({ isRevealed: false });
		expect(goto).toHaveBeenCalledTimes(reopen ? 0 : 1);
	}
);

it('opens and dismisses the Environment sheet with its header key', async () => {
	await page.viewport(390, 844);
	const screen = render(ChatScreenEnvironmentKey);

	await screen.getByRole('button', { name: 'Environment' }).click();
	const dialog = page.getByRole('dialog', { name: 'Environment' });

	await expect.element(dialog).toBeVisible();
	await dialog.getByRole('button', { name: 'Close' }).click();
	await expect.element(dialog).not.toBeInTheDocument();
});
