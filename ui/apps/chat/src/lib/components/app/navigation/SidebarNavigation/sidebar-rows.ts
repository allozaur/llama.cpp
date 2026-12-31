import { buildConversationTree, type ConversationTreeItem } from '#lib/utils/index.ts';

export const MAX_SIDEBAR_DEPTH = 4;

export const nestedSection = (id: string) => 'nested:' + id;

export function sidebarTree(conversations: DatabaseConversation[], collapsed: ReadonlySet<string>) {
	let foldedDepth = Infinity;

	return buildConversationTree(conversations).filter(({ conversation, depth }) => {
		if (depth > foldedDepth) return false;

		foldedDepth = collapsed.has(nestedSection(conversation.id)) ? depth : Infinity;

		return true;
	});
}

export function sidebarRows(
	items: ConversationTreeItem[],
	draggedId: string | null,
	limit?: number
) {
	let draggedDepth = Infinity;

	const rows = items
		.filter(({ conversation, depth }) => {
			if (depth > draggedDepth) return false;

			draggedDepth = conversation.id === draggedId ? depth : Infinity;

			return conversation.id !== draggedId;
		})
		.slice(0, limit)
		.map((item) => ({ ...item, lines: [] as number[] }));
	const previous = new Map<string, number>();

	// Carry the line through the previous sibling and all its visible descendants.
	for (const [index, { conversation, depth }] of rows.entries()) {
		const parent = conversation.parentSessionId;

		if (!parent || !depth) continue;

		const start = previous.get(parent);
		const level = Math.min(depth, MAX_SIDEBAR_DEPTH);

		if (start !== undefined) {
			for (let i = start; i < index; i++) {
				if (!rows[i].lines.includes(level)) rows[i].lines.push(level);
			}
		}

		previous.set(parent, index);
	}

	return rows;
}
