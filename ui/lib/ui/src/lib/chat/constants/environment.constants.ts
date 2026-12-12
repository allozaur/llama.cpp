// The environment a conversation's tools run in, as the chat screen's side panel shows it.
export const ENVIRONMENT_PANEL_TITLE = 'Environment';
/** llama-server's own machine: the one place tools run so far. */
export const ENVIRONMENT_THIS_COMPUTER_LABEL = 'This computer';

/** The row that counts the computer's tools that are on, and opens their switches. */
export const ENVIRONMENT_TOOLS_LABEL = 'Tools';
/** The switch for an agent working in a git worktree of its own rather than in the folder itself. */
export const ENVIRONMENT_WORKTREE_LABEL = 'Worktree';
/** What a hover over the Worktree switch says it does, in one sentence. */
export const ENVIRONMENT_WORKTREE_HINT =
	'The agent works in a git worktree of this folder, on its own branch, so its changes stay out of your checkout.';
/** What a hover over the chat's folder or its Worktree label says: where the tools really work. */
export const ENVIRONMENT_WORKTREE_TOOLTIP = (path: string): string => `Worktree: ${path}`;

// Reading a repository's branch from its files, with the read-only file tool.
export const GIT_DIR_NAME = '.git';
export const GIT_HEAD_FILE = 'HEAD';
/** What HEAD holds on a branch: the ref it follows. */
export const GIT_HEAD_BRANCH_PREFIX = 'ref: refs/heads/';
/** What a linked worktree's `.git` file holds: where its own git directory is. */
export const GIT_DIR_POINTER_PREFIX = 'gitdir: ';
/** What HEAD holds detached: the commit itself. */
export const GIT_COMMIT_REGEX = /^[0-9a-f]{40,64}$/;
export const GIT_SHORT_COMMIT_LENGTH = 7;
/** How many folders above the working directory are tried for the repository's root. */
export const GIT_ROOT_SEARCH_MAX_DEPTH = 6;

// A session's own git worktree, made when a chat starts in a folder of a repository with the
// Worktree box ticked: `.llama/worktrees/<session id>` in the repository, on a branch of its own.
/** The folder in a repository's root that holds the sessions' worktrees, ignored by git. */
export const WORKTREE_FOLDER = '.llama/worktrees';
/** What the worktree folder's own `.gitignore` says: everything in it. */
export const WORKTREE_FOLDER_GITIGNORE = '*';
/** The branches of the sessions' worktrees, apart from the user's own: the prefix, then the id. */
export const WORKTREE_BRANCH_PREFIX = 'llama/';
/** How long one git command may run (the server allows up to 60s). */
export const WORKTREE_COMMAND_TIMEOUT_S = 30;
/** The line that opens each worktree in `git worktree list --porcelain`. */
export const GIT_WORKTREE_LIST_PATH_PREFIX = 'worktree ';
/** What a toast says when a chat's worktree still holds work and is left in place. */
export const WORKTREE_KEPT_MESSAGE = (path: string): string =>
	`Worktree kept, it has uncommitted changes: ${path}`;
