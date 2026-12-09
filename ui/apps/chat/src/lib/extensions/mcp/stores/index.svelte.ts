/**
 * mcpStore - MCP host: server connections and tool operations
 *
 * Implements the MCP "Host" role over the saved servers: their settings and
 * mcp.json entries, tool calls routed to the server that offers the tool,
 * prompts and resources. Each server's connection and what it offers live in
 * one per-server state (McpServerConnections); the OpenAI-compatible wire
 * format is built in the MCP extension's tool provider. Uses MCPService for
 * the protocol layer.
 */

import { isHuggingFaceMcpUrl } from '@ggml-org/llama-huggingface';
import {
	getMcpIconUrl,
	type GetPromptResult,
	MCPRefType,
	type MCPServerConfig,
	type MCPServerInfo
} from '@ggml-org/llama-mcp';
import { SETTINGS_KEYS } from '#lib/constants/index.ts';
import { CACHE, DEFAULT_MCP_CONFIG, MCP_SERVER_ID_PREFIX } from '#lib/constants/index.ts';
import { ColorMode, ServerToolType } from '#lib/enums/index.ts';
import { bearerTokenOf } from '#lib/extensions/mcp/bearer-token.ts';
import { mcpOAuthStorage, MCPService } from '#lib/extensions/mcp/client.ts';
import { mcpConfigFile, type McpConfigFileServer } from '#lib/extensions/mcp/config-file.svelte.ts';
import { MCP_CONFIG_NAME_FALLBACK } from '#lib/extensions/mcp/constants/index.ts';
import { McpConnectMode, McpServerStatus } from '#lib/extensions/mcp/enums.ts';
import {
	currentHuggingFaceAccountHeaders,
	refreshHuggingFaceAccount,
	signInHuggingFaceAccountWithToken,
	signOutHuggingFaceAccount
} from '#lib/extensions/mcp/hf-account.ts';
import { mcpOAuthFlow } from '#lib/extensions/mcp/oauth/flow.svelte.ts';
// direct imports between stores, not via the barrel, to avoid circular deps
import { mcpResourceStore } from '#lib/extensions/mcp/stores/resources.svelte.ts';
import { McpServerConnections } from '#lib/extensions/mcp/stores/servers.svelte.ts';
import type {
	MCPClientConfig,
	MCPPromptInfo,
	MCPResource,
	MCPResourceAttachment,
	MCPResourceContent,
	MCPResourceTemplate,
	McpServerParams,
	McpServerState,
	MCPToolCall
} from '#lib/extensions/mcp/types.ts';
import {
	getMcpServerFaviconFallback,
	getMcpServerLabel,
	mcpServerInfoOf
} from '#lib/extensions/mcp/utils.ts';
import { serverStore, settingsStore, toolsStore } from '#lib/stores/index.ts';
import type { DatabaseMessageExtraMcpResource } from '#lib/types/database.js';
import type {
	MCPServerDisplayInfo,
	MCPServerSettingsEntry,
	ToolExecutionResult
} from '#lib/types/index.ts';
import type { SettingsConfigType } from '#lib/types/settings.js';
import {
	canonicalizeServerUrl,
	parseHeadersToArray,
	parseMcpServerSettings,
	serializeHeaders,
	uuid
} from '#lib/utils/index.ts';
import { browser } from '$app/env';
import { mode } from 'mode-watcher';

/** What a server saved without a URL shows on its card. */
const NO_URL_MESSAGE = 'Please enter a server URL first.';

/** The name a probe of a server not saved yet connects under, in logs and its OAuth lookups. */
const PROBE_SERVER_NAME = 'probe';

/** The server as llama-server's mcp.json keeps it, under `name`. */
function toConfigFileServer(server: MCPServerSettingsEntry, name: string): McpConfigFileServer {
	const headers = parseHeadersToArray(server.headers ?? '');

	return {
		headers: Object.fromEntries(headers.map(({ key, value }) => [key, value])),
		name,
		url: server.url
	};
}

/** A name in mcp.json no other server there has: the server's own name, else its host. */
function configNameFor(server: MCPServerSettingsEntry, taken: Set<string>): string {
	let host = '';

	try {
		host = new URL(server.url).hostname;
	} catch {
		// an unparsable URL keeps the fallback name
	}

	const base = server.displayName?.trim() || host || MCP_CONFIG_NAME_FALLBACK;

	let name = base;

	for (let n = 2; taken.has(name); n++) name = `${base}-${n}`;

	return name;
}

/** Write a change to mcp.json; a failure leaves the server in the browser only. */
function saveToConfigFile(change: Promise<void>): void {
	change.catch((error) => console.warn('[MCP] Could not save to mcp.json:', error));
}

class MCPStore {
	private activeFlowCount = 0;
	private servers = new McpServerConnections();
	private serversCache: { raw: unknown; servers: MCPServerSettingsEntry[] } | null = null;

	get isEnabled(): boolean {
		const mcpConfig = this.buildMcpClientConfig(settingsStore.config);

		return (
			mcpConfig !== null && mcpConfig !== undefined && Object.keys(mcpConfig.servers).length > 0
		);
	}

	/**
	 * Whether MCP servers are in use: the Enable MCP setting, on any llama-server (`--agent` adds
	 * only llama-server's own tools), always on while llama-server runs MCP servers, since the
	 * server chose them. While not, none is connected and a chat has no MCP server's tools.
	 */
	get isFeatureEnabled(): boolean {
		return this.serverRunsMcp || settingsStore.config[SETTINGS_KEYS.ENABLE_MCP] !== false;
	}

	get isProxyAvailable(): boolean {
		return serverStore.props?.cors_proxy_enabled ?? false;
	}

	/** Resource state, composed here so consumers have a single MCP scope. */
	get resources() {
		return mcpResourceStore;
	}

	/** llama-server runs MCP servers of its own, from its `--mcp-servers-config`. */
	get serverRunsMcp(): boolean {
		return toolsStore.hasServerToolsOfType(ServerToolType.MCP);
	}

	acquireConnection(): void {
		this.activeFlowCount++;
	}

	addServer(
		serverData: Omit<MCPServerSettingsEntry, 'id'> & { id?: string }
	): MCPServerSettingsEntry {
		const servers = this.getServers();
		const newServer: MCPServerSettingsEntry = {
			displayName: serverData.displayName,
			enabled: serverData.enabled,
			headers: serverData.headers?.trim() || undefined,
			id: serverData.id || (uuid() ?? `server-${Date.now()}`),
			name: serverData.name,
			url: serverData.url.trim(),
			useProxy: serverData.useProxy
		};

		// kept in llama-server's mcp.json too, where the page may write it
		if (mcpConfigFile.writable) {
			const taken = new Set(mcpConfigFile.file?.servers.map((server) => server.name));

			newServer.configName = configNameFor(newServer, taken);
		}

		settingsStore.updateConfig(SETTINGS_KEYS.MCP_SERVERS, JSON.stringify([...servers, newServer]));
		this.addToConfigFile(newServer);
		signInHuggingFaceAccountWithToken(newServer);

		return newServer;
	}

	/**
	 * Add a resource as attachment to chat context.
	 * Automatically fetches content if not cached.
	 */
	async attachResource(uri: string): Promise<MCPResourceAttachment | null> {
		const resourceInfo = mcpResourceStore.findResourceByUri(uri);

		if (!resourceInfo) {
			console.error(`[MCPStore] Resource not found: ${uri}`);

			return null;
		}

		if (mcpResourceStore.isAttached(uri)) {
			return null;
		}

		const attachment = mcpResourceStore.addAttachment(resourceInfo);

		try {
			const content = await this.readResource(uri);

			if (content) {
				mcpResourceStore.updateAttachmentContent(attachment.id, content);
			} else {
				mcpResourceStore.updateAttachmentError(attachment.id, 'Failed to read resource');
			}
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);

			mcpResourceStore.updateAttachmentError(attachment.id, message);
		}

		return mcpResourceStore.getAttachment(attachment.id) ?? null;
	}

	/**
	 * Builds server configuration from a settings entry; the client picks the transport from the URL.
	 */
	buildServerConfig(
		entry: Pick<MCPServerSettingsEntry, 'headers' | 'url' | 'useProxy'>,
		connectionTimeoutMs = DEFAULT_MCP_CONFIG.connectionTimeoutMs
	): MCPServerConfig | undefined {
		if (!entry?.url) {
			return undefined;
		}

		let headers: Record<string, string> | undefined;

		if (entry.headers) {
			try {
				const parsed = JSON.parse(entry.headers);

				if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed))
					headers = parsed as Record<string, string>;
			} catch {
				console.warn('[MCP] Failed to parse custom headers JSON:', entry.headers);
			}
		}

		// a server set to use the Hugging Face account is signed in with its token, unless it was
		// given a token of its own, which wins
		const accountHeaders = bearerTokenOf(entry.headers)
			? null
			: currentHuggingFaceAccountHeaders(entry);

		if (accountHeaders) headers = { ...headers, ...accountHeaders };

		return {
			handshakeTimeoutMs: connectionTimeoutMs,
			headers,
			requestTimeoutMs: this.getRequestTimeoutMs(),
			url: entry.url,
			useProxy: entry.useProxy
		};
	}

	/**
	 * Clear all resource attachments.
	 */
	clearResourceAttachments(): void {
		mcpResourceStore.clearAttachments();
	}

	/**
	 * Convert current resource attachments to DatabaseMessageExtra[] and clear them.
	 * Called during message send to persist resources with the user message.
	 */
	consumeResourceAttachmentsAsExtras(): DatabaseMessageExtraMcpResource[] {
		const extras = mcpResourceStore.toMessageExtras();

		if (extras.length > 0) {
			mcpResourceStore.clearAttachments();
		}

		return extras;
	}

	/**
	 * Connect every saved server a flow may use, before it starts: those not tried yet or saved
	 * with another config since, and the failed ones while none is connected. Policy filtering
	 * happens at tool collection time, so switching conversation policies never reconnects.
	 */
	async ensureInitialized(): Promise<boolean> {
		if (!browser || !this.hasEnabledServers()) return false;

		const servers = this.getServers().filter((server) => server.enabled && server.url.trim());
		const retryFailed = !servers.some((server) => this.servers.connection(server.id));

		await Promise.all(
			servers
				.filter(
					(server) => retryFailed || this.getServerState(server.id).status !== McpServerStatus.ERROR
				)
				.map((server) => this.connectServer(server))
		);

		return servers.some((server) => this.servers.connection(server.id));
	}

	async executeTool(toolCall: MCPToolCall, signal?: AbortSignal): Promise<ToolExecutionResult> {
		return this.executeToolByName(
			toolCall.function.name,
			this.parseToolArguments(toolCall.function.arguments),
			signal
		);
	}

	async executeToolByName(
		toolName: string,
		args: Record<string, unknown>,
		signal?: AbortSignal
	): Promise<ToolExecutionResult> {
		const serverId = this.getToolServer(toolName);

		if (!serverId) throw new Error(`Unknown tool: ${toolName}`);

		const connection = this.servers.connection(serverId)!;

		try {
			return await MCPService.callTool(connection, { arguments: args, name: toolName }, signal);
		} catch (error) {
			const server = this.getServerById(serverId);

			if (!server || !MCPService.isSessionExpiredError(error, connection)) throw error;

			// per MCP spec 2025-11-25 the client discards the expired session and initializes anew;
			// only a connection with a session gets here, a stateless one has none to expire
			console.log(`[MCPStore][${serverId}] Session expired, reconnecting with a fresh session...`);
			await this.connectServer(server, McpConnectMode.FRESH);

			const fresh = this.servers.connection(serverId);

			if (!fresh) throw new Error(`Failed to reconnect to "${serverId}"`, { cause: error });

			return MCPService.callTool(fresh, { arguments: args, name: toolName }, signal);
		}
	}

	/**
	 * Fetch resources from all connected servers that support them.
	 * Updates mcpResourceStore with the results.
	 * @param forceRefresh - If true, bypass cache and fetch fresh data
	 */
	async fetchAllResources(forceRefresh: boolean = false): Promise<void> {
		const serversWithResources = this.getServersWithResources();

		if (serversWithResources.length === 0) {
			return;
		}

		// Check if we have cached resources and they're recent (unless force refresh)
		if (!forceRefresh) {
			const allServersCached = serversWithResources.every((serverName) => {
				const serverRes = mcpResourceStore.getServerResources(serverName);

				if (!serverRes || !serverRes.lastFetched) {
					return false;
				}

				// Cache is valid for 5 minutes
				const age = Date.now() - serverRes.lastFetched.getTime();

				return age < CACHE.DEFAULT_TTL_MS;
			});

			if (allServersCached) {
				console.log('[MCPStore] Using cached resources');

				return;
			}
		}

		mcpResourceStore.setLoading(true);

		try {
			await Promise.all(
				serversWithResources.map((serverName) => this.fetchServerResources(serverName))
			);
		} finally {
			mcpResourceStore.setLoading(false);
		}
	}
	/**
	 * Fetch resources from a specific server.
	 * Updates mcpResourceStore with the results.
	 */
	async fetchServerResources(serverName: string): Promise<void> {
		const connection = this.servers.connection(serverName);

		if (!connection) {
			console.warn(`[MCPStore] No connection found for server: ${serverName}`);

			return;
		}

		if (!MCPService.supportsResources(connection)) {
			return;
		}

		mcpResourceStore.setServerLoading(serverName, true);

		try {
			const [resources, templates] = await Promise.all([
				MCPService.listAllResources(connection),
				MCPService.listAllResourceTemplates(connection)
			]);

			// the server's MIME types, read as the ones the app knows
			mcpResourceStore.setServerResources(
				serverName,
				resources as MCPResource[],
				templates as MCPResourceTemplate[]
			);
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);

			mcpResourceStore.setServerError(serverName, message);
			console.error(`[MCPStore][${serverName}] Failed to fetch resources:`, error);
		}
	}

	async getAllPrompts(): Promise<MCPPromptInfo[]> {
		const results: MCPPromptInfo[] = [];

		for (const server of this.getServers()) {
			results.push(...(await this.getServerPrompts(server.id)));
		}

		return results;
	}

	/** Where a saved server stands: idle, connecting, connected with what it offers, or failed. */
	getServerState(serverId: string): McpServerState {
		return this.servers.get(serverId);
	}

	async getPrompt(
		serverName: string,
		promptName: string,
		args?: Record<string, string>
	): Promise<GetPromptResult> {
		const connection = this.servers.connection(serverName);

		if (!connection) throw new Error(`Server "${serverName}" not found for prompt "${promptName}"`);

		return MCPService.getPrompt(connection, promptName, args);
	}

	async getPromptCompletions(
		serverName: string,
		promptName: string,
		argumentName: string,
		argumentValue: string
	): Promise<{ values: string[]; total?: number; hasMore?: boolean } | null> {
		const connection = this.servers.connection(serverName);

		if (!connection) {
			console.warn(`[MCPStore] Server "${serverName}" is not connected`);

			return null;
		}

		if (!connection.serverCapabilities?.completions) {
			return null;
		}

		return MCPService.complete(
			connection,
			{ name: promptName, type: MCPRefType.PROMPT },
			{ name: argumentName, value: argumentValue }
		);
	}

	/**
	 * Request timeout in milliseconds, read live from the global setting
	 * so a change in Settings applies to every server immediately.
	 */
	getRequestTimeoutMs(): number {
		const seconds =
			Number(settingsStore.config.mcpRequestTimeoutSeconds) ||
			DEFAULT_MCP_CONFIG.requestTimeoutSeconds;

		return Math.round(seconds * 1000);
	}

	/**
	 * Get completions for a resource template argument.
	 * Uses the MCP Completion API with ref/resource.
	 */
	async getResourceCompletions(
		serverName: string,
		uriTemplate: string,
		argumentName: string,
		argumentValue: string
	): Promise<{ values: string[]; total?: number; hasMore?: boolean } | null> {
		const connection = this.servers.connection(serverName);

		if (!connection) {
			console.warn(`[MCPStore] Server "${serverName}" is not connected`);

			return null;
		}

		if (!connection.serverCapabilities?.completions) {
			return null;
		}

		return MCPService.complete(
			connection,
			{ type: MCPRefType.RESOURCE, uri: uriTemplate },
			{ name: argumentName, value: argumentValue }
		);
	}

	/**
	 * Get formatted resource context for chat.
	 */
	getResourceContextForChat(): string {
		return mcpResourceStore.formatAttachmentsForContext();
	}

	getServerById(serverId: string): MCPServerSettingsEntry | undefined {
		return this.getServers().find((s) => s.id === serverId);
	}

	/**
	 * Get display name for an MCP server by its ID.
	 * Falls back to the server ID if server is not found.
	 */
	getServerDisplayName(serverId: string): string {
		const server = this.getServerById(serverId);

		return server ? this.getServerLabel(server) : serverId;
	}

	/**
	 * Get icon URL for an MCP server by its ID.
	 * Returns the best icon from the MCP server's `icons` array
	 * (see MCP spec: spec.modelcontextprotocol.io).
	 * Returns null if no icon is available.
	 */
	getServerFavicon(serverId: string): string | null {
		const server = this.getServerById(serverId);

		if (!server) {
			return null;
		}

		const icons = mcpServerInfoOf(this.servers.get(serverId))?.icons;
		const mcpIconUrl = icons && getMcpIconUrl(icons, mode.current === ColorMode.DARK);

		return mcpIconUrl || getMcpServerFaviconFallback(server.url);
	}

	/**
	 * @deprecated No caller any more: the tool call rows dropped their icons.
	 * Resolve the favicon URL for an MCP server by one of its tool names.
	 * Returns `null` if no connected MCP server offers the tool,
	 * or if the owning server has no icon to show.
	 * Pair with {@link getServerFavicon} for direct server-id lookup.
	 */
	getServerFaviconForTool(toolName: string | undefined): string | null {
		const serverId = toolName ? this.getToolServer(toolName) : undefined;

		return serverId ? this.getServerFavicon(serverId) : null;
	}

	getServerLabel(server: MCPServerDisplayInfo): string {
		return getMcpServerLabel(server, this.getServers(), this.servers.states);
	}

	/** The prompts one connected server offers; empty when it offers none or is not connected. */
	async getServerPrompts(serverId: string): Promise<MCPPromptInfo[]> {
		const connection = this.servers.connection(serverId);

		if (!connection?.serverCapabilities?.prompts) return [];

		const prompts = await MCPService.listPrompts(connection);

		return prompts.map((prompt) => ({
			arguments: prompt.arguments?.map((arg) => ({
				description: arg.description,
				name: arg.name,
				required: arg.required
			})),
			description: prompt.description,
			name: prompt.name,
			serverName: serverId,
			title: prompt.title
		}));
	}

	getServers(): MCPServerSettingsEntry[] {
		const raw = settingsStore.config.mcpServers;

		// cache the parse: the config string rarely changes and getServers is
		// called from hot paths (per-tool display lookups, capability checks)
		if (this.serversCache && this.serversCache.raw === raw) {
			return this.serversCache.servers;
		}

		const servers = parseMcpServerSettings(raw);

		this.serversCache = { raw, servers };

		return servers;
	}

	/** The connected servers that offer resources. */
	getServersWithResources(): string[] {
		return this.getServers()
			.filter((server) => {
				const connection = this.servers.connection(server.id);

				return connection !== undefined && MCPService.supportsResources(connection);
			})
			.map((server) => server.id);
	}

	/**
	 * The connected server that runs a tool. Two servers offering the same name: the first saved,
	 * the one whose tool is listed (see the MCP extension's tool provider).
	 */
	getToolServer(toolName: string): string | undefined {
		return this.getServers().find((server) => {
			const state = this.servers.get(server.id);

			return (
				state.status === McpServerStatus.CONNECTED &&
				state.tools.some((tool) => tool.name === toolName)
			);
		})?.id;
	}

	hasAvailableServers(): boolean {
		if (!this.isFeatureEnabled) return false;

		return parseMcpServerSettings(settingsStore.config.mcpServers).some(
			(s) => s.enabled && s.url.trim()
		);
	}

	hasEnabledServers(): boolean {
		return Boolean(this.buildMcpClientConfig(settingsStore.config));
	}

	/**
	 * Read resource content from a server.
	 * Caches the result in mcpResourceStore.
	 */
	async readResource(uri: string): Promise<MCPResourceContent[] | null> {
		const cached = mcpResourceStore.getCachedContent(uri);

		if (cached) {
			return cached.content;
		}

		// Find which server has this resource
		const serverName = mcpResourceStore.findServerForUri(uri);

		if (!serverName) {
			console.error(`[MCPStore] No server found for resource URI: ${uri}`);

			return null;
		}

		const connection = this.servers.connection(serverName);

		if (!connection) {
			console.error(`[MCPStore] No connection found for server: ${serverName}`);

			return null;
		}

		try {
			const result = await MCPService.readResource(connection, uri);
			const contents = result.contents as MCPResourceContent[];
			const resourceInfo = mcpResourceStore.findResourceByUri(uri);

			if (resourceInfo) {
				mcpResourceStore.cacheResourceContent(resourceInfo, contents);
			}

			return contents;
		} catch (error) {
			console.error(`[MCPStore] Failed to read resource ${uri}:`, error);

			return null;
		}
	}

	/**
	 * Read a resource by an arbitrary URI (e.g., one expanded from a template).
	 * Unlike readResource(), this does not require the URI to be in the resources list.
	 */
	async readResourceByUri(serverName: string, uri: string): Promise<MCPResourceContent[] | null> {
		const connection = this.servers.connection(serverName);

		if (!connection) {
			console.error(`[MCPStore] No connection found for server: ${serverName}`);

			return null;
		}

		try {
			const result = await MCPService.readResource(connection, uri);

			return result.contents as MCPResourceContent[];
		} catch (error) {
			console.error(`[MCPStore] Failed to read resource ${uri}:`, error);

			return null;
		}
	}

	/**
	 * Release a connection reference.
	 * By default, keeps connections alive for reuse (shutdownIfUnused=false).
	 * A kept connection saves the handshake, and the session of a server that has one.
	 */
	async releaseConnection(shutdownIfUnused = false): Promise<void> {
		this.activeFlowCount = Math.max(0, this.activeFlowCount - 1);

		if (shutdownIfUnused && this.activeFlowCount === 0) {
			await this.shutdown();
		}
	}

	/**
	 * Remove a resource attachment from chat context.
	 */
	removeResourceAttachment(attachmentId: string): void {
		mcpResourceStore.removeAttachment(attachmentId);
	}

	removeServer(id: string): void {
		const servers = this.getServers();
		const removed = servers.find((s) => s.id === id);

		// its tokens go too: revoked where the authorization server allows it, then forgotten
		if (removed) {
			void mcpOAuthFlow
				.signOut({ id, url: removed.url, useProxy: removed.useProxy })
				.catch((error) => console.warn(`[MCPStore] Could not sign out of ${id}:`, error))
				.finally(() => mcpOAuthStorage.remove(id));

			// the last Hub MCP server takes the Hugging Face sign-in with it
			const isLastHubServer =
				isHuggingFaceMcpUrl(removed.url) &&
				!servers.some((s) => s.id !== id && isHuggingFaceMcpUrl(s.url));

			if (isLastHubServer) signOutHuggingFaceAccount();

			if (removed.configName && mcpConfigFile.writable) {
				saveToConfigFile(mcpConfigFile.remove(removed.configName));
			}
		}

		settingsStore.updateConfig(
			SETTINGS_KEYS.MCP_SERVERS,
			JSON.stringify(servers.filter((s) => s.id !== id))
		);
		// its connection closes and a reconnect on its way ends
		void this.servers.forget(id);
	}

	/**
	 * Connect a saved server and keep the connection: see McpServerConnections.connect for what
	 * `mode` does with one already connected.
	 */
	async connectServer(
		server: McpServerParams,
		mode: McpConnectMode = McpConnectMode.ENSURE
	): Promise<void> {
		const url = server.url.trim();

		if (!url) {
			this.servers.fail(server.id, NO_URL_MESSAGE);

			return;
		}

		// a server set to use the Hugging Face account is signed in with its token, renewed when due
		await refreshHuggingFaceAccount(server);

		return this.servers.connect(server.id, this.buildServerConfig({ ...server, url })!, mode);
	}

	/** Connect each saved server with a URL not tried yet, e.g. at startup or when one is added. */
	async connectServers(servers: McpServerParams[]): Promise<void> {
		const idle = servers.filter(
			(server) =>
				server.url.trim() && this.getServerState(server.id).status === McpServerStatus.IDLE
		);

		for (const server of idle) await refreshHuggingFaceAccount(server);

		return this.servers.connectIdle(
			idle.map((server) => ({
				config: this.buildServerConfig({ ...server, url: server.url.trim() })!,
				id: server.id
			}))
		);
	}

	/**
	 * What a server not saved yet reports about itself, e.g. its name for the add form; the
	 * connection closes right after. Undefined when it could not be reached.
	 */
	async probeServer(server: Omit<McpServerParams, 'id'>): Promise<MCPServerInfo | undefined> {
		const config = this.buildServerConfig(server);

		if (!config) return undefined;

		try {
			const connection = await MCPService.connect(PROBE_SERVER_NAME, config);

			await MCPService.disconnect(connection).catch(() => {});

			return connection.serverInfo;
		} catch {
			return undefined;
		}
	}

	/** Close every server's connection, e.g. once Enable MCP is turned off. */
	async shutdown(): Promise<void> {
		await this.servers.closeAll();
	}

	/**
	 * Subscribe to resource updates.
	 */
	async subscribeToResource(uri: string): Promise<boolean> {
		const serverName = mcpResourceStore.findServerForUri(uri);

		if (!serverName) {
			console.error(`[MCPStore] No server found for resource URI: ${uri}`);

			return false;
		}

		const connection = this.servers.connection(serverName);

		if (!connection) {
			console.error(`[MCPStore] No connection found for server: ${serverName}`);

			return false;
		}

		if (!MCPService.supportsResourceSubscriptions(connection)) {
			return false;
		}

		try {
			await MCPService.subscribeResource(connection, uri);
			mcpResourceStore.addSubscription(uri, serverName);

			return true;
		} catch (error) {
			console.error(`[MCPStore] Failed to subscribe to resource ${uri}:`, error);

			return false;
		}
	}

	/**
	 * Mirror the URL servers of llama-server's mcp.json into the list: those new here are
	 * added switched on (or a server with the same URL takes their name), changed URLs and
	 * headers follow the file, and servers gone from it go. Servers kept only in the browser
	 * move into the file, where the page may write it. Returns the servers added.
	 */
	syncConfigFile(): MCPServerSettingsEntry[] {
		const file = mcpConfigFile.file;

		if (!file) return [];

		const servers = this.getServers();
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a local, read once here
		const pending = new Map(file.servers.map((server) => [server.name, server]));
		const headersOf = (server: McpConfigFileServer, fallback?: string) =>
			server.headers
				? serializeHeaders(Object.entries(server.headers).map(([key, value]) => ({ key, value })))
				: fallback;
		const gone: string[] = [];
		const synced = servers.flatMap((server) => {
			// copies, so the cached list still tells what changed
			if (!server.configName) return [{ ...server }];

			const entry = pending.get(server.configName);

			if (!entry) {
				// no file is listed (servers given as JSON, say): nothing says this one left it
				if (!file.writable && file.servers.length === 0) return [{ ...server }];

				gone.push(server.id);

				return [];
			}

			pending.delete(server.configName);

			return [{ ...server, headers: headersOf(entry, server.headers), url: entry.url }];
		});
		const added: MCPServerSettingsEntry[] = [];

		for (const entry of pending.values()) {
			const sameUrl = synced.find(
				(server) =>
					!server.configName &&
					canonicalizeServerUrl(server.url) === canonicalizeServerUrl(entry.url)
			);

			if (sameUrl) {
				sameUrl.configName = entry.name;

				continue;
			}

			const server: MCPServerSettingsEntry = {
				configName: entry.name,
				displayName: entry.name,
				enabled: true,
				headers: headersOf(entry),
				id: uuid() ?? `${MCP_SERVER_ID_PREFIX}-${entry.name}`,
				url: entry.url
			};

			synced.push(server);
			added.push(server);
		}

		// servers kept only in the browser so far move into the file
		const moved = file.writable
			? synced.filter((server) => !server.configName && server.url.trim())
			: [];
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- a local, read once here
		const taken = new Set(file.servers.map((server) => server.name));

		for (const server of moved) {
			server.configName = configNameFor(server, taken);
			taken.add(server.configName);
		}

		const raw = JSON.stringify(synced);

		if (raw !== JSON.stringify(servers)) settingsStore.updateConfig(SETTINGS_KEYS.MCP_SERVERS, raw);

		for (const server of moved) this.addToConfigFile(server);

		for (const id of gone) {
			void this.servers.forget(id);
			mcpOAuthStorage.remove(id);
		}

		return added;
	}

	/**
	 * Unsubscribe from resource updates.
	 */
	async unsubscribeFromResource(uri: string): Promise<boolean> {
		const serverName = mcpResourceStore.findServerForUri(uri);

		if (!serverName) {
			console.error(`[MCPStore] No server found for resource URI: ${uri}`);

			return false;
		}

		const connection = this.servers.connection(serverName);

		if (!connection) {
			console.error(`[MCPStore] No connection found for server: ${serverName}`);

			return false;
		}

		try {
			await MCPService.unsubscribeResource(connection, uri);
			mcpResourceStore.removeSubscription(uri);

			return true;
		} catch (error) {
			console.error(`[MCPStore] Failed to unsubscribe from resource ${uri}:`, error);

			return false;
		}
	}

	updateServer(id: string, updates: Partial<MCPServerSettingsEntry>): void {
		const servers = this.getServers();

		settingsStore.updateConfig(
			SETTINGS_KEYS.MCP_SERVERS,
			JSON.stringify(
				servers.map((server) => (server.id === id ? { ...server, ...updates } : server))
			)
		);

		const updated = this.getServers().find((server) => server.id === id);
		const changesFile = updates.url !== undefined || updates.headers !== undefined;

		if (updated?.configName && changesFile && mcpConfigFile.writable) {
			saveToConfigFile(mcpConfigFile.save(toConfigFileServer(updated, updated.configName)));
		}

		// a token put on the Hub's MCP server is the Hugging Face account's too
		if (updated && updates.headers !== undefined) signInHuggingFaceAccountWithToken(updated);
	}

	/**
	 * Write a server new to mcp.json there. If that fails, it loses its name there and stays
	 * in the browser only: else the next load, not finding it in the file, would drop it.
	 */
	private addToConfigFile(server: MCPServerSettingsEntry): void {
		if (!server.configName) return;

		mcpConfigFile.save(toConfigFileServer(server, server.configName)).catch((error) => {
			console.warn('[MCP] Could not save to mcp.json:', error);
			this.updateServer(server.id, { configName: undefined });
		});
	}

	/**
	 * Builds MCP client configuration from settings.
	 */
	private buildMcpClientConfig(cfg: SettingsConfigType): MCPClientConfig | undefined {
		if (cfg[SETTINGS_KEYS.ENABLE_MCP] === false && !this.serverRunsMcp) return undefined;

		const rawServers = parseMcpServerSettings(cfg.mcpServers);

		if (!rawServers.length) {
			return undefined;
		}

		const servers: Record<string, MCPServerConfig> = {};

		for (const [index, entry] of rawServers.entries()) {
			if (!entry.enabled) continue;

			const normalized = this.buildServerConfig(entry);

			if (normalized) servers[this.generateServerId(entry.id, index)] = normalized;
		}

		if (Object.keys(servers).length === 0) {
			return undefined;
		}

		return { requestTimeoutMs: this.getRequestTimeoutMs(), servers };
	}

	/**
	 * Generates a unique server ID from an optional ID string or index.
	 */
	private generateServerId(id: unknown, index: number): string {
		if (typeof id === 'string' && id.trim()) {
			return id.trim();
		}

		return `${MCP_SERVER_ID_PREFIX}-${index + 1}`;
	}

	private parseToolArguments(args: string | Record<string, unknown>): Record<string, unknown> {
		if (typeof args === 'string') {
			const trimmed = args.trim();

			if (trimmed === '') {
				return {};
			}

			try {
				const parsed = JSON.parse(trimmed);

				if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
					throw new Error(
						`Tool arguments must be an object, got ${Array.isArray(parsed) ? 'array' : typeof parsed}`
					);

				return parsed as Record<string, unknown>;
			} catch (error) {
				throw new Error(`Failed to parse tool arguments as JSON: ${(error as Error).message}`, {
					cause: error
				});
			}
		}

		if (typeof args === 'object' && args !== null && !Array.isArray(args)) {
			return args;
		}

		throw new Error(`Invalid tool arguments type: ${typeof args}`);
	}
}

export const mcpStore = new MCPStore();
