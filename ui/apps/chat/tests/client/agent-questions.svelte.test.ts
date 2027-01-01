import '../../src/app.css';
import QuestionCard from '#lib/components/app/chat/ChatMessages/QuestionCard.svelte';
import { SessionMethod } from '#lib/enums/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';
afterEach(() => {
	serverSessions.question = null;
	serverSessions.active = null;
	vi.restoreAllMocks();
});
it('waits for submission and preserves answers across pages', async () => {
	await page.viewport(360, 780);
	const request = {
		id: 'q',
		questions: [
			{
				options: [
					{ description: 'Use this computer', label: 'Local', recommended: true },
					{ label: 'Remote' }
				],
				question: 'Where?'
			},
			{ question: 'What next?' },
			{ question: 'Any other changes?' }
		]
	};

	serverSessions.active = { currNode: null, id: 'child', lastModified: 1, name: 'Child' };
	serverSessions.question = request;
	const send = vi.spyOn(serverSessions.client, 'request').mockResolvedValue({});
	const view = render(QuestionCard, { request });

	expect(view.container.scrollWidth).toBeLessThanOrEqual(360);
	await expect.element(page.getByRole('button', { exact: true, name: 'Next' })).toBeDisabled();
	await page.getByText('Local', { exact: false }).first().click();
	await page.getByRole('button', { exact: true, name: 'Next' }).click();
	await page.getByLabelText('Your answer').fill('Review only');
	await page.getByLabelText('Previous question').click();
	await page.getByText('Something else').click();
	await page.getByLabelText('Your answer').fill('Both');
	await page.getByRole('button', { exact: true, name: 'Next' }).click();
	await page.getByRole('button', { exact: true, name: 'Next' }).click();
	expect(send).not.toHaveBeenCalled();
	await page.getByText('Skip', { exact: true }).click();
	expect(send).toHaveBeenCalledExactlyOnceWith(SessionMethod.ANSWER, {
		answers: ['Both', 'Review only', null],
		id: 'q',
		session: 'child'
	});
	await page.viewport(1280, 900);
});
