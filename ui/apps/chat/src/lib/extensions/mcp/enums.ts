/** Where a saved MCP server stands: not tried yet, on its way, holding a live connection, or failed. */
export enum McpServerStatus {
	CONNECTED = 'connected',
	CONNECTING = 'connecting',
	ERROR = 'error',
	IDLE = 'idle'
}

/** What connecting does with a server that is already connected, or on its way, with the same config. */
export enum McpConnectMode {
	/** Leave it as it is. */
	ENSURE = 'ensure',
	/** Close it and connect afresh, e.g. after a sign-in or an expired session. */
	FRESH = 'fresh',
	/** List what it offers again over the same connection. */
	REFRESH = 'refresh'
}
