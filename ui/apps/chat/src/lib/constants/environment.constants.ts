// The environment a conversation's tools run in, as the chat screen's side panel shows it.
export const ENVIRONMENT_PANEL_TITLE = 'Environment';
/** llama-server's own machine: the one place tools run so far. */
export const ENVIRONMENT_THIS_COMPUTER_LABEL = 'This computer';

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
