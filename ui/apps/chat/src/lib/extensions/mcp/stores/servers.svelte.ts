/**
 * McpServerConnections - the lifecycle of each saved MCP server
 *
 * One state per server: idle, connecting, connected (holding its live
 * connection and what it offers) or failed. Every way into a connection goes
 * through here: the first check of a saved server, a flow, a sign-in, an
 * expired session, a dropped connection coming back. So a server's card and
 * its tools always come from the same connection. Created and owned by
 * mcpStore.
 *
 * Every connect, drop, removal and shutdown claims the server anew; an attempt
 * started under an older claim gives way, closing what it opened.
 */

import {
	type ClientCapabilities,
	type ListChangedHandlers,
	type MCPConnection,
	type MCPConnectionLog,
	MCPConnectionPhase,
	MCPLogLevel,
	type MCPServerConfig,
	type ServerCapabilities
} from '@ggml-org/llama-mcp';
import { MCPService, reconnectWithBackoff } from '#lib/extensions/mcp/client.ts';
import { McpConnectMode, McpServerStatus } from '#lib/extensions/mcp/enums.ts';
import type {
	MCPCapabilitiesInfo,
	McpConnectedServerState,
	McpServerState
} from '#lib/extensions/mcp/types.ts';
import { mcpServerInfoOf } from '#lib/extensions/mcp/utils.ts';

/** How many servers are connected at once when many are asked for together. */
const CONNECT_BATCH_SIZE = 5;
const IDLE: McpServerState = { status: McpServerStatus.IDLE };

// module-level so the timestamp is not flagged as reactive state by prefer-svelte-reactivity
function createConnectionErrorLog(message: string): MCPConnectionLog {
	return {
		level: MCPLogLevel.ERROR,
		message: `Connection failed: ${message}`,
		phase: MCPConnectionPhase.ERROR,
		timestamp: new Date()
	};
}

function buildCapabilitiesInfo(
	serverCaps?: ServerCapabilities,
	clientCaps?: ClientCapabilities
): MCPCapabilitiesInfo {
	return {
		client: {
			elicitation: clientCaps?.elicitation
				? { form: !!clientCaps.elicitation.form, url: !!clientCaps.elicitation.url }
				: undefined,
			roots: clientCaps?.roots ? { listChanged: clientCaps.roots.listChanged } : undefined,
			sampling: !!clientCaps?.sampling,
			tasks: !!clientCaps?.tasks
		},
		server: {
			completions: !!serverCaps?.completions,
			logging: !!serverCaps?.logging,
			prompts: serverCaps?.prompts ? { listChanged: serverCaps.prompts.listChanged } : undefined,
			resources: serverCaps?.resources
				? {
						listChanged: serverCaps.resources.listChanged,
						subscribe: serverCaps.resources.subscribe
					}
				: undefined,
			tasks: !!serverCaps?.tasks,
			tools: serverCaps?.tools ? { listChanged: serverCaps.tools.listChanged } : undefined
		}
	};
}

/**
 * How many prompts and resources a server offers, for its card. A list that fails leaves its
 * count out rather than failing the connection: the tools still work without it.
 */
async function countOffers(
	connection: MCPConnection
): Promise<{ promptCount?: number; resourceCount?: number }> {
	const [prompts, resources, templates] = await Promise.all([
		connection.serverCapabilities?.prompts
			? MCPService.listPrompts(connection).catch(() => undefined)
			: undefined,
		MCPService.supportsResources(connection)
			? MCPService.listAllResources(connection).catch(() => undefined)
			: undefined,
		MCPService.supportsResources(connection)
			? MCPService.listAllResourceTemplates(connection).catch(() => [])
			: []
	]);

	return {
		promptCount: prompts?.length,
		resourceCount: resources && resources.length + templates.length
	};
}

async function closeQuietly(serverId: string, connection: MCPConnection): Promise<void> {
	await MCPService.disconnect(connection).catch((error) =>
		console.warn(`[MCPStore][${serverId}] Error disconnecting:`, error)
	);
}

export class McpServerConnections {
	private _states = $state.raw<Record<string, McpServerState>>({});
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, never read by a view
	private claims = new Map<string, number>();
	/** The config each server last connected with, and its key to compare a new one with. */
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, never read by a view
	private configs = new Map<string, { config: MCPServerConfig; key: string }>();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- bookkeeping, never read by a view
	private pending = new Map<string, { key: string; promise: Promise<void> }>();

	/** Every server's state, by id; a server never tried has none. */
	get states(): Record<string, McpServerState> {
		return this._states;
	}

	/** Close every connection and forget every server; reconnects on their way end. */
	async closeAll(): Promise<void> {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a local, read once here
		const ids = new Set([...Object.keys(this._states), ...this.claims.keys()]);

		await Promise.all([...ids].map((id) => this.forget(id)));
	}

	/**
	 * Connect a saved server and keep the connection. One already connected, or on its way,
	 * with the same config is left alone, listed again or replaced, as `mode` says; one with
	 * another config (edited, or signed in since) is replaced.
	 */
	async connect(
		serverId: string,
		config: MCPServerConfig,
		mode: McpConnectMode = McpConnectMode.ENSURE
	): Promise<void> {
		const key = JSON.stringify(config);

		if (mode !== McpConnectMode.FRESH && this.configs.get(serverId)?.key === key) {
			const pending = this.pending.get(serverId);

			if (pending?.key === key) return pending.promise;

			const state = this.get(serverId);

			if (state.status === McpServerStatus.CONNECTED) {
				if (mode === McpConnectMode.REFRESH) await this.relist(serverId, state);

				return;
			}
		}

		const promise = this.open(serverId, config, key);

		this.pending.set(serverId, { key, promise });

		try {
			await promise;
		} finally {
			if (this.pending.get(serverId)?.promise === promise) this.pending.delete(serverId);
		}
	}

	/** Connect each server not tried yet, a few at a time. */
	async connectIdle(servers: { config: MCPServerConfig; id: string }[]): Promise<void> {
		const idle = servers.filter(({ id }) => this.get(id).status === McpServerStatus.IDLE);

		for (let i = 0; i < idle.length; i += CONNECT_BATCH_SIZE) {
			await Promise.allSettled(
				idle.slice(i, i + CONNECT_BATCH_SIZE).map(({ config, id }) => this.connect(id, config))
			);
		}
	}

	/** The live connection of a connected server. */
	connection(serverId: string): MCPConnection | undefined {
		const state = this.get(serverId);

		return state.status === McpServerStatus.CONNECTED ? state.connection : undefined;
	}

	/** Mark a server as failed without trying it, e.g. one saved without a URL. */
	fail(serverId: string, message: string): void {
		const serverInfo = mcpServerInfoOf(this.get(serverId));

		this.claim(serverId);
		this.setState(serverId, { logs: [], message, serverInfo, status: McpServerStatus.ERROR });
	}

	/** Close a server's connection and forget it, e.g. once it is removed; a reconnect on its way ends. */
	async forget(serverId: string): Promise<void> {
		const connection = this.connection(serverId);

		this.claim(serverId);
		this.configs.delete(serverId);
		this.pending.delete(serverId);

		const { [serverId]: _forgotten, ...rest } = this._states;

		this._states = rest;

		if (connection) await closeQuietly(serverId, connection);
	}

	get(serverId: string): McpServerState {
		return this._states[serverId] ?? IDLE;
	}

	private claim(serverId: string): number {
		const claim = (this.claims.get(serverId) ?? 0) + 1;

		this.claims.set(serverId, claim);

		return claim;
	}

	/** Open a connection under `claim`, following its tools as they change and its drop. */
	private async dial(
		serverId: string,
		config: MCPServerConfig,
		claim: number,
		onConnecting?: (phase: MCPConnectionPhase, log: MCPConnectionLog) => void
	): Promise<MCPConnection> {
		// set once connected: phases before that are the handshake's
		let opened: MCPConnection | undefined = undefined;

		const isLive = () =>
			opened !== undefined && this.holds(serverId, claim) && this.connection(serverId) === opened;
		const listChangedHandlers: ListChangedHandlers = {
			prompts: {
				onChanged: (error) => {
					if (error) console.warn(`[MCPStore][${serverId}] Prompts list changed error:`, error);
				}
			},
			tools: {
				onChanged: (error, tools) => {
					if (error) {
						console.warn(`[MCPStore][${serverId}] Tools list changed error:`, error);

						return;
					}

					const state = this.get(serverId);

					if (isLive() && state.status === McpServerStatus.CONNECTED) {
						this.setState(serverId, { ...state, tools: tools ?? [] });
					}
				}
			}
		};

		opened = await MCPService.connect(serverId, config, {
			listChangedHandlers,
			onPhase: (phase, log) => {
				if (!this.holds(serverId, claim)) return;

				if (!opened) {
					onConnecting?.(phase, log);

					return;
				}

				if (phase === MCPConnectionPhase.DISCONNECTED && isLive()) this.dropped(serverId);
			}
		});

		return opened;
	}

	/** A connection that dropped comes back, with backoff, until it does or the server is claimed anew. */
	private dropped(serverId: string): void {
		const claim = this.claim(serverId);

		console.log(`[MCPStore][${serverId}] Connection lost, reconnecting`);
		this.setState(serverId, {
			logs: [],
			phase: MCPConnectionPhase.DISCONNECTED,
			serverInfo: mcpServerInfoOf(this.get(serverId)),
			status: McpServerStatus.CONNECTING
		});

		void reconnectWithBackoff(
			() => {
				// the config as it is now, e.g. after the server was edited
				const entry = this.configs.get(serverId);

				if (!entry) throw new Error(`No config for ${serverId}`);

				return this.dial(serverId, entry.config, claim);
			},
			{
				cancelled: () => !this.holds(serverId, claim),
				onFailure: (error) => console.warn(`[MCPStore][${serverId}] Reconnection failed:`, error)
			}
		).then((connection) => connection && this.settle(serverId, claim, connection, []));
	}

	private holds(serverId: string, claim: number): boolean {
		return this.claims.get(serverId) === claim;
	}

	private async open(serverId: string, config: MCPServerConfig, key: string): Promise<void> {
		const claim = this.claim(serverId);
		const previous = this.connection(serverId);
		const serverInfo = mcpServerInfoOf(this.get(serverId));
		const logs: MCPConnectionLog[] = [];

		let phase = MCPConnectionPhase.TRANSPORT_CREATING;

		this.configs.set(serverId, { config, key });
		this.setState(serverId, { logs: [], phase, serverInfo, status: McpServerStatus.CONNECTING });

		if (previous) await closeQuietly(serverId, previous);

		try {
			const connection = await this.dial(serverId, config, claim, (next, log) => {
				phase = next;
				logs.push(log);
				this.setState(serverId, {
					logs: [...logs],
					phase,
					serverInfo,
					status: McpServerStatus.CONNECTING
				});
			});

			await this.settle(serverId, claim, connection, logs);
		} catch (error) {
			if (!this.holds(serverId, claim)) return;

			const message = error instanceof Error ? error.message : 'Unknown error occurred';

			if (logs.at(-1)?.phase !== MCPConnectionPhase.ERROR)
				logs.push(createConnectionErrorLog(message));

			this.setState(serverId, { logs, message, phase, serverInfo, status: McpServerStatus.ERROR });
		}
	}

	/** List a connected server's tools and offers again; a connection that fails it is replaced. */
	private async relist(serverId: string, state: McpConnectedServerState): Promise<void> {
		const claim = this.claims.get(serverId);

		try {
			const [tools, offers] = await Promise.all([
				MCPService.listTools(state.connection),
				countOffers(state.connection)
			]);

			if (claim !== undefined && this.holds(serverId, claim)) {
				this.setState(serverId, { ...state, ...offers, tools });
			}
		} catch (error) {
			console.warn(`[MCPStore][${serverId}] Connection went stale, connecting afresh:`, error);

			const entry = this.configs.get(serverId);

			if (entry) await this.open(serverId, entry.config, entry.key);
		}
	}

	private setState(serverId: string, state: McpServerState): void {
		this._states = { ...this._states, [serverId]: state };
	}

	/** Make a connection opened under `claim` the server's, or close it if the server was claimed since. */
	private async settle(
		serverId: string,
		claim: number,
		connection: MCPConnection,
		logs: MCPConnectionLog[]
	): Promise<void> {
		const offers = this.holds(serverId, claim) ? await countOffers(connection) : {};

		if (!this.holds(serverId, claim)) {
			await closeQuietly(serverId, connection);

			return;
		}

		this.setState(serverId, {
			...offers,
			capabilities: buildCapabilitiesInfo(
				connection.serverCapabilities,
				connection.clientCapabilities
			),
			connection,
			logs,
			status: McpServerStatus.CONNECTED,
			tools: connection.tools
		});
	}
}
