import { ENVIRONMENT_SESSIONS_LOCALSTORAGE_KEY, LOCAL_ENVIRONMENT } from '#lib/constants/index.ts';
import { SessionStatus } from '#lib/enums/index.ts';
import { ServerAgent, type SessionServer } from '#lib/services/server-agent.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { chatActivityStore } from '#lib/stores/chat/activity.svelte.ts';
import { chatSidePanelStore } from '#lib/stores/chat-side-panel.svelte.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';
import { serverSessions, sessionConversation } from '#lib/stores/server-sessions.svelte.ts';
import type { DatabaseConversation, ExportedConversation } from '#lib/types/database.js';
import { browser } from '$app/env';
import { untrack } from 'svelte';

type SessionLists = Record<string, DatabaseConversation[]>;

/** A socket that only follows the session list of an environment the chats are not on. */
interface Watch {
	client: ServerAgent;
	token?: string;
}

function read(): SessionLists {
	try {
		const stored: unknown = JSON.parse(
			localStorage.getItem(ENVIRONMENT_SESSIONS_LOCALSTORAGE_KEY) ?? '{}'
		);

		return stored && typeof stored === 'object' ? (stored as SessionLists) : {};
	} catch {
		return {};
	}
}

/** The sessions of every environment, whichever one the chats are on; one that does not answer shows what it last listed. */
class EnvironmentSessions {
	/** Whether each watched environment answered its last try; unknown before the first. */
	private answers = $state<Record<string, boolean>>({});
	/** What each environment last listed, by its address. */
	private kept = $state<SessionLists>(browser ? read() : {});
	private watches = new Map<string, Watch>();

	/** The chats' own environment as its socket has them, the others as last listed; none in the chat UI. */
	get all(): DatabaseConversation[] {
		if (!agentMode.server) return [];

		const current = serverSessions.environment;
		const live = serverSessions.connected || serverSessions.conversations.length > 0;

		return this.bases.flatMap((base) =>
			base === current && live ? serverSessions.conversations : (this.kept[base] ?? [])
		);
	}

	/** The environments there are, by address. The app's own server is one unless it says it has no agent. */
	private get bases(): string[] {
		const local = agentMode.home || serverStore.props === null ? [LOCAL_ENVIRONMENT] : [];

		return [...local, ...agentServers.environments.map((server) => server.base)];
	}

	/** The socket of the environment a session lives in; none for a chat of the tab. */
	client(id: string): ServerAgent | undefined {
		const session = this.find(id);

		// the open session may not be listed yet, e.g. right after it was made
		if (!session) return serverSessions.has(id) ? serverSessions.client : undefined;

		return (
			this.watches.get(session.environment ?? LOCAL_ENVIRONMENT)?.client ?? serverSessions.client
		);
	}

	/** A session with all its messages, asked from the environment it lives in. */
	exported(id: string): Promise<ExportedConversation | undefined> {
		const session = this.find(id);

		return session ? serverSessions.exported(session, this.client(id)) : Promise.resolve(undefined);
	}

	find(id: string): DatabaseConversation | undefined {
		return this.all.find((session) => session.id === id);
	}

	/** Drops what a removed environment listed. */
	forget(base: string) {
		delete this.kept[base];
	}

	has(id: string): boolean {
		return serverSessions.has(id) || this.find(id) !== undefined;
	}

	/** An environment's agent does not answer: its sessions are only read, as they were last seen. */
	isUnreachable(base: string): boolean {
		return base === serverSessions.environment
			? serverSessions.offline
			: this.answers[base] === false;
	}

	/** Follows the environments from here on. Runs once, after the saved servers are read. */
	start() {
		$effect.root(() => {
			// each environment the chats are not on gets a socket of its own
			$effect(() => {
				const current = serverSessions.environment;
				const wanted: Record<string, SessionServer> = {};

				if (agentMode.home && current !== LOCAL_ENVIRONMENT) {
					wanted[LOCAL_ENVIRONMENT] = { base: LOCAL_ENVIRONMENT };
				}

				for (const { base, token } of agentServers.environments) {
					if (base !== current) wanted[base] = { base, token };
				}

				untrack(() => this.follow(wanted));
			});
			// the chats' own environment lists its sessions on the socket the chats use
			$effect(() => {
				if (!serverSessions.connected) return;

				this.kept[serverSessions.environment] = $state.snapshot(serverSessions.conversations);
			});
			$effect(() => {
				localStorage.setItem(ENVIRONMENT_SESSIONS_LOCALSTORAGE_KEY, JSON.stringify(this.kept));
			});
		});
	}

	private follow(wanted: Record<string, SessionServer>) {
		for (const [base, watch] of this.watches) {
			if (base in wanted && wanted[base].token === watch.token) continue;

			watch.client.close();
			this.watches.delete(base);
			for (const session of this.kept[base] ?? []) chatActivityStore.localEnded(session.id);
		}

		for (const [base, server] of Object.entries(wanted)) {
			if (!this.watches.has(base)) this.watches.set(base, this.watch(server));
		}
	}

	private set(base: string, sessions: DatabaseConversation[]) {
		this.kept[base] = sessions.sort((a, b) => b.lastModified - a.lastModified);
	}

	private watch(server: SessionServer): Watch {
		const { base } = server;
		const others = (id: string) => (this.kept[base] ?? []).filter((session) => session.id !== id);
		const client = new ServerAgent(
			{
				disconnected: () => {
					this.answers[base] = false;
				},
				event: () => {},
				inference: () => {},
				list: (sessions) => {
					const visible = sessions.filter((s) => !s.hidden);

					this.answers[base] = true;
					for (const previous of this.kept[base] ?? []) chatActivityStore.localEnded(previous.id);
					for (const s of visible)
						if (s.status === SessionStatus.RUNNING) chatActivityStore.markLocal(s.id);
					this.set(
						base,
						visible.map((s) => sessionConversation(s, base))
					);
				},
				remove: (id) => {
					chatActivityStore.localEnded(id);
					chatSidePanelStore.forget([id]);
					this.set(base, others(id));
				},
				update: (meta) => {
					if (meta.hidden) {
						chatActivityStore.localEnded(meta.id);
						this.set(base, others(meta.id));

						return;
					}

					if (meta.status === SessionStatus.RUNNING) chatActivityStore.markLocal(meta.id);
					else chatActivityStore.localEnded(meta.id);

					this.set(base, [sessionConversation(meta, base), ...others(meta.id)]);
				}
			},
			server
		);

		delete this.answers[base];
		void client.connect().catch(() => {});

		return { client, token: server.token };
	}
}

export const environmentSessions = new EnvironmentSessions();
