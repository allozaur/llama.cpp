/**
 * What an MCP server's card and its details view both show: how the server is doing, in
 * plain words, and what its last connection reported.
 */

import { detectMcpTransportFromUrl, type MCPTransportType } from '@ggml-org/llama-mcp';
import {
	MCP_SERVER_CARD_TEXT as TEXT,
	MCP_STATUS_LAMP_CLASS as LAMP,
	MCP_STATUS_SEPARATOR
} from '#lib/extensions/mcp/constants/index.ts';
import { McpConnectMode, McpServerStatus } from '#lib/extensions/mcp/enums.ts';
import { mcpOAuthFlow } from '#lib/extensions/mcp/oauth/flow.svelte.ts';
import { mcpStore } from '#lib/extensions/mcp/stores/index.svelte.ts';
import type { McpServerState } from '#lib/extensions/mcp/types.ts';
import { mcpServerInfoOf } from '#lib/extensions/mcp/utils.ts';
import type { MCPServerSettingsEntry } from '#lib/types/index.ts';
import { urlWithoutScheme } from '#lib/utils/index.ts';

/** Lets the connection settle on the saved address before it is checked again. */
const RECONNECT_AFTER_SAVE_MS = 100;

export function useMcpServerView(getServer: () => MCPServerSettingsEntry) {
	const server = $derived(getServer());
	const state = $derived<McpServerState>(mcpStore.getServerState(server.id));
	const isConnecting = $derived(state.status === McpServerStatus.CONNECTING);
	const isConnected = $derived(state.status === McpServerStatus.CONNECTED);
	const isError = $derived(state.status === McpServerStatus.ERROR);
	// a connection that stopped at a sign-in shows the sign-in, not the error it ended with
	const needsSignIn = $derived(mcpOAuthFlow.needsSignIn(server.id));
	const success = $derived(state.status === McpServerStatus.CONNECTED ? state : null);
	const tools = $derived(success?.tools ?? []);
	const status = $derived.by(() => {
		if (needsSignIn) return { label: TEXT.NEEDS_SIGN_IN, lamp: LAMP.WAITING };

		if (isError) return { label: TEXT.FAILED, lamp: LAMP.FAILED };

		if (isConnected) {
			// what it offers, each kind it has any of: tools, prompts, resources
			const offers = [
				tools.length ? TEXT.TOOL_COUNT(tools.length) : null,
				success?.promptCount ? TEXT.PROMPT_COUNT(success.promptCount) : null,
				success?.resourceCount ? TEXT.RESOURCE_COUNT(success.resourceCount) : null
			].filter((offer) => offer !== null);

			return {
				label: [TEXT.CONNECTED, ...offers].join(MCP_STATUS_SEPARATOR),
				lamp: LAMP.CONNECTED
			};
		}

		return { label: TEXT.CONNECTING, lamp: LAMP.WAITING };
	});
	// what the last connection used, or what the address points to before there is one
	const transportType = $derived<MCPTransportType>(
		success?.connection.transportType ?? detectMcpTransportFromUrl(server.url.trim())
	);
	// the address without its scheme, as a badge shows it
	const shortAddress = $derived(urlWithoutScheme(server.url));

	return {
		get capabilities() {
			return success?.capabilities;
		},
		get connectionTimeMs() {
			return success?.connection.connectionTimeMs;
		},
		get displayName() {
			return mcpStore.getServerLabel(server);
		},
		/** The error the connection ended with, unless a sign-in is what it needs. */
		get errorMessage() {
			return state.status === McpServerStatus.ERROR && !needsSignIn ? state.message : undefined;
		},
		get faviconUrl() {
			return mcpStore.getServerFavicon(server.id);
		},
		get instructions() {
			return success?.connection.instructions;
		},
		get isConnected() {
			return isConnected;
		},
		get isConnecting() {
			return isConnecting;
		},
		get isError() {
			return isError;
		},
		// not checked yet counts as about to connect: every saved server is
		get isPending() {
			return isConnecting || state.status === McpServerStatus.IDLE;
		},
		get logs() {
			return state.status === McpServerStatus.IDLE ? [] : state.logs;
		},
		get protocolVersion() {
			return success?.connection.protocolVersion;
		},
		reconnect() {
			void mcpStore.connectServer(server, McpConnectMode.REFRESH);
		},
		/** The edit form's values as an update, and a fresh connection to the saved address. */
		saveEdit(
			onUpdate: (updates: Partial<MCPServerSettingsEntry>) => void,
			url: string,
			headers: string,
			useProxy: boolean,
			name?: string
		) {
			onUpdate({
				// undefined = prefill untouched, keep any existing custom name;
				// empty string = field cleared, back to the automatic label
				displayName: name === undefined ? server.displayName : name.trim() || undefined,
				headers: headers || undefined,
				url,
				useProxy
			});

			if (url) {
				const saved = { ...server, headers: headers || undefined, url, useProxy };

				setTimeout(() => void mcpStore.connectServer(saved), RECONNECT_AFTER_SAVE_MS);
			}
		},
		get serverInfo() {
			return mcpServerInfoOf(state);
		},
		get shortAddress() {
			return shortAddress;
		},
		get status() {
			return status;
		},
		get tools() {
			return tools;
		},
		get transportType() {
			return transportType;
		}
	};
}
