/**
 * Pi's tools that llama-server has an equivalent of. The chat shows their calls as the
 * equivalent's, with its arguments, so that both read the same: a file read, a command, a diff.
 * Pi still runs its own tool, and the permission gate still names it.
 */

import { BuiltInTool } from '#lib/chat/enums/index.ts';

type Args = Record<string, unknown>;

interface PiToolEquivalent {
	/** Pi's arguments as the equivalent's. */
	args: (input: Args) => Args;
	name: BuiltInTool;
}

const command = ({ command, timeout }: Args): Args => ({ command, timeout });

/** Pi counts a read from a first line and a number of lines. */
function readRange({ limit, offset, path }: Args): Args {
	const start = typeof offset === 'number' ? offset : undefined;
	const count = typeof limit === 'number' ? limit : undefined;

	return {
		end_line: count === undefined ? undefined : (start ?? 1) + count - 1,
		path,
		start_line: start ?? (count === undefined ? undefined : 1)
	};
}

function edits({ edits, path }: Args): Args {
	return {
		edits: Array.isArray(edits)
			? edits.map(({ newText, oldText }: Args) => ({ new_text: newText, old_text: oldText }))
			: edits,
		path
	};
}

const PI_TOOL_EQUIVALENTS: Readonly<Record<string, PiToolEquivalent>> = {
	bash: { args: command, name: BuiltInTool.SERVER_EXEC_SHELL_COMMAND },
	edit: { args: edits, name: BuiltInTool.SERVER_EDIT_FILE },
	find: {
		args: ({ limit, path, pattern }) => ({ include: pattern, limit, path }),
		name: BuiltInTool.SERVER_FILE_GLOB_SEARCH
	},
	grep: {
		args: ({ context, glob, ignoreCase, literal, path, pattern }) => ({
			context_lines: context,
			ignore_case: ignoreCase,
			include: glob,
			literal,
			path,
			pattern
		}),
		name: BuiltInTool.SERVER_GREP_SEARCH
	},
	powershell: { args: command, name: BuiltInTool.SERVER_EXEC_SHELL_COMMAND },
	read: { args: readRange, name: BuiltInTool.SERVER_READ_FILE },
	write: { args: (input) => input, name: BuiltInTool.SERVER_WRITE_FILE }
};

/** The name the chat shows a Pi tool under: the equivalent's, or its own. */
export function shownToolName(name: string): string {
	return PI_TOOL_EQUIVALENTS[name]?.name ?? name;
}

/** The arguments the chat shows for a Pi tool call: the equivalent's, or its own. */
export function shownToolArgs(name: string, input: Args = {}): Args {
	return PI_TOOL_EQUIVALENTS[name]?.args(input) ?? input;
}
