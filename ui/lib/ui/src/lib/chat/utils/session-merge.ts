/**
 * Merging two copies of a session that changed apart, e.g. in two browsers synced with the same record.
 */

import { mergeById } from './merge-by-id';
import type { DatabaseSession } from '#lib/chat/types/index.ts';

function same(a: unknown, b: unknown): boolean {
	return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The session row both copies grew from, field by field: what this copy changed since `base`,
 * the other copy's value elsewhere. Without a base, this copy's row.
 *
 * @param base - The row as both last had it, if known
 * @param local - This copy's row
 * @param remote - The other copy's row
 * @returns The merged row
 */
export function mergeSessionRows(
	base: DatabaseSession | undefined,
	local: DatabaseSession,
	remote: DatabaseSession
): DatabaseSession {
	if (!base) return local;

	const merged: Record<string, unknown> = { ...remote };
	const localRow = local as unknown as Record<string, unknown>;
	const baseRow = base as unknown as Record<string, unknown>;

	for (const key of Object.keys(localRow)) {
		if (!same(localRow[key], baseRow[key])) merged[key] = localRow[key];
	}

	return merged as unknown as DatabaseSession;
}

/**
 * Both copies' messages, this copy's where both have one, with the children of both: each copy
 * may have branched from the same message.
 *
 * @param remote - The other copy's messages
 * @param local - This copy's messages
 * @returns The merged messages
 */
export function mergeSessionMessages(
	remote: DatabaseMessage[],
	local: DatabaseMessage[]
): DatabaseMessage[] {
	const remoteById = new Map(remote.map((message) => [message.id, message]));

	return mergeById(remote, local).map((message) => {
		const other = remoteById.get(message.id);

		if (!other || same(other.children, message.children)) return message;

		return { ...message, children: [...new Set([...message.children, ...other.children])] };
	});
}
