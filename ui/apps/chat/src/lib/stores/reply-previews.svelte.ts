/**
 * replyPreviewsStore - The Beginning of Each Session's Last Reply
 *
 * What a sidebar row shows under its title. Read from the database for the sessions the
 * sidebar lists, and read again only for the ones whose last reply may have changed: another
 * current node, another last change, or a reply that started or ended. Nothing is persisted.
 *
 * The session on screen has its messages in memory, so its row reads them instead (see
 * `lastReplyPreview`) and follows a reply as it streams.
 */
import { DatabaseService } from '#lib/services/database.service.ts';
import type { DatabaseSession } from '#lib/types/index.ts';
import { toReplyPreview } from '#lib/utils/index.ts';
import { SvelteMap } from 'svelte/reactivity';

class ReplyPreviewsStore {
	private previews = new SvelteMap<string, string>();

	/** What each session's preview was read for, so it is read again only once that changes. */
	private readFor = new Map<string, string>();

	/** The preview of a session's last reply: empty when it has none, undefined until read. */
	get(id: string): string | undefined {
		return this.previews.get(id);
	}

	/**
	 * Reads the previews of the sessions whose last reply may have changed since they were read.
	 * @param sessions - The sessions listed
	 * @param loadingIds - Ids of the sessions a reply is being written in
	 */
	async refresh(
		sessions: Pick<DatabaseSession, 'currNode' | 'id' | 'lastModified'>[],
		loadingIds: readonly string[]
	): Promise<void> {
		const stale = sessions.filter(({ currNode, id, lastModified }) => {
			const state = JSON.stringify([currNode, lastModified, loadingIds.includes(id)]);

			if (this.readFor.get(id) === state) return false;

			this.readFor.set(id, state);

			return true;
		});

		if (stale.length === 0) return;

		const replies = await DatabaseService.getLastReplies(stale);

		for (const { id } of stale) {
			this.previews.set(id, toReplyPreview(replies.get(id) ?? ''));
		}
	}
}

export const replyPreviewsStore = new ReplyPreviewsStore();
