import { ToolSource } from '#lib/enums/index.ts';
import { mcpConfigFile } from '#lib/extensions/mcp/config-file.svelte.ts';
import { mcpStore } from '#lib/extensions/mcp/stores/index.svelte.ts';
import { enableAllToolsForServer } from '#lib/extensions/mcp/tools.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { toolsStore } from '#lib/stores/tools.svelte.ts';
import { untrack } from 'svelte';

/**
 * Background MCP server health checks, from the moment the extension is activated
 * until the returned function stops them.
 * Every saved server with a URL is checked: none is switched off, only its tools are.
 * Only IDLE servers are checked; already-resolved (SUCCESS / ERROR) servers
 * keep their existing state, so adding or removing a server does not flash
 * every other card back through skeleton state.
 */
export function startHealthChecks(): () => void {
	// outside any component, so the effect needs a root of its own; it runs again when the server list changes
	return $effect.root(() => {
		$effect(() => {
			// Enable MCP off: no server is checked or connected, open connections close
			if (!mcpStore.isFeatureEnabled) {
				untrack(() => void mcpStore.shutdown());

				return;
			}

			const mcpServers = mcpStore.getServers();

			// a server saved switched off, from when a server had a switch of its own: it is
			// on like every saved server, and its tools are what stays off
			for (const server of mcpServers.filter((s) => !s.enabled)) {
				untrack(() => {
					toolsStore.setToolEnabled(toolsStore.getGroupKey(ToolSource.MCP, server.id), false);
					mcpStore.updateServer(server.id, { enabled: true });
				});
			}
			const serversWithUrls = mcpServers.filter((s) => s.url.trim());

			if (serversWithUrls.length > 0) {
				untrack(() => {
					// Run health checks in background (don't await)
					mcpStore.runHealthChecksForServers(serversWithUrls, true).catch((error) => {
						console.warn('[mcp] MCP health checks failed:', error);
					});
				});
			}
		});
	});
}

/** Mirror the agent's mcp.json on each connection: each environment has a file of its own. */
export function startConfigFileSync(): () => void {
	return $effect.root(() => {
		$effect(() => {
			if (!agentMode.server || !serverSessions.connected) return;

			void agentMode.key;
			untrack(() => void loadConfigFile());
		});
	});
}

/** Bring in the URL servers of the agent's mcp.json, connecting to those new here. */
async function loadConfigFile(): Promise<void> {
	await mcpConfigFile.load();

	for (const server of mcpStore.syncConfigFile()) {
		if (!mcpStore.isFeatureEnabled) continue;

		void mcpStore.runHealthCheck(server, true).then(() => enableAllToolsForServer(server.id));
	}
}
