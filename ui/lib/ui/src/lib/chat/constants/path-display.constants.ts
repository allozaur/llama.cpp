/**
 * Constants for synthetic working-directory messages.
 *
 * The synthetic cwd-change message is text the UI renders as a folder row
 * and the model sees as a turn reminder. The prefix and cleared marker keep
 * the human-readable wording; the file-link regexes parse the
 * `[file:///abs/path](display)` payload back out on the UI side.
 */

import { UrlProtocol } from '#lib/chat/enums/index.ts';

export const CWD_CHANGED_PREFIX = 'Set working directory to ';
export const CWD_CLEARED_TEXT = 'Working directory cleared';

/**
 * What follows the link when the session works in a worktree of its own, telling the model where
 * it is: whose worktree it is (a second link), on which branch, and that the repository's own
 * checkout is left alone. Parsed back by the UI, so its fixed words are kept here.
 */
export const CWD_WORKTREE_OF = ' This is a git worktree of ';
export const CWD_WORKTREE_ON_BRANCH = ', made for this session on its own branch `';
export const CWD_WORKTREE_SUFFIX =
	'`. Your commands already run in it, with no need to change directory: work and commit there, and the checkout of the repository itself stays as it is.';
/** The worktree part of the message: the repository's link, then its branch. */
export const CWD_WORKTREE_REGEX =
	/ This is a git worktree of \[file:\/\/([\s\S]*?)\]\(([\s\S]*?)\), made for this session on its own branch `([^`]+)`/;

/**
 * The message for a session in more than one folder: one `- [file://...](...)` line per folder,
 * each with its worktree part when it has one, then what to do with them.
 */
export const FOLDERS_CHANGED_PREFIX = 'Set working folders to:';
export const FOLDERS_LINE_PREFIX = '- ';
/** A folder's line in a worktree: where its copy is, and on which branch. */
export const FOLDERS_WORKTREE_AT = ': work in its copy ';
export const FOLDERS_WORKTREE_ON_BRANCH = " instead, in this session's git worktree on branch `";
export const FOLDERS_WORKTREE_END = '`.';
export const FOLDERS_WORKTREE_REGEX =
	/: work in its copy \[file:\/\/([\s\S]*?)\]\(([\s\S]*?)\) instead, in this session's git worktree on branch `([^`]+)`/;
/** The closing lines: where the commands run (a link follows), and how to reach the rest. */
export const FOLDERS_COMMANDS_RUN_IN = 'Your commands run in ';
export const FOLDERS_REACH_OTHERS = '; reach the other folders by their absolute paths.';
export const FOLDERS_WORKTREES_SUFFIX =
	' Work and commit in the worktrees: the checkouts of the repositories themselves stay as they are.';

/** The UI's words for a session working in a worktree: the folder picked, then the worktree. */
export const CWD_SET_LABEL = 'Set working directory to';
export const FOLDERS_SET_LABEL = 'Set working folders to';
export const CWD_WORKTREE_AT_LABEL = 'with worktree at';
/** What a hover over the worktree's path adds: the session's branch. */
export const CWD_WORKTREE_BRANCH_TOOLTIP = (branch: string): string => `Branch: ${branch}`;

/** Trailing separator that marks a path as a directory. */
export const DIRECTORY_PATH_SUFFIX = '/';

export const HOME_TILDE = '~';
export const HOME_TILDE_PREFIX = '~/'; // tilde plus path separator

/** Scheme prefix of the file link embedded in a synthetic cwd message. */
export const FILE_URI_PREFIX = `${UrlProtocol.FILE}//`;

/** Matches the leading `[file:///abs/path](display)` link; not anchored to the end so trailing guidance may follow. */
export const CWD_LINK_REGEX = /^\[file:\/\/([\s\S]*?)\]\(([\s\S]*?)\)/;

/** Separates the segments of a path or URI. */
export const PATH_SEPARATOR = '/';
