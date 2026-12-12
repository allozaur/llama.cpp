// The working folders chip under the chat form: Add folder with none, the path for one, how many
// for more, and a hover card listing them, each with a key that removes it.

import ChatFormCurrentWorkingDirectoryChip from '@ggml-org/llama-ui/chat/components/app/chat/ChatForm/ChatFormCurrentWorkingDirectory/ChatFormCurrentWorkingDirectoryChip.svelte';
import { describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const HOME = '/Users/al';
const FOLDERS = [`${HOME}/git/llama.cpp`, `${HOME}/git/llama-brand`, '/opt/models'];

describe('ChatFormCurrentWorkingDirectoryChip', () => {
	it('offers Add folder with none, shows the path of one, and counts more', async () => {
		const screen = render(ChatFormCurrentWorkingDirectoryChip, {
			props: { folders: [], homeBase: HOME }
		});

		await expect.element(screen.getByText('Add folder')).toBeVisible();

		await screen.rerender({ folders: FOLDERS.slice(0, 1), homeBase: HOME });
		await expect.element(screen.getByText('~/git/llama.cpp')).toBeVisible();

		await screen.rerender({ folders: FOLDERS, homeBase: HOME });
		await expect.element(screen.getByText('3 folders')).toBeVisible();
	});

	it('lists the folders on hover, each with its worktree and a key that removes it', async () => {
		const onRemove = vi.fn();
		const screen = render(ChatFormCurrentWorkingDirectoryChip, {
			props: {
				folders: FOLDERS,
				homeBase: HOME,
				onRemove,
				showTooltip: true,
				worktreeOf: (folder: string) =>
					folder === FOLDERS[0] ? `${FOLDERS[0]}/.llama/worktrees/abc` : undefined
			}
		});

		await userEvent.hover(screen.getByText('3 folders'));

		await expect.element(page.getByText('~/git/llama-brand')).toBeVisible();
		await expect.element(page.getByText('/opt/models')).toBeVisible();
		await expect
			.element(page.getByText('Worktree: ~/git/llama.cpp/.llama/worktrees/abc'))
			.toBeVisible();

		await page.getByRole('button', { name: 'Remove ~/git/llama-brand' }).click();

		expect(onRemove).toHaveBeenCalledWith(FOLDERS[1]);
	});
});
