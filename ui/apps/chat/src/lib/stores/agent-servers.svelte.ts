import {
	ACTIVE_AGENT_SERVER_LOCALSTORAGE_KEY,
	AGENT_AUTH_PATH,
	AGENT_DEVICE_TOKEN_SEPARATOR,
	AGENT_DEVICES_PATH,
	AGENT_PAIR_HASH,
	AGENT_PAIR_ROUTE_SEPARATOR,
	AGENT_REQUEST_TIMEOUT_MS,
	AGENT_SERVER_PROPS_PATH,
	AGENT_SERVER_TEXT as TEXT,
	AGENT_SERVERS_LOCALSTORAGE_KEY,
	AGENT_TOKEN_PATH,
	AGENT_WORKSPACE_LOCALSTORAGE_KEY,
	API_MODELS,
	HEADERS,
	HOME_COMPUTER_NAME_LOCALSTORAGE_KEY,
	HTTP_STATUS,
	LOCAL_SERVER_LABEL,
	LOOPBACK_HOST_REGEX
} from '#lib/constants/index.ts';
import type { ApiLlamaCppServerProps, ApiModelsListResponse } from '#lib/types/index.ts';
import { appRootPath } from '#lib/utils/app-path.ts';
import { serverIdOf, setModelServerResolver } from '#lib/utils/model-server.ts';
import { getServerBase, normalizeServerBase, serverUrl } from '#lib/utils/server-config.ts';

/** A llama-server other than the app's own: one paired by link has a token and is an environment, one added by address offers its models only. */
export interface AgentServer {
	base: string;
	name?: string;
	token?: string;
}

/** What an added server last said about itself. */
export interface AgentServerState {
	/** It offers an agent; null until it has answered. */
	agent: boolean | null;
	/** Its model list; null until it has answered, or when it could not be reached. */
	models: ApiModelsListResponse | null;
}

function read(): AgentServer[] {
	try {
		const stored: unknown = JSON.parse(
			localStorage.getItem(AGENT_SERVERS_LOCALSTORAGE_KEY) ?? '[]'
		);

		return Array.isArray(stored) ? stored.filter((server) => server?.base) : [];
	} catch {
		return [];
	}
}

class AgentServers {
	activeBase = $state('');
	/** The dialog that adds a server is open. */
	adding = $state(false);
	/** The page comes from another computer, e.g. a phone opened the agent there: its own server is remote here. */
	readonly homeIsRemote =
		typeof location !== 'undefined' && !LOOPBACK_HOST_REGEX.test(location.hostname);
	/** The name the computer of the app's own server gives itself; empty until it has answered. */
	homeName = $state('');
	list = $state<AgentServer[]>([]);
	/** Said once the app is on screen: what happened to the chosen server while it started. */
	notice = $state('');
	/** The address of the environment the user is asked to confirm the removal of. */
	removing = $state<string | null>(null);

	// Published by the paired desktop. Never put these in the local server or model lists.
	shared = $state<AgentServer[]>([]);

	states = $state<Record<string, AgentServerState>>({});

	/** The app's own server, as `config.json` names it. */
	private home = '';

	private sharing = false;

	/** The added server whose agent the chats run on; none for the app's own. */
	get active(): AgentServer | undefined {
		return this.environments.find((server) => server.base === this.activeBase);
	}

	/** Network address (host:port) of the active agent's host computer. */
	get activeHostAddress(): string {
		if (this.active) return this.host(this.active.base);

		return typeof location !== 'undefined' ? location.host : '';
	}

	/** Human-readable name of the active agent's host computer. */
	get activeHostName(): string {
		return this.active ? this.label(this.active) : this.homeLabel;
	}

	/** The added servers that are paired: each one's agent is an environment. */
	get environments(): AgentServer[] {
		return [
			...this.shared,
			...this.list.filter((server) => server.token && !this.isShared(server.base))
		];
	}

	/** What the app's own server is called: Local on its computer, else that computer's name. */
	get homeLabel(): string {
		return this.homeIsRemote ? this.homeName || location.hostname : LOCAL_SERVER_LABEL;
	}

	/** True when the active agent runs on another computer (opened over the network or switched to an added remote environment). */
	get isRemoteClient(): boolean {
		return this.homeIsRemote || !!this.active;
	}

	/** How a request reaches the agent: the app's own server knows its cookie, an added one takes the token. */
	get requestInit(): RequestInit {
		const token = this.active?.token;

		return token
			? { credentials: 'omit', headers: { [HEADERS.AUTHORIZATION]: `${HEADERS.BEARER}${token}` } }
			: { credentials: 'include' };
	}

	/** Picks the server whose agent the chats run on, or with null the app's own. Models stay where they are. */
	activate(base: string | null) {
		this.activeBase = base ?? '';

		if (base) localStorage.setItem(ACTIVE_AGENT_SERVER_LOCALSTORAGE_KEY, base);
		else localStorage.removeItem(ACTIVE_AGENT_SERVER_LOCALSTORAGE_KEY);
	}

	/** Saves a server by its address alone: its models are listed, its agent is not used. */
	async add(address: string): Promise<AgentServer> {
		const base = normalizeServerBase(address);

		if (!base) throw new Error(TEXT.NOT_AN_ADDRESS);

		if (base === (this.home || window.location.origin)) throw new Error(TEXT.THIS_SERVER);

		if (!(await this.refresh(base))) throw new Error(TEXT.UNREACHABLE);

		const known = this.list.find((server) => server.base === base);
		const server: AgentServer = { ...known, base };

		this.save(server);

		return server;
	}

	/** The URL of an agent path (`/agent/ws`) on the server whose agent the chats run on. */
	agentUrl(path: string): string {
		const base = this.active?.base;

		return base && !this.isShared(base) ? `${base}${path}` : serverUrl(path);
	}

	/** Runs once before the app starts, after `config.json` is read. */
	apply() {
		this.home = getServerBase();
		this.list = read();
		this.activeBase = localStorage.getItem(ACTIVE_AGENT_SERVER_LOCALSTORAGE_KEY) ?? '';
		this.homeName = localStorage.getItem(HOME_COMPUTER_NAME_LOCALSTORAGE_KEY) ?? '';
		setModelServerResolver((id) => this.list.find((server) => this.id(server) === id)?.base);
	}

	/** Finds an added server by the id its models carry. */
	byId(id: string): AgentServer | undefined {
		return id ? this.list.find((server) => this.id(server) === id) : undefined;
	}

	/** The name of an environment's computer: the app's own server has no address. */
	computerName(base: string): string {
		return base
			? (this.environments.find((server) => server.base === base)?.name ?? '')
			: this.homeName;
	}

	host(base: string): string {
		return new URL(base).host;
	}

	/** The id the models of a server carry in their names. */
	id(server: AgentServer): string {
		return serverIdOf(server.base);
	}

	isShared(base: string) {
		return !!base && this.shared.some((entry) => entry.base === base);
	}

	/** Keeps the token of a new pairing with the active server. */
	keep(token: unknown) {
		const active = this.active;

		if (active && typeof token === 'string' && token) this.save({ ...active, token });
	}

	/** What an environment is called: the name of its computer, else its address. */
	label(server: AgentServer): string {
		return server.name || this.host(server.base);
	}

	/** Keeps the name the computer of an environment gives itself. */
	name(base: string, name: string) {
		if (!name) return;

		if (!base) {
			this.homeName = name;
			localStorage.setItem(HOME_COMPUTER_NAME_LOCALSTORAGE_KEY, name);

			return;
		}

		const server = this.list.find((added) => added.base === base);

		if (server && name && server.name !== name) this.save({ ...server, name });
	}

	/** What the environment at an address is called; the app's own server has no address. */
	nameOf(base: string): string {
		const added = this.environments.find((server) => server.base === base);

		return added ? this.label(added) : this.homeLabel;
	}

	/** Saves a server: a pairing link is traded for a token and makes it an environment, an address alone adds its models only. */
	async pair(link: string): Promise<AgentServer> {
		const hashAt = link.indexOf(AGENT_PAIR_HASH);

		if (hashAt < 0) return this.add(link);

		const base = normalizeServerBase(appRootPath(link.slice(0, hashAt)));
		const code = link
			.slice(hashAt + AGENT_PAIR_HASH.length)
			.split(AGENT_PAIR_ROUTE_SEPARATOR)[0]
			.trim();

		if (!base || !code) throw new Error(TEXT.NOT_A_LINK);

		if (base === (this.home || window.location.origin)) throw new Error(TEXT.THIS_SERVER);

		let response: Response;

		try {
			response = await fetch(`${base}${AGENT_AUTH_PATH}`, {
				body: code,
				credentials: 'omit',
				method: 'POST',
				signal: AbortSignal.timeout(AGENT_REQUEST_TIMEOUT_MS)
			});
		} catch {
			throw new Error(TEXT.UNREACHABLE);
		}

		if (response.status === HTTP_STATUS.UNAUTHORIZED) throw new Error(TEXT.INVALID_CODE);

		if (!response.ok) throw new Error(TEXT.REFUSED);

		const { token } = await response.json();

		if (typeof token !== 'string' || !token) throw new Error(TEXT.NO_TOKEN);

		const known = this.list.find((server) => server.base === base);
		const server: AgentServer = { ...known, base, token };

		this.save(server);
		void this.refresh(base);

		return server;
	}

	/** Asks a server for its models and whether it offers an agent. False when it cannot be reached. */
	async refresh(base: string): Promise<boolean> {
		const get = async <T>(path: string): Promise<T | null> => {
			try {
				const response = await fetch(`${base}${path}`, {
					credentials: 'omit',
					signal: AbortSignal.timeout(AGENT_REQUEST_TIMEOUT_MS)
				});

				return response.ok ? ((await response.json()) as T) : null;
			} catch {
				return null;
			}
		};
		const [models, props] = await Promise.all([
			get<ApiModelsListResponse>(API_MODELS.LIST),
			get<ApiLlamaCppServerProps>(AGENT_SERVER_PROPS_PATH)
		]);

		this.states[base] = {
			agent: props ? props.agent_enabled === true : (this.states[base]?.agent ?? null),
			models
		};

		return models !== null;
	}

	async refreshAll(): Promise<void> {
		await Promise.all(this.list.map((server) => this.refresh(server.base)));
	}

	/** Forgets a server. A paired one is asked first to revoke this browser's token, as far as it answers. */
	remove(base: string) {
		const token = this.list.find((server) => server.base === base)?.token;

		if (token) {
			const device = token.split(AGENT_DEVICE_TOKEN_SEPARATOR)[0];

			void fetch(`${base}${AGENT_DEVICES_PATH}/${encodeURIComponent(device)}`, {
				credentials: 'omit',
				headers: { [HEADERS.AUTHORIZATION]: `${HEADERS.BEARER}${token}` },
				method: 'DELETE',
				signal: AbortSignal.timeout(AGENT_REQUEST_TIMEOUT_MS)
			}).catch(() => {});
		}

		if (this.activeBase === base) this.activate(null);

		this.list = this.list.filter((server) => server.base !== base);
		delete this.states[base];
		this.write();
	}

	async restoreWorkspace() {
		if (this.homeIsRemote || !localStorage.getItem(AGENT_WORKSPACE_LOCALSTORAGE_KEY)) return;

		try {
			await this.workspace('sync');
		} catch {
			/* Older hosts only support individual sessions. */
		}
	}

	async workspace(mode: 'pair' | 'sync') {
		const endpoint = new URL(serverUrl(AGENT_TOKEN_PATH), location.href);

		if (
			this.homeIsRemote ||
			!LOOPBACK_HOST_REGEX.test(endpoint.hostname) ||
			endpoint.origin !== location.origin
		)
			throw new Error('Open Remote Access on the host computer.');

		endpoint.searchParams.set('workspace', mode);
		const response = await fetch(endpoint, {
			body: JSON.stringify(this.list.filter((server) => server.token)),
			credentials: 'same-origin',
			method: 'POST',
			redirect: 'error',
			signal: AbortSignal.timeout(AGENT_REQUEST_TIMEOUT_MS)
		});

		if (!response.ok) throw new Error('Pair with the local agent before sharing its workspace.');

		const data = await response.json();

		if (!data.workspace) throw new Error('Update the local agent to share environments.');

		this.sharing = true;
		localStorage.setItem(AGENT_WORKSPACE_LOCALSTORAGE_KEY, '1');

		return data;
	}

	private save(server: AgentServer) {
		this.list = [...this.list.filter(({ base }) => base !== server.base), server];
		this.write();
	}

	private write() {
		localStorage.setItem(AGENT_SERVERS_LOCALSTORAGE_KEY, JSON.stringify(this.list));

		if (this.sharing) void this.workspace('sync').catch(() => {});
	}
}

export const agentServers = new AgentServers();
