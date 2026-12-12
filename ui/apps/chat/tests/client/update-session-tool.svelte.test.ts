// update_session manages a session in the sidebar: title, summary, group, pin and archive, for the current session or another by conv_id

import {
	buildUpdateSessionToolDefinition,
	UPDATE_SESSION_SUMMARY_MAX_CHARS,
	UPDATE_SESSION_SYSTEM_INSTRUCTION
} from '@ggml-org/llama-ui/chat/constants/index.ts';
import { MessageRole } from '@ggml-org/llama-ui/chat/enums/index.ts';
import { UpdateSessionService } from '@ggml-org/llama-ui/chat/services/index.ts';
import { conversationsStore } from '@ggml-org/llama-ui/chat/stores/conversations/index.svelte.ts';
import type { DatabaseSession } from '@ggml-org/llama-ui/chat/types/database.js';
import {
	parseUpdateSessionParams,
	UpdateSessionError,
	withSessionSummaryInstruction
} from '@ggml-org/llama-ui/chat/utils/index.ts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SESSION: DatabaseSession = {
	currNode: null,
	id: 'session-1',
	lastModified: 0,
	title: 'Sidebar rows'
};

describe('update_session: parameters', () => {
	it('keeps only the given fields, each on one line', () => {
		expect(parseUpdateSessionParams({ summary: '  Fixing the sidebar\n  rows  ' })).toEqual({
			archived: undefined,
			convId: undefined,
			group: undefined,
			pinned: undefined,
			summary: 'Fixing the sidebar rows',
			title: undefined
		});
	});

	it('cuts a long summary to its maximum, and reads an empty one as a removal', () => {
		const long = parseUpdateSessionParams({
			summary: 'a'.repeat(UPDATE_SESSION_SUMMARY_MAX_CHARS + 10)
		});

		expect(long.summary).toHaveLength(UPDATE_SESSION_SUMMARY_MAX_CHARS);
		expect(parseUpdateSessionParams({ summary: ' ' }).summary).toBe('');
	});

	it('needs a field to change, and refuses an empty title or a pinned archive', () => {
		expect(() => parseUpdateSessionParams({ conv_id: 'c1' })).toThrow(UpdateSessionError);
		expect(() => parseUpdateSessionParams({ title: ' ' })).toThrow(UpdateSessionError);
		expect(() => parseUpdateSessionParams({ archived: true, pinned: true })).toThrow(
			UpdateSessionError
		);
	});
});

describe('update_session: execution', () => {
	let saved: DatabaseSession[] = [];

	beforeEach(() => {
		saved = conversationsStore.conversations;
		conversationsStore.conversations = [SESSION];
	});

	afterEach(() => {
		conversationsStore.conversations = saved;
		vi.restoreAllMocks();
	});

	it('sets the current session summary and title', async () => {
		const summary = vi.spyOn(conversationsStore, 'setSessionSummary').mockResolvedValue();
		const title = vi.spyOn(conversationsStore, 'updateConversationName').mockResolvedValue();
		const result = await UpdateSessionService.executeTool(
			{ summary: 'Rows show the summary', title: 'Sidebar' },
			SESSION.id
		);

		expect(result.isError).toBe(false);
		expect(summary).toHaveBeenCalledWith(SESSION.id, 'Rows show the summary');
		expect(title).toHaveBeenCalledWith(SESSION.id, 'Sidebar');
	});

	it('answers with an error for an unknown session or no session at all', async () => {
		expect(
			(await UpdateSessionService.executeTool({ conv_id: 'gone', summary: 'x' })).isError
		).toBe(true);
		expect((await UpdateSessionService.executeTool({ summary: 'x' })).isError).toBe(true);
	});
});

describe('update_session: system prompt', () => {
	const tools = [buildUpdateSessionToolDefinition()];
	const user = { content: 'Hi', role: MessageRole.USER };

	it('adds the summary duty after the system prompt, or as one', () => {
		const [system] = withSessionSummaryInstruction(
			[{ content: 'Be brief.', role: MessageRole.SYSTEM }, user],
			tools
		);

		expect(system.content).toBe(`Be brief.\n\n${UPDATE_SESSION_SYSTEM_INSTRUCTION}`);
		expect(withSessionSummaryInstruction([user], tools)[0]).toEqual({
			content: UPDATE_SESSION_SYSTEM_INSTRUCTION,
			role: MessageRole.SYSTEM
		});
	});

	it('leaves the messages alone when the turn does not offer update_session', () => {
		const messages = [user];

		expect(withSessionSummaryInstruction(messages, [])).toBe(messages);
	});
});
