import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { isAgentPath } from '#lib/utils/app-path.ts';
import { loadServerConfig } from '#lib/utils/server-config.ts';

/** Runs once before the app starts: the server's address has to be known before the first request. */
export const init = () => {
	document.documentElement.toggleAttribute('data-agent-ui', isAgentPath());
	agentPairing.capture();

	return loadServerConfig().then(() => agentServers.apply());
};
