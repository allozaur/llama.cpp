# Instructions for src/lib/extensions/mcp

The MCP extension: the servers the browser connects to, their tools, prompts and resources, and signing in to them. These add to [the extensions' AGENTS.md](../AGENTS.md).

- **One state per server is the source of truth.** `stores/servers.svelte.ts` holds each saved server's state: idle, connecting, connected (its live connection, tools and counts) or failed. The server card, the tools a chat offers and the server a tool call runs on all read it. Do not keep a second map of connections or tools beside it, and do not list a server's tools from anything but its connected state: a tool without its connection has no schema and nothing to run it.
- **Every change to a connection claims the server first.** Connecting, a drop, `forget` and `closeAll` each claim it anew. After every `await`, an attempt checks it still holds its claim before it writes the state, and closes what it opened if it does not. A new code path that opens a connection goes through `connect` (or `dial` inside the class), never `MCPService.connect` with its own bookkeeping.
- **Pick the connect mode by what changed.** `ENSURE` for "make sure it is up" (startup, a flow, after an edit: another config replaces the connection by itself), `REFRESH` for the card's Refresh, `FRESH` when the credentials changed under the same config (sign-in, sign-out, an expired session).
- **The add form only probes.** A server not saved yet is reached through `mcpStore.probeServer`, which opens and closes a connection and leaves no state behind.
