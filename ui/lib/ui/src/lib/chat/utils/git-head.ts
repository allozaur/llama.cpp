import {
	GIT_COMMIT_REGEX,
	GIT_DIR_POINTER_PREFIX,
	GIT_HEAD_BRANCH_PREFIX,
	GIT_SHORT_COMMIT_LENGTH,
	PATH_SEPARATOR,
	TRAILING_SLASHES_REGEX
} from '#lib/chat/constants/index.ts';

/** What a repository's HEAD points at: a branch, or a commit when it is detached. */
export interface GitHead {
	isDetached: boolean;
	/** The branch's name, or the commit's short id. */
	label: string;
	/** The folder is a linked worktree of the repository, not its main checkout. */
	isWorktree?: boolean;
}

/** Reads the contents of a `HEAD` file; null when it is neither a branch ref nor a commit. */
export function parseGitHead(contents: string): GitHead | null {
	const text = contents.trim();

	if (text.startsWith(GIT_HEAD_BRANCH_PREFIX)) {
		const branch = text.slice(GIT_HEAD_BRANCH_PREFIX.length).trim();

		return branch ? { isDetached: false, label: branch } : null;
	}

	if (GIT_COMMIT_REGEX.test(text)) {
		return { isDetached: true, label: text.slice(0, GIT_SHORT_COMMIT_LENGTH) };
	}

	return null;
}

/**
 * The git directory a linked worktree's `.git` file points at, absolute; a relative pointer is
 * taken from the worktree's own folder. Null when the contents are no such pointer.
 */
export function parseGitDirPointer(contents: string, worktree: string): string | null {
	const text = contents.trim();

	if (!text.startsWith(GIT_DIR_POINTER_PREFIX)) return null;

	const gitDir = text.slice(GIT_DIR_POINTER_PREFIX.length).trim();

	if (!gitDir) return null;

	return gitDir.startsWith(PATH_SEPARATOR)
		? gitDir
		: worktree.replace(TRAILING_SLASHES_REGEX, '') + PATH_SEPARATOR + gitDir;
}

/** The folder a path sits in; empty for the root and for a bare name. */
export function parentPath(path: string): string {
	const trimmed = path.replace(TRAILING_SLASHES_REGEX, '');

	return trimmed.slice(0, Math.max(0, trimmed.lastIndexOf(PATH_SEPARATOR)));
}
