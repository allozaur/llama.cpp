import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { loadServerConfig } from '#lib/utils/server-config.ts';

/** Runs once before the app starts: the server's address has to be known before the first request. */
export const init = () => {
	agentPairing.capture();

	return loadServerConfig().then(() => agentServers.apply());
};
