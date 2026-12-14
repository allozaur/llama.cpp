/**
 * GitService - what the working directory's repository is on
 *
 * Read from the repository's own files with llama-server's read-only file tool, as the working
 * directory picker searches with the glob tool: nothing is run on the server to show a branch.
 */
import {
	GIT_DIR_NAME,
	GIT_HEAD_FILE,
	GIT_ROOT_SEARCH_MAX_DEPTH,
	PATH_SEPARATOR
} from '#lib/chat/constants/index.ts';
import { BuiltInTool, ToolResponseField } from '#lib/chat/enums/index.ts';
import { ToolsService } from '#lib/chat/services/tools.service.ts';
import {
	type GitHead,
	parentPath,
	parseGitDirPointer,
	parseGitHead
} from '#lib/chat/utils/git-head.ts';

/** A file's text through the read tool; null when it is missing, a folder or out of reach. */
async function readText(path: string, signal?: AbortSignal): Promise<string | null> {
	try {
		const result = await ToolsService.executeToolRaw(
			BuiltInTool.SERVER_READ_FILE,
			{ path },
			signal
		);
		const text = result[ToolResponseField.PLAIN_TEXT];

		return typeof text === 'string' ? text : null;
	} catch {
		return null;
	}
}

export class GitService {
	/**
	 * What HEAD points at in the repository holding `directory`, which may be a folder inside it
	 * or a linked worktree; null outside a repository.
	 */
	static async head(directory: string, signal?: AbortSignal): Promise<GitHead | null> {
		let folder = directory;

		for (let depth = 0; depth <= GIT_ROOT_SEARCH_MAX_DEPTH && folder; depth++) {
			const dotGit = folder + PATH_SEPARATOR + GIT_DIR_NAME;
			const head = await readText(dotGit + PATH_SEPARATOR + GIT_HEAD_FILE, signal);

			if (head !== null) return parseGitHead(head);

			// a linked worktree has a `.git` file in place of the folder, naming its git directory
			const pointer = await readText(dotGit, signal);
			const gitDir = pointer === null ? null : parseGitDirPointer(pointer, folder);

			if (gitDir) {
				const linked = await readText(gitDir + PATH_SEPARATOR + GIT_HEAD_FILE, signal);
				const head = linked === null ? null : parseGitHead(linked);

				return head && { ...head, isWorktree: true };
			}

			if (signal?.aborted) return null;

			folder = parentPath(folder);
		}

		return null;
	}
}
