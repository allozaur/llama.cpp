import { AttachmentType, MessageRole } from '@ggml-org/llama-ui/chat/enums/index.ts';
import { ChatService } from '@ggml-org/llama-ui/chat/services/chat.service.ts';
import type { DatabaseMessage } from '@ggml-org/llama-ui/chat/types/index.ts';
import { describe, expect, it } from 'vitest';

function systemMessage(overrides: Partial<DatabaseMessage> = {}): DatabaseMessage {
	return {
		children: [],
		content: 'Reply like a pirate.',
		convId: 'c1',
		id: 'm1',
		parent: 'root',
		role: MessageRole.SYSTEM,
		timestamp: 1000,
		type: 'text',
		...overrides
	} as DatabaseMessage;
}

describe('a system message made from a library prompt', () => {
	it('is sent as plain text, its link to the prompt adding nothing', async () => {
		const [sent] = await ChatService.normalizeMessagesForApi([
			systemMessage({
				extra: [{ name: 'Pirate voice', promptId: 'p1', type: AttachmentType.PROMPT }]
			})
		]);

		expect(sent).toEqual({ content: 'Reply like a pirate.', role: MessageRole.SYSTEM });
	});

	it('is still dropped when it has no text', async () => {
		expect(await ChatService.normalizeMessagesForApi([systemMessage({ content: ' ' })])).toEqual(
			[]
		);
	});
});
