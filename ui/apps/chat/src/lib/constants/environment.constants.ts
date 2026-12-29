export const ENVIRONMENT_PANEL_TITLE = 'Environment';

/** The row that counts the environment's tools, and opens their list. */
export const ENVIRONMENT_TOOLS_LABEL = 'Tools';
/** What says the folder is a git worktree, beside its branch, and names the switch for one. */
export const ENVIRONMENT_WORKTREE_LABEL = 'Worktree';
export const ENVIRONMENT_WORKTREE_HINT =
	'The agent works in a git worktree of this folder, on its own branch, so its changes stay out of your checkout.';
export const WORKTREE_KEPT_MESSAGE = (path: string): string =>
	`Worktree kept, it has uncommitted changes: ${path}`;
/** What a hover over the Worktree label says: where the tools really work. */
export const ENVIRONMENT_WORKTREE_TOOLTIP = (path: string): string => `Worktree: ${path}`;

/** The computer's name in the `os` field of `get_info`, which is `uname -a` style: system name, then host name. */
export const ENVIRONMENT_OS_HOST_INDEX = 1;
export const ENVIRONMENT_OS_FIELD = 'os';
export const WHITESPACE_REGEX = /\s+/;

// Reading a repository's branch from its files, with the read-only file tool.
export const GIT_DIR_NAME = '.git';
export const GIT_HEAD_FILE = 'HEAD';
export const GIT_PACKED_REFS_FILE = 'packed-refs';
export const GIT_BRANCH_REF_PREFIX = 'refs/heads/';
/** What HEAD holds on a branch: the ref it follows. */
export const GIT_HEAD_BRANCH_PREFIX = `ref: ${GIT_BRANCH_REF_PREFIX}`;
/** What a linked worktree's `.git` file holds: where its own git directory is. */
export const GIT_DIR_POINTER_PREFIX = 'gitdir: ';
/** What HEAD holds detached: the commit itself. */
export const GIT_COMMIT_REGEX = /^[0-9a-f]{40,64}$/;
export const GIT_SHORT_COMMIT_LENGTH = 7;
/** How many folders above the working directory are tried for the repository's root. */
export const GIT_ROOT_SEARCH_MAX_DEPTH = 6;

/** What a session of an environment that does not answer says in place of the message field. */
export const ENVIRONMENT_UNREACHABLE_NOTICE = (name: string): string =>
	`${name} does not answer. This session is read-only until it is back.`;
/** The address of the app's own server among the environments: it has none of its own. */
export const LOCAL_ENVIRONMENT = '';

/** Beside the environment's name while its socket is down. */
export const ENVIRONMENT_OFFLINE_LABEL = 'Offline, reconnecting...';

/** How long a socket is down before the card says so: a reconnect that takes less shows nothing. */
export const ENVIRONMENT_OFFLINE_DELAY_MS = 800;
