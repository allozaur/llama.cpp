/**
 * The pure half of a conversation's git worktree: where it goes, what its branch is called, how
 * a command line quotes a path, and how git lists the worktrees it knows. The service that runs
 * git builds on these.
 */
import {
	GIT_WORKTREE_LIST_PATH_PREFIX,
	PATH_SEPARATOR,
	TRAILING_SLASHES_REGEX,
	WORKTREE_BRANCH_PREFIX,
	WORKTREE_FOLDER,
	WORKTREE_FOLDER_GITIGNORE
} from '#lib/chat/constants/index.ts';

/** Single-quotes a value for a POSIX shell, so a path with spaces or quotes stays one word. */
export function shellQuote(value: string): string {
	return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** The branch a session's worktree is on, named by the session's whole id. */
export function worktreeBranch(sessionId: string): string {
	return `${WORKTREE_BRANCH_PREFIX}${sessionId}`;
}

/** The branch of a session's worktree, by its path: a fork works in its parent's, named by it. */
export function worktreeBranchOf(worktree: string): string {
	return worktreeBranch(
		worktree.replace(TRAILING_SLASHES_REGEX, '').split(PATH_SEPARATOR).at(-1) ?? ''
	);
}

/** The folder that holds a repository's chat worktrees. */
export function worktreeFolder(repoRoot: string): string {
	return `${repoRoot.replace(TRAILING_SLASHES_REGEX, '')}/${WORKTREE_FOLDER}`;
}

/** Where a session's worktree goes in the repository: a folder named by its whole id. */
export function worktreePath(repoRoot: string, sessionId: string): string {
	return `${worktreeFolder(repoRoot)}/${sessionId}`;
}

/**
 * One shell script that gives a session its worktree, so making it costs a single call to the
 * server: it finds the repository holding `directory`, and unless git already lists the session's
 * worktree, makes the ignored folder and adds the worktree on a new branch from HEAD (or on that
 * branch, left from an earlier worktree of the session). It prints the worktree's path, and fails
 * outside a repository or when git does.
 */
export function worktreeCreateScript(directory: string, sessionId: string): string {
	const branch = shellQuote(worktreeBranch(sessionId));
	const folder = `"$root"/${shellQuote(WORKTREE_FOLDER)}`;
	const path = `${folder}/${shellQuote(sessionId)}`;

	return [
		`root=$(git -C ${shellQuote(directory)} rev-parse --show-toplevel) || exit 1`,
		`if ! git -C "$root" worktree list --porcelain | grep -qxF "${GIT_WORKTREE_LIST_PATH_PREFIX}$root/${WORKTREE_FOLDER}/${sessionId}"; then`,
		`mkdir -p ${folder} && printf '%s\n' ${shellQuote(WORKTREE_FOLDER_GITIGNORE)} > ${folder}/.gitignore || exit 1`,
		`git -C "$root" worktree add -q ${path} -b ${branch} HEAD 2>/dev/null || git -C "$root" worktree add -q ${path} ${branch} || exit 1`,
		'fi',
		`printf '%s\n' ${path}`
	].join('\n');
}

/**
 * Where a folder of a repository is in that repository's worktree: the worktree is of the whole
 * repository, so a folder under its root is the same path under the worktree's. The worktree
 * itself for the root, or for a path it can't place.
 */
export function folderInWorktree(folder: string, worktree: string): string {
	const marker = `${PATH_SEPARATOR}${WORKTREE_FOLDER}${PATH_SEPARATOR}`;
	const at = worktree.lastIndexOf(marker);

	if (at < 0) return worktree;

	const root = worktree.slice(0, at);

	return folder.startsWith(root + PATH_SEPARATOR) ? worktree + folder.slice(root.length) : worktree;
}

/** The worktrees `git worktree list --porcelain` names, the main checkout first, each once. */
export function parseWorktreeList(porcelain: string): string[] {
	const paths: string[] = [];

	for (const line of porcelain.split('\n')) {
		if (!line.startsWith(GIT_WORKTREE_LIST_PATH_PREFIX)) continue;

		const path = line.slice(GIT_WORKTREE_LIST_PATH_PREFIX.length).trim();

		if (path && !paths.includes(path)) paths.push(path);
	}

	return paths;
}
