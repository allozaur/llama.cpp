// Guards how messages join into one, e.g. queued messages taken back into the chat form.

import { JOINED_MESSAGES_SEPARATOR } from '#lib/constants/index.ts';
import { joinMessages } from '#lib/stores/chat/drafts.svelte.ts';
import { describe, expect, it } from 'vitest';

describe('joinMessages', () => {
	it('keeps the order of the messages', () => {
		expect(joinMessages('first', 'second', 'third')).toBe(
			['first', 'second', 'third'].join(JOINED_MESSAGES_SEPARATOR)
		);
	});

	it('leaves out empty messages', () => {
		expect(joinMessages('', 'first', '  \n', 'second')).toBe(
			['first', 'second'].join(JOINED_MESSAGES_SEPARATOR)
		);
		expect(joinMessages('', ' ')).toBe('');
		expect(joinMessages()).toBe('');
	});
});
