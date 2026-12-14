/**
 * PromptFilesService - Library prompts as markdown files on the machine llama-server runs on
 *
 * A page cannot reach a folder, so the files are listed, read, written and
 * removed through llama-server's tools. No state.
 */

import {
	HOME_TILDE_PREFIX,
	PROMPT_FILES_FOLDER,
	PROMPT_FILES_GLOB,
	PROMPT_FILES_LIMIT,
	PROMPT_FILES_MAX_DEPTH,
	PROMPT_FILES_MISSING_FOLDER_ERROR
} from '#lib/chat/constants/index.ts';
import { BuiltInTool, GlobSearchType, ToolResponseField } from '#lib/chat/enums/index.ts';
import { ToolsService } from '#lib/chat/services/tools.service.ts';
import type { GlobEntry } from '#lib/chat/types/index.ts';
import { joinPath } from '#lib/chat/utils/index.ts';

/** A file of the prompts folder. */
export interface PromptFile {
	name: string;
	text: string;
}

/** The tools a sync needs. Removing a file takes the shell too, asked for on its own. */
export const PROMPT_FILE_TOOLS = [
	BuiltInTool.SERVER_FILE_GLOB_SEARCH,
	BuiltInTool.SERVER_READ_FILE,
	BuiltInTool.SERVER_WRITE_FILE
] as const;

const REMOVE_DESCRIPTION = 'Remove a deleted prompt';
const SINGLE_QUOTE = "'";
/** A single quote inside a single-quoted shell word. */
const ESCAPED_SINGLE_QUOTE = `'\\''`;

function failure(result: Record<string, unknown>): string | undefined {
	return ToolResponseField.ERROR in result ? String(result[ToolResponseField.ERROR]) : undefined;
}

export class PromptFilesService {
	/**
	 * Every prompt file of the folder. A folder that is not there yet has none;
	 * any other failure throws, so that a sync never writes over files it could not read.
	 */
	static async list(): Promise<PromptFile[]> {
		const found = await ToolsService.executeToolRaw(BuiltInTool.SERVER_FILE_GLOB_SEARCH, {
			include: PROMPT_FILES_GLOB,
			limit: PROMPT_FILES_LIMIT,
			max_depth: PROMPT_FILES_MAX_DEPTH,
			path: PROMPT_FILES_FOLDER,
			type: GlobSearchType.FILE
		});
		const error = failure(found);

		if (error?.includes(PROMPT_FILES_MISSING_FOLDER_ERROR)) return [];

		if (error) throw new Error(error);

		const base = typeof found.base === 'string' ? found.base : PROMPT_FILES_FOLDER;
		const entries = Array.isArray(found.entries) ? (found.entries as GlobEntry[]) : [];

		return Promise.all(
			entries.map(async (entry): Promise<PromptFile> => {
				const read = await ToolsService.executeToolRaw(BuiltInTool.SERVER_READ_FILE, {
					path: joinPath(base, entry.path)
				});
				const readError = failure(read);

				if (readError) throw new Error(readError);

				return { name: entry.path, text: String(read[ToolResponseField.PLAIN_TEXT] ?? '') };
			})
		);
	}

	/** Removes a prompt's file; the server has no tool for it but the shell. */
	static async remove(name: string): Promise<void> {
		// the home folder is the shell's to name: a quoted `~` is not expanded
		const fromHome = joinPath(PROMPT_FILES_FOLDER.slice(HOME_TILDE_PREFIX.length), name);
		const error = failure(
			await ToolsService.executeToolRaw(BuiltInTool.SERVER_EXEC_SHELL_COMMAND, {
				command: `rm -f -- "$HOME"/${SINGLE_QUOTE}${fromHome.replaceAll(SINGLE_QUOTE, ESCAPED_SINGLE_QUOTE)}${SINGLE_QUOTE}`,
				description: REMOVE_DESCRIPTION
			})
		);

		if (error) throw new Error(error);
	}

	static async write(name: string, text: string): Promise<void> {
		const error = failure(
			await ToolsService.executeToolRaw(BuiltInTool.SERVER_WRITE_FILE, {
				content: text,
				path: joinPath(PROMPT_FILES_FOLDER, name)
			})
		);

		if (error) throw new Error(error);
	}
}
