/** Parameter parsing of the update_session browser tool. No store or database access. */

import {
	GROUP_NAME_MAX_LENGTH,
	UPDATE_SESSION_ID_MAX_CHARS,
	UPDATE_SESSION_SUMMARY_MAX_CHARS,
	UPDATE_SESSION_TITLE_MAX_CHARS,
	UPDATE_SESSION_WHITESPACE_REGEX
} from '#lib/constants/index.ts';

export class UpdateSessionError extends Error {
	constructor(message: string) {
		super(message);
		this.name = 'UpdateSessionError';
	}
}

export interface UpdateSessionParams {
	archived?: boolean;
	convId?: string;
	/** Group name, empty to leave the group */
	group?: string;
	pinned?: boolean;
	/** Empty clears the summary */
	summary?: string;
	title?: string;
}

/** A one-line text field: folded to one line, cut to its maximum; empty only where allowed. */
function line(
	value: unknown,
	name: string,
	maxChars: number,
	allowEmpty = false
): string | undefined {
	if (value === undefined || value === null) return undefined;

	if (typeof value !== 'string') throw new UpdateSessionError(`${name} must be a string`);

	const folded = value.replace(UPDATE_SESSION_WHITESPACE_REGEX, ' ').trim();

	if (!folded && !allowEmpty) throw new UpdateSessionError(`${name} must not be empty`);

	return folded.slice(0, maxChars);
}

function flag(value: unknown, name: string): boolean | undefined {
	if (value === undefined || value === null) return undefined;

	if (typeof value !== 'boolean') throw new UpdateSessionError(`${name} must be true or false`);

	return value;
}

export function parseUpdateSessionParams(raw: Record<string, unknown>): UpdateSessionParams {
	const params: UpdateSessionParams = {
		archived: flag(raw.archived, 'archived'),
		convId: line(raw.conv_id, 'conv_id', UPDATE_SESSION_ID_MAX_CHARS),
		group: line(raw.group, 'group', GROUP_NAME_MAX_LENGTH, true),
		pinned: flag(raw.pinned, 'pinned'),
		summary: line(raw.summary, 'summary', UPDATE_SESSION_SUMMARY_MAX_CHARS, true),
		title: line(raw.title, 'title', UPDATE_SESSION_TITLE_MAX_CHARS)
	};
	const changes = [params.archived, params.group, params.pinned, params.summary, params.title];

	if (changes.every((value) => value === undefined)) {
		throw new UpdateSessionError('give at least one of title, summary, group, pinned, archived');
	}

	if (params.archived && params.pinned) {
		throw new UpdateSessionError('a session cannot be both pinned and archived');
	}

	if (params.group && (params.archived || params.pinned)) {
		throw new UpdateSessionError('a session in a group cannot be pinned or archived');
	}

	return params;
}
