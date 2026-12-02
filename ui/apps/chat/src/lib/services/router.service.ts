/**
 * RouterService - Builds app URLs
 *
 * Resolves the route ids in ROUTES with their params into typed URLs (`#/…` with the hash
 * router). A session's page depends on its kind: `/session/<id>` for an agent session,
 * `/chat/<id>` for a chat without the agent. The kind is asked of whoever knows the sessions,
 * which registers itself at startup (the conversations store), so the service holds no state of
 * its own and imports no store.
 */

import { ROUTES } from '#lib/constants/index.ts';
import { resolve } from '$app/paths';
import type { ResolvedPathname } from '$app/types';

/** Whether the session of that id is an agent one; nothing is until the sessions are known. */
let isAgentSession: (id: string) => boolean = () => false;

export class RouterService {
	/** Lets the sessions' owner say which of them are agent sessions. */
	static registerSessionKind(lookup: (id: string) => boolean): void {
		isAgentSession = lookup;
	}

	/** The page of a session: its agent page or its chat page, as it is. */
	static session(id: string): ResolvedPathname {
		return resolve(isAgentSession(id) ? ROUTES.SESSION : ROUTES.CHAT, { id });
	}
}
