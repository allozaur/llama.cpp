/**
 * GitService - the branch of the working directory's repository
 * Reads the repository's files with the read-only file tool, so nothing runs on the server.
 */
import {
	GIT_BRANCH_REF_PREFIX,
	GIT_COMMIT_REGEX,
	GIT_DIR_NAME,
	GIT_HEAD_FILE,
	GIT_PACKED_REFS_FILE,
	GIT_ROOT_SEARCH_MAX_DEPTH,
	PATH_SEPARATOR,
	TRAILING_SLASHES_REGEX
} from '#lib/constants/index.ts';
import { BuiltInTool, ToolResponseField } from '#lib/enums/index.ts';
import { ToolsService } from '#lib/services/tools.service.ts';
import { type GitHead, parentPath, parseGitDirPointer, parseGitHead } from '#lib/utils/git-head.ts';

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
	/** Linked worktrees share branch refs with the main checkout. */
	static async branchCommit(
		repository: string,
		branch: string,
		signal?: AbortSignal
	): Promise<string | null> {
		if (!branch || branch.includes('..') || branch.includes('\\') || branch.includes('\0'))
			return null;

		const git =
			repository.replace(TRAILING_SLASHES_REGEX, '') +
			PATH_SEPARATOR +
			GIT_DIR_NAME +
			PATH_SEPARATOR;
		const ref = GIT_BRANCH_REF_PREFIX + branch;
		const loose = await readText(git + ref, signal);

		if (loose !== null) return GIT_COMMIT_REGEX.test(loose.trim()) ? loose.trim() : null;

		if (signal?.aborted) return null;

		const packed = await readText(git + GIT_PACKED_REFS_FILE, signal);

		for (const line of packed?.split('\n') ?? []) {
			const [commit, name] = line.trim().split(' ');

			if (name === ref && GIT_COMMIT_REGEX.test(commit)) return commit;
		}

		return null;
	}

	/** HEAD of the repository that holds `directory` (a folder inside it or a linked worktree); null outside a repository. */
	static async head(directory: string, signal?: AbortSignal): Promise<GitHead | null> {
		let folder = directory;

		for (let depth = 0; depth <= GIT_ROOT_SEARCH_MAX_DEPTH && folder; depth++) {
			const dotGit = folder + PATH_SEPARATOR + GIT_DIR_NAME;
			const head = await readText(dotGit + PATH_SEPARATOR + GIT_HEAD_FILE, signal);

			if (head !== null) {
				const parsed = parseGitHead(head);

				return (
					parsed && {
						...parsed,
						commit: parsed.isDetached ? head.trim() : undefined,
						repository: folder,
						root: folder
					}
				);
			}

			// a linked worktree has a `.git` file in place of the folder, naming its git directory
			const pointer = await readText(dotGit, signal);
			const gitDir = pointer === null ? null : parseGitDirPointer(pointer, folder);

			if (gitDir) {
				const linked = await readText(gitDir + PATH_SEPARATOR + GIT_HEAD_FILE, signal);
				const head = linked === null ? null : parseGitHead(linked);
				const main = gitDir.match(/^(.*)\/\.git\/worktrees\/[^/]+$/)?.[1];

				return (
					head && {
						...head,
						commit: head.isDetached ? linked?.trim() : undefined,
						isWorktree: true,
						repository: main,
						root: folder
					}
				);
			}

			if (signal?.aborted) return null;

			folder = parentPath(folder);
		}

		return null;
	}
}
