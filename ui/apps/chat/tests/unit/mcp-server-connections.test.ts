// Each saved MCP server has one state, and one connection while connected.
// Connecting again leaves it, lists it again or replaces it; a dropped
// connection comes back with backoff; removing the server or shutting the
// store down, as turning Enable MCP off does, ends a reconnect on its way and
// closes a connection that arrives after.

import {
	type ListChangedHandlers,
	MCP_RECONNECT,
	type MCPConnection,
	MCPConnectionPhase,
	type MCPPhaseCallback,
	type MCPServerConfig,
	type Tool
} from '@ggml-org/llama-mcp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('#lib/extensions/mcp/client.ts', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/extensions/mcp/client.ts')>()),
	MCPService: {
		connect: vi.fn(),
		disconnect: vi.fn(async () => {}),
		listTools: vi.fn(async () => []),
		supportsResources: vi.fn(() => false)
	}
}));

import { MCPService } from '#lib/extensions/mcp/client.ts';
import { McpConnectMode, McpServerStatus } from '#lib/extensions/mcp/enums.ts';
import { McpServerConnections } from '#lib/extensions/mcp/stores/servers.svelte.ts';

const connectMock = vi.mocked(MCPService.connect);
const disconnectMock = vi.mocked(MCPService.disconnect);
const listToolsMock = vi.mocked(MCPService.listTools);
const CONFIG = { url: 'https://docs.example.com/mcp' } as MCPServerConfig;
const EDITED = { url: 'https://docs.example.com/v2/mcp' } as MCPServerConfig;
const SEARCH = { name: 'search' } as Tool;
const FETCH = { name: 'fetch' } as Tool;

function connection(...tools: Tool[]): MCPConnection {
	return { serverName: 'docs', tools } as unknown as MCPConnection;
}

/** The options of the nth connect: its phases and list-changed handlers. */
function connectOptions(n: number): {
	listChangedHandlers: ListChangedHandlers;
	onPhase: MCPPhaseCallback;
} {
	return connectMock.mock.calls[n][2] as {
		listChangedHandlers: ListChangedHandlers;
		onPhase: MCPPhaseCallback;
	};
}

function drop(n: number): void {
	connectOptions(n).onPhase(MCPConnectionPhase.DISCONNECTED, {} as never);
}

let servers: McpServerConnections;

describe('McpServerConnections', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		vi.spyOn(console, 'log').mockImplementation(() => {});
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		connectMock.mockReset();
		disconnectMock.mockClear();
		listToolsMock.mockClear();
		servers = new McpServerConnections();
	});

	afterEach(async () => {
		await servers.closeAll();
		vi.useRealTimers();
		vi.restoreAllMocks();
	});

	it('keeps the connection it opens, with the tools it lists', async () => {
		const live = connection(SEARCH);

		connectMock.mockResolvedValue(live);
		await servers.connect('docs', CONFIG);

		expect(servers.connection('docs')).toBe(live);
		expect(servers.get('docs')).toMatchObject({
			status: McpServerStatus.CONNECTED,
			tools: [SEARCH]
		});
		expect(disconnectMock).not.toHaveBeenCalled();
	});

	it('connects once for callers asking at the same time', async () => {
		connectMock.mockResolvedValue(connection(SEARCH));

		await Promise.all([servers.connect('docs', CONFIG), servers.connect('docs', CONFIG)]);

		expect(connectMock).toHaveBeenCalledOnce();
	});

	it('leaves a connected server alone, lists it again or connects afresh, as asked', async () => {
		const first = connection(SEARCH);
		const second = connection(FETCH);

		connectMock.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
		await servers.connect('docs', CONFIG);
		await servers.connect('docs', CONFIG);

		expect(connectMock).toHaveBeenCalledOnce();

		listToolsMock.mockResolvedValueOnce([SEARCH, FETCH]);
		await servers.connect('docs', CONFIG, McpConnectMode.REFRESH);

		expect(connectMock).toHaveBeenCalledOnce();
		expect(servers.get('docs')).toMatchObject({ tools: [SEARCH, FETCH] });

		await servers.connect('docs', CONFIG, McpConnectMode.FRESH);

		expect(disconnectMock).toHaveBeenCalledWith(first);
		expect(servers.connection('docs')).toBe(second);
	});

	it('replaces the connection when the server is saved with another config', async () => {
		const first = connection(SEARCH);
		const second = connection(SEARCH);

		connectMock.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
		await servers.connect('docs', CONFIG);
		await servers.connect('docs', EDITED);

		expect(connectMock.mock.calls[1][1]).toBe(EDITED);
		expect(disconnectMock).toHaveBeenCalledWith(first);
		expect(servers.connection('docs')).toBe(second);
	});

	it('shows a failed connection as failed, with what went wrong', async () => {
		connectMock.mockRejectedValue(new Error('Request timed out'));
		await servers.connect('docs', CONFIG);

		expect(servers.get('docs')).toMatchObject({
			message: 'Request timed out',
			status: McpServerStatus.ERROR
		});
	});

	it('follows the tools a connected server announces', async () => {
		connectMock.mockResolvedValue(connection(SEARCH));
		await servers.connect('docs', CONFIG);

		connectOptions(0).listChangedHandlers.tools!.onChanged(null, [FETCH]);

		expect(servers.get('docs')).toMatchObject({ tools: [FETCH] });
	});

	it('brings a dropped connection back, its tools out of the list meanwhile', async () => {
		const back = connection(FETCH);

		connectMock.mockResolvedValueOnce(connection(SEARCH)).mockResolvedValueOnce(back);
		await servers.connect('docs', CONFIG);
		drop(0);

		expect(servers.get('docs').status).toBe(McpServerStatus.CONNECTING);
		expect(servers.connection('docs')).toBeUndefined();

		await vi.advanceTimersByTimeAsync(MCP_RECONNECT.INITIAL_DELAY);

		expect(connectMock).toHaveBeenCalledTimes(2);
		expect(servers.connection('docs')).toBe(back);
	});

	it('ends a reconnect when the store shuts down while it waits', async () => {
		connectMock.mockResolvedValue(connection(SEARCH));
		await servers.connect('docs', CONFIG);
		drop(0);

		await servers.closeAll();
		await vi.advanceTimersByTimeAsync(MCP_RECONNECT.INITIAL_DELAY);

		expect(connectMock).toHaveBeenCalledOnce();
		expect(servers.get('docs').status).toBe(McpServerStatus.IDLE);
	});

	it('gives a reconnect on its way to a connect with an edited config', async () => {
		const edited = connection(FETCH);

		connectMock.mockResolvedValueOnce(connection(SEARCH)).mockResolvedValueOnce(edited);
		await servers.connect('docs', CONFIG);
		drop(0);

		await servers.connect('docs', EDITED);
		await vi.advanceTimersByTimeAsync(MCP_RECONNECT.INITIAL_DELAY);

		expect(connectMock).toHaveBeenCalledTimes(2);
		expect(connectMock.mock.calls[1][1]).toBe(EDITED);
		expect(servers.connection('docs')).toBe(edited);
	});

	it('closes a connection that arrives after the server was forgotten', async () => {
		const late = connection(SEARCH);

		let arrive: (connection: MCPConnection) => void = () => {};

		connectMock.mockReturnValue(new Promise<MCPConnection>((resolve) => (arrive = resolve)));

		const connecting = servers.connect('docs', CONFIG);

		await servers.forget('docs');
		arrive(late);
		await connecting;

		expect(disconnectMock).toHaveBeenCalledWith(late);
		expect(servers.get('docs').status).toBe(McpServerStatus.IDLE);
	});
});
