import DialogSubagentChat from '#lib/components/app/dialogs/DialogSubagentChat.svelte';
import { MessageRole, MessageType } from '#lib/enums/index.ts';
import type { DatabaseMessage } from '#lib/types/index.ts';
import { expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';

function trace(count: number): DatabaseMessage {
	return {
		children: [],
		content: '',
		convId: 'subagent-test',
		id: 'assistant',
		parent: null,
		role: MessageRole.ASSISTANT,
		timestamp: 1,
		toolCalls: JSON.stringify(
			Array.from({ length: count }, (_, i) => ({
				function: { arguments: JSON.stringify({ path: i + '.ts' }), name: 'read_file' },
				id: 'call-' + i
			}))
		),
		type: MessageType.TEXT
	};
}

it('lets the reader scroll up in a live subagent trace and resume following at the bottom', async () => {
	const screen = render(DialogSubagentChat, {
		messages: [trace(12)],
		open: true,
		prompt: '',
		running: true,
		title: 'Inspect files'
	});
	const body = () => document.querySelector<HTMLElement>('[data-slot="dialog-body"]');

	await expect.poll(() => body()?.querySelector('.tool-call-group')).toBeTruthy();
	const el = body()!;
	const group = el.querySelector<HTMLElement>('.tool-call-group')!;

	el.style.cssText = 'height: 200px; flex: none; overflow-y: auto;';

	if (!group.querySelector('.tool-call-list')) group.querySelector('button')!.click();

	await expect.poll(() => el.scrollTop).toBeGreaterThan(100);
	await Promise.all(
		group
			.getAnimations({ subtree: true })
			.filter((animation) => animation.effect?.getTiming().iterations !== Infinity)
			.map((animation) => animation.finished)
	);
	const height = el.scrollHeight;

	el.scrollTop = 0;
	await new Promise((resolve) => el.addEventListener('scroll', resolve, { once: true }));
	await screen.rerender({ messages: [trace(16)] });
	await expect.poll(() => el.scrollHeight).toBeGreaterThan(height);
	expect(el.scrollTop).toBe(0);

	el.scrollTop = el.scrollHeight;
	await new Promise((resolve) => el.addEventListener('scroll', resolve, { once: true }));
	const bottom = el.scrollTop;

	await screen.rerender({ messages: [trace(20)] });
	await expect.poll(() => el.scrollTop).toBeGreaterThan(bottom);
});
