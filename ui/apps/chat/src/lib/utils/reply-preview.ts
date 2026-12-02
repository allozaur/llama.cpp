import {
	REPLY_PREVIEW_MARKUP_REGEX,
	REPLY_PREVIEW_MAX_CHARS,
	REPLY_PREVIEW_SOURCE_CHARS,
	REPLY_PREVIEW_WHITESPACE_REGEX
} from '#lib/constants/index.ts';
import { MessageRole } from '#lib/enums/index.ts';
import type { DatabaseMessage } from '#lib/types/index.ts';

/** Whether a message is a reply with text: one from the model that is not thinking or tool calls alone. */
export function isReplyWithText(message: Pick<DatabaseMessage, 'content' | 'role'>): boolean {
	return message.role === MessageRole.ASSISTANT && message.content.trim() !== '';
}

/**
 * The beginning of a reply as one line of plain text, for a sidebar row.
 * @param content - The reply as written, markdown and all
 */
export function toReplyPreview(content: string): string {
	return content
		.slice(0, REPLY_PREVIEW_SOURCE_CHARS)
		.replace(REPLY_PREVIEW_MARKUP_REGEX, '')
		.replace(REPLY_PREVIEW_WHITESPACE_REGEX, ' ')
		.trim()
		.slice(0, REPLY_PREVIEW_MAX_CHARS);
}

/**
 * The preview of the last reply among a session's messages, oldest first; empty when none has text.
 * @param messages - The messages on the session's current branch
 */
export function lastReplyPreview(messages: readonly DatabaseMessage[]): string {
	const reply = messages.findLast(isReplyWithText);

	return reply ? toReplyPreview(reply.content) : '';
}
