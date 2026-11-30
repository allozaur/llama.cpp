/**
 * Sidebar row helpers, shared by the row itself and by the sections that list
 * the chats they hold.
 */

import { agenticStore, chatStore } from '#lib/stores/index.ts';
import type { DatabaseSession } from '#lib/types/database.js';

/** The summary line: one line under the title, and quieter than it. */
export const SIDEBAR_ROW_SUMMARY_CLASS =
	'min-w-0 flex-1 truncate text-caption leading-4 text-muted-foreground';

/**
 * The working directory as the row shows it: the folder it points at, with the
 * whole path left to the row's tooltip.
 *
 * @param cwd - The session's working directory, when it has one
 * @returns The last path segment, or '' when there is no directory
 */
export function sidebarRowCwd(cwd?: string): string {
	if (!cwd) return '';

	const segments = cwd.split(/[\\/]+/).filter(Boolean);

	return segments.at(-1) ?? cwd;
}

/**
 * Whether a section that is folded to its preview must still show this row: the
 * chat the user is in, one that is generating, one parked on a permission
 * answer, or one whose last reply is still unread. Folding a group hides its
 * history, never something the user can only reach from here.
 *
 * @param conversation - The chat the row renders
 * @param isActive - Whether that chat is the one open in this view
 */
export function sidebarRowNeedsAttention(
	conversation: DatabaseSession,
	isActive: boolean
): boolean {
	if (isActive || conversation.unread) return true;

	if (chatStore.getAllLoadingChats().includes(conversation.id)) return true;

	return Boolean(agenticStore.getPendingPermissionRequest(conversation.id));
}
