import { folderInWorktree, worktreeBranchOf } from './git-worktree';
import {
	CWD_CHANGED_PREFIX,
	CWD_CLEARED_TEXT,
	CWD_LINK_REGEX,
	CWD_WORKTREE_OF,
	CWD_WORKTREE_ON_BRANCH,
	CWD_WORKTREE_REGEX,
	CWD_WORKTREE_SUFFIX,
	FILE_URI_PREFIX,
	FOLDERS_CHANGED_PREFIX,
	FOLDERS_COMMANDS_RUN_IN,
	FOLDERS_LINE_PREFIX,
	FOLDERS_REACH_OTHERS,
	FOLDERS_WORKTREE_AT,
	FOLDERS_WORKTREE_END,
	FOLDERS_WORKTREE_ON_BRANCH,
	FOLDERS_WORKTREE_REGEX,
	FOLDERS_WORKTREES_SUFFIX,
	HOME_TILDE,
	HOME_TILDE_PREFIX,
	PATH_SEPARATOR,
	TRAILING_SLASHES_REGEX
} from '#lib/chat/constants/index.ts';

/** `~` or a path under it, as typed or as a search from `~` returns it. */
function isTildePath(path: string): boolean {
	return path === HOME_TILDE || path.startsWith(HOME_TILDE_PREFIX);
}

export function lastPathSegment(p: string): string {
	const trimmed = p.replace(TRAILING_SLASHES_REGEX, '');
	const idx = trimmed.lastIndexOf(PATH_SEPARATOR);

	return idx === -1 ? trimmed : trimmed.slice(idx + 1);
}

// `~/...` under `home` (a path already written from `~` stays as it is); falls back to the
// basename when home is unknown or the path is outside it.
export function abbreviateWorkingDir(
	path: string | null | undefined,
	home: string | null | undefined
): string {
	if (!path) return '';

	if (isTildePath(path)) return path;

	if (!home) return lastPathSegment(path);

	if (path === home) return HOME_TILDE;

	if (path.startsWith(home + PATH_SEPARATOR))
		return HOME_TILDE_PREFIX + path.slice(home.length + 1);

	return lastPathSegment(path);
}

// Unlike abbreviateWorkingDir, paths outside `home` are returned
// unchanged - used where the full path matters.
export function abbreviateHome(path: string, home: string | null | undefined): string {
	if (isTildePath(path)) return path;

	if (!home) return path;

	if (path === home) return HOME_TILDE;

	if (path.startsWith(home + PATH_SEPARATOR))
		return HOME_TILDE_PREFIX + path.slice(home.length + 1);

	return path;
}

export { CWD_CHANGED_PREFIX, CWD_CLEARED_TEXT } from '#lib/chat/constants/index.ts';

export interface CwdMessageInfo {
	// absolute server-side path, null when the cwd was cleared
	path: string | null;
	// display form shown in the UI (e.g. ~/Documents)
	display: string;
	// the repository the path is a worktree of, and its branch, when the session works in one
	worktreeOf?: { branch: string; display: string; path: string };
}

/**
 * Format a synthetic cwd-change message. The path travels as
 * `[file:///abs/path](display)` so both the absolute and short form are
 * visible to the model and parseable back by the UI.
 */
export function formatCwdMessage(
	cwd: string,
	home: string | null,
	worktreeOf?: { branch: string; repo: string }
): string {
	const display = abbreviateWorkingDir(cwd, home);
	const set = `${CWD_CHANGED_PREFIX}[${FILE_URI_PREFIX}${cwd}](${display}).`;

	if (!worktreeOf) return set;

	const repo = `[${FILE_URI_PREFIX}${worktreeOf.repo}](${abbreviateWorkingDir(worktreeOf.repo, home)})`;

	return `${set}${CWD_WORKTREE_OF}${repo}${CWD_WORKTREE_ON_BRANCH}${worktreeOf.branch}${CWD_WORKTREE_SUFFIX}`;
}

/**
 * Parse a synthetic cwd message back into its parts. The caller must
 * already know the message is synthetic (via the persisted `isSynthetic`
 * flag); this only extracts the path.
 */
export function parseCwdMessage(content: string): CwdMessageInfo | null {
	const trimmed = content.trim();

	if (trimmed === CWD_CLEARED_TEXT) {
		return { display: '', path: null };
	}

	if (trimmed.startsWith(CWD_CHANGED_PREFIX)) {
		const rest = trimmed.slice(CWD_CHANGED_PREFIX.length);
		// not anchored to the end: guidance may follow the link
		const link = rest.match(CWD_LINK_REGEX);

		if (link) {
			const worktree = rest.match(CWD_WORKTREE_REGEX);

			return {
				display: link[2],
				path: link[1],
				...(worktree && {
					worktreeOf: { branch: worktree[3], display: worktree[2], path: worktree[1] }
				})
			};
		}

		return { display: rest, path: rest };
	}

	return null;
}

/** A folder a session works in, and the worktree its tools work in there when it has one. */
export interface SessionFolder {
	folder: string;
	worktree?: string;
}

/** A folder of a message for more than one: the folder, and its copy in a worktree if it has one. */
export interface FolderMessageInfo {
	path: string;
	display: string;
	worktree?: { branch: string; display: string; path: string };
}

const fileLink = (path: string, home: string | null): string =>
	`[${FILE_URI_PREFIX}${path}](${abbreviateWorkingDir(path, home)})`;

/**
 * The synthetic message for a session's folders: the cleared text for none, the one-folder message
 * for one (the worktree it works in first, as before), and for more a line per folder, each with
 * its copy in a worktree when it has one, then where the commands run.
 * @param folders - The session's folders, the one its commands run in first
 */
export function formatFoldersMessage(folders: SessionFolder[], home: string | null): string {
	if (folders.length === 0) return CWD_CLEARED_TEXT;

	if (folders.length === 1) {
		const [{ folder, worktree }] = folders;

		return formatCwdMessage(
			worktree ?? folder,
			home,
			worktree ? { branch: worktreeBranchOf(worktree), repo: folder } : undefined
		);
	}

	const lines = folders.map(({ folder, worktree }) => {
		const line = `${FOLDERS_LINE_PREFIX}${fileLink(folder, home)}`;

		if (!worktree) return line;

		const copy = fileLink(folderInWorktree(folder, worktree), home);

		return `${line}${FOLDERS_WORKTREE_AT}${copy}${FOLDERS_WORKTREE_ON_BRANCH}${worktreeBranchOf(worktree)}${FOLDERS_WORKTREE_END}`;
	});
	const [first] = folders;
	const runIn = fileLink(first.worktree ?? first.folder, home);
	const worktrees = folders.some((f) => f.worktree) ? FOLDERS_WORKTREES_SUFFIX : '';

	return [
		FOLDERS_CHANGED_PREFIX,
		...lines,
		`${FOLDERS_COMMANDS_RUN_IN}${runIn}${FOLDERS_REACH_OTHERS}${worktrees}`
	].join('\n');
}

/** The folders of a message for more than one, as `formatFoldersMessage` wrote them; null for another. */
export function parseFoldersMessage(content: string): FolderMessageInfo[] | null {
	const trimmed = content.trim();

	if (!trimmed.startsWith(FOLDERS_CHANGED_PREFIX)) return null;

	const folders: FolderMessageInfo[] = [];

	for (const line of trimmed.split('\n')) {
		if (!line.startsWith(FOLDERS_LINE_PREFIX)) continue;

		const rest = line.slice(FOLDERS_LINE_PREFIX.length);
		const link = rest.match(CWD_LINK_REGEX);

		if (!link) continue;

		const worktree = rest.match(FOLDERS_WORKTREE_REGEX);

		folders.push({
			display: link[2],
			path: link[1],
			...(worktree && {
				worktree: {
					branch: worktree[3],
					display: worktree[2],
					path: worktree[1]
				}
			})
		});
	}

	return folders;
}
