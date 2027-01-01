import {
	AGENT_AUTH_PATH,
	AGENT_PAIR_CWD_PARAM,
	AGENT_PAIR_HASH,
	AGENT_PAIR_ROUTE_PARAM,
	AGENT_PAIR_ROUTE_SEPARATOR,
	AGENT_REQUEST_TIMEOUT_MS,
	AGENT_STARTUP_STORAGE_KEY_PREFIX,
	AGENT_STATUS_PATH,
	AGENT_TOKEN_PATH
} from '#lib/constants/index.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { serverUrl } from '#lib/utils/server-config.ts';

/** The code of a pairing link or of the part after its hash, without the route that may follow it. */
export function pairingCode(input: string): string {
	return (input.trim().split(AGENT_PAIR_HASH).at(-1) ?? '').split(AGENT_PAIR_ROUTE_SEPARATOR)[0];
}

class AgentPairing {
	/** The server has said whether this browser is paired. */
	checked = $state(false);
	error = $state('');
	paired = $state(false);
	required = $state(false);
	restarted = $state(false);
	private code = '';
	private cwd: string | null = null;
	private workspaceTarget: string | null = null;

	get hasCode() {
		return !!this.code;
	}

	capture() {
		if (!location.hash.startsWith(AGENT_PAIR_HASH)) return;

		const rest = location.hash.slice(AGENT_PAIR_HASH.length);
		const at = rest.indexOf(AGENT_PAIR_ROUTE_SEPARATOR);
		const params = at < 0 ? null : new URLSearchParams(rest.slice(at + 1));

		// the page the link opens once paired, e.g. a session: one of the app's own routes only
		this.workspaceTarget = params?.get('workspace') ?? null;
		const to = params?.get(AGENT_PAIR_ROUTE_PARAM) ?? null;

		// only a link to the new chat screen sets its folder
		this.cwd = to ? null : (params?.get(AGENT_PAIR_CWD_PARAM) ?? null);

		this.code = pairingCode(rest);
		history.replaceState(
			history.state,
			'',
			location.pathname + location.search + (to?.startsWith('#/') ? to : '#/')
		);
	}

	async check() {
		const selected = agentServers.activeBase;
		const home = !agentServers.active || agentServers.isShared(selected);
		const endpoint = agentServers.agentUrl(AGENT_STATUS_PATH);
		const response = await fetch(endpoint, {
			...agentServers.requestInit,
			cache: 'no-store',
			redirect: 'error',
			signal: AbortSignal.timeout(AGENT_REQUEST_TIMEOUT_MS)
		});

		if (!response.ok) throw new Error('Cannot check agent authentication');

		const status = await response.json();

		if (selected !== agentServers.activeBase) return false;

		if (home) {
			agentServers.shared = (status.workspace ?? []).map(
				({ base, name }: { base: string; name: string }) => ({ base, name })
			);
		}

		this.required = !status.authenticated;
		this.paired = status.paired;
		this.checked = true;
		const key = `${AGENT_STARTUP_STORAGE_KEY_PREFIX}${new URL(endpoint, window.location.href).href}`;
		const previous = window.localStorage?.getItem(key);

		this.restarted = this.required && !!previous && previous !== status.startup;

		if (!this.required) {
			window.localStorage?.setItem(key, status.startup);
			this.error = '';
		}

		return !this.required;
	}

	async exchange() {
		if (this.code) {
			const code = this.code;

			this.code = '';

			// an already-paired browser keeps its existing device instead of burning the code and adding a duplicate
			if ((await this.check().catch(() => false)) && this.workspaceTarget === null) return;

			await this.redeem(code);
		}
	}

	async issue() {
		if (agentServers.environments.length && !agentServers.homeIsRemote) {
			const data = await agentServers.workspace('pair');

			return { code: data.token as string, urls: data.urls as string[] };
		}

		const response = await fetch(serverUrl(AGENT_TOKEN_PATH), {
			credentials: 'include',
			method: 'POST',
			redirect: 'error'
		});

		if (!response.ok) throw new Error('Cannot generate a pairing code');

		const { token, urls } = await response.json();

		// where another device opens the agent: the server's public address, then its network ones
		return { code: token as string, urls: (urls ?? []) as string[] };
	}

	async loadWorkspace() {
		if (!agentServers.homeIsRemote && this.workspaceTarget === null) {
			await agentServers.restoreWorkspace();

			return;
		}

		if (
			!agentServers.active &&
			(await this.check().catch(() => false)) &&
			this.workspaceTarget &&
			agentServers.isShared(this.workspaceTarget)
		) {
			agentServers.activate(this.workspaceTarget);
		}

		this.workspaceTarget = null;
	}

	async redeem(input: string) {
		const code = pairingCode(input);

		this.error = '';
		try {
			const response = await fetch(agentServers.agentUrl(AGENT_AUTH_PATH), {
				body: code,
				credentials: agentServers.requestInit.credentials,
				method: 'POST',
				redirect: 'error',
				signal: AbortSignal.timeout(AGENT_REQUEST_TIMEOUT_MS)
			});

			if (response.ok) {
				// an added server answers with a token, the app's own with a cookie
				agentServers.keep((await response.json()).token);

				return true;
			}

			this.error = 'Invalid or expired pairing code. Get a new code and try again.';
		} catch {
			this.error = 'Cannot reach the agent server.';
		}

		return false;
	}

	/** The folder the link asked the new chat to work in, given once. */
	takeCwd(): string | null {
		const cwd = this.cwd;

		this.cwd = null;

		return cwd;
	}
}

export const agentPairing = new AgentPairing();
