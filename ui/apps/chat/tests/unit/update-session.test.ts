import {
	UPDATE_SESSION_SUMMARY_MAX_CHARS,
	UPDATE_SESSION_TITLE_MAX_CHARS
} from '#lib/constants/index.ts';
import { parseUpdateSessionParams, UpdateSessionError } from '#lib/utils/update-session.ts';
import { describe, expect, it } from 'vitest';

describe('parseUpdateSessionParams', () => {
	it('folds title and summary into one trimmed line', () => {
		expect(parseUpdateSessionParams({ summary: '  fixing\n the   tests ', title: 'A\tB' })).toEqual(
			expect.objectContaining({ summary: 'fixing the tests', title: 'A B' })
		);
	});

	it('cuts title and summary to their maximum', () => {
		const params = parseUpdateSessionParams({
			summary: 's'.repeat(UPDATE_SESSION_SUMMARY_MAX_CHARS + 10),
			title: 't'.repeat(UPDATE_SESSION_TITLE_MAX_CHARS + 10)
		});

		expect(params.summary).toHaveLength(UPDATE_SESSION_SUMMARY_MAX_CHARS);
		expect(params.title).toHaveLength(UPDATE_SESSION_TITLE_MAX_CHARS);
	});

	it('takes an empty summary or group as clearing them, and reads conv_id', () => {
		expect(parseUpdateSessionParams({ conv_id: 'c1', group: ' ', summary: '' })).toEqual(
			expect.objectContaining({ convId: 'c1', group: '', summary: '' })
		);
	});

	it('refuses a call that changes nothing', () => {
		expect(() => parseUpdateSessionParams({ conv_id: 'c1' })).toThrow(UpdateSessionError);
	});

	it('refuses an empty title and values of the wrong type', () => {
		expect(() => parseUpdateSessionParams({ title: '  ' })).toThrow(UpdateSessionError);
		expect(() => parseUpdateSessionParams({ title: 1 })).toThrow(UpdateSessionError);
		expect(() => parseUpdateSessionParams({ pinned: 'yes' })).toThrow(UpdateSessionError);
	});

	it('refuses combinations a sidebar section cannot show', () => {
		expect(() => parseUpdateSessionParams({ archived: true, pinned: true })).toThrow(
			UpdateSessionError
		);
		expect(() => parseUpdateSessionParams({ group: 'Work', pinned: true })).toThrow(
			UpdateSessionError
		);
		expect(parseUpdateSessionParams({ group: '', pinned: true }).pinned).toBe(true);
	});
});
