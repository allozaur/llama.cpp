import {
	AGENT_APP_BRIDGE,
	AGENT_APP_UA_REGEX,
	AGENT_DEVICES_PATH,
	AGENT_REQUEST_TIMEOUT_MS,
	AGENT_SESSION_ACCESS_PATH,
	AGENT_STATUS_PATH,
	HTTP_STATUS,
	PAIRED_DEVICE_BROWSER_UA_PATTERNS,
	PAIRED_DEVICE_OS_UA_PATTERNS,
	PAIRED_DEVICE_TEXT,
	REMOTE_CLIENT_TEXT,
	REMOTE_CONTROL_LABEL_SEPARATOR as SEPARATOR,
	REMOTE_CONTROL_TEXT,
	TAILSCALE_HOST_REGEX
} from '#lib/constants/index.ts';
import { RemoteReach } from '#lib/enums/index.ts';
import { deviceStore } from '#lib/stores/device.svelte.ts';
import { serverUrl } from '#lib/utils/server-config.ts';
import { urlHostname } from '#lib/utils/url.ts';
import { toast } from 'svelte-sonner';

/** Who can connect, and the addresses this computer has for it, as the Agent app tells them. */
export interface RemoteReachState {
	/** False when another app (such as Llama.app or llama serve) started the shared service. */
	canChange?: boolean;
	lan: string[];
	reach: RemoteReach;
	tailscale: string | null;
	/** Tailscale is installed but stopped: this computer has no Tailscale address right now. */
	tailscaleOff?: boolean;
}

/** A device paired with this server's agent, as `/agent/devices` lists it. */
export interface PairedDevice {
	created_at: number;
	current: boolean;
	id: string;
	last_seen: number;
	user_agent: string;
}

interface Bridge {
	postMessage(message: unknown): Promise<unknown>;
}

function bridge(): Bridge | undefined {
	const handlers = (window as Window & { webkit?: { messageHandlers?: Record<string, Bridge> } })
		.webkit?.messageHandlers;

	return deviceStore.isAgentApp ? handlers?.[AGENT_APP_BRIDGE] : undefined;
}

/** What an address is, for the list of addresses a pairing link can be made for. */
export function hostLabel(host: string): string {
	const display = host.includes('://') ? urlHostname(host) : host;
	const isTailscale =
		TAILSCALE_HOST_REGEX.test(display) || display.toLowerCase().endsWith('.ts.net');
	const kind = isTailscale ? REMOTE_CONTROL_TEXT.TAILSCALE : REMOTE_CONTROL_TEXT.LOCAL_NETWORK;

	return `${kind}${SEPARATOR}${display}`;
}

/** A paired device's name, from the browser it paired with. */
export function deviceName(userAgent: string): string {
	const match = (patterns: readonly [RegExp, string][]) =>
		patterns.find(([pattern]) => pattern.test(userAgent))?.[1] ?? '';
	const device = match(PAIRED_DEVICE_OS_UA_PATTERNS) || PAIRED_DEVICE_TEXT.UNKNOWN;
	const browser = AGENT_APP_UA_REGEX.test(userAgent)
		? PAIRED_DEVICE_TEXT.AGENT_APP
		: match(PAIRED_DEVICE_BROWSER_UA_PATTERNS);

	return browser ? `${device}${SEPARATOR}${browser}` : device;
}

const LAST_REMOTE_REACH_KEY = 'agent-remote-reach-preference';

function readPreferredReach(): RemoteReach.TAILSCALE | RemoteReach.NETWORK | null {
	try {
		const stored = localStorage.getItem(LAST_REMOTE_REACH_KEY);

		if (stored === RemoteReach.TAILSCALE || stored === RemoteReach.NETWORK) return stored;
	} catch {
		// storage unavailable
	}

	return null;
}

function savePreferredReach(reach: RemoteReach) {
	if (reach !== RemoteReach.TAILSCALE && reach !== RemoteReach.NETWORK) return;

	try {
		localStorage.setItem(LAST_REMOTE_REACH_KEY, reach);
	} catch {
		// storage unavailable
	}
}

/** Who can connect to this computer (set through the Agent app, which restarts the server) and the paired devices. */
class RemoteControl {
	/** The reach being set while the server restarts. */
	changing = $state<RemoteReach | null>(null);
	devices = $state<PairedDevice[]>([]);
	/** True while revoking this client's pairing with the host. */
	disconnecting = $state(false);
	reach = $state<RemoteReachState | null>(null);
	private browserExposed = $state(false);

	/** The Agent app can restart the server on other addresses; a browser or shared external service cannot. */
	get canChangeReach(): boolean {
		return !!bridge() && this.reach?.canChange !== false;
	}

	/** The server's pairing record for this browser or app, once loaded. */
	get currentDevice(): PairedDevice | undefined {
		return this.devices.find((device) => device.current);
	}

	/** Preferred remote mode when flipping Remote Access on: last chosen mode, or Tailscale when available. */
	get defaultEnabledReach(): RemoteReach.TAILSCALE | RemoteReach.NETWORK {
		const preferred = readPreferredReach();
		const hasTailscale = !!this.reach?.tailscale;

		if (preferred === RemoteReach.TAILSCALE && hasTailscale) return RemoteReach.TAILSCALE;

		if (preferred === RemoteReach.NETWORK) return RemoteReach.NETWORK;

		return hasTailscale ? RemoteReach.TAILSCALE : RemoteReach.NETWORK;
	}

	/** The Agent app bridge is present (even if another app owns the shared service). */
	get hasAppBridge(): boolean {
		return !!bridge();
	}

	/** True when the Agent app service is exposed beyond loopback. */
	get isExposed(): boolean {
		if (!this.hasAppBridge) return this.browserExposed;

		const active = this.changing ?? this.reach?.reach;

		return active === RemoteReach.TAILSCALE || active === RemoteReach.NETWORK;
	}

	/** Revokes this device's own pairing on the host (for cookie-paired remote browsers). */
	async disconnectCurrentDevice(): Promise<boolean> {
		if (this.disconnecting) return false;

		this.disconnecting = true;
		try {
			if (!this.currentDevice && !(await this.loadDevices())) {
				throw new Error('Cannot reach the host computer');
			}

			const current = this.currentDevice;

			if (!current) {
				this.devices = [];

				return true;
			}

			const response = await fetch(
				serverUrl(`${AGENT_DEVICES_PATH}/${encodeURIComponent(current.id)}`),
				{ credentials: 'include', method: 'DELETE' }
			);

			if (!response.ok && response.status !== HTTP_STATUS.UNAUTHORIZED) {
				throw new Error(`${response.status} ${response.statusText}`.trim());
			}

			this.devices = [];

			return true;
		} catch (error) {
			toast.error(REMOTE_CLIENT_TEXT.DISCONNECT_FAILED, {
				description: error instanceof Error ? error.message : String(error)
			});

			return false;
		} finally {
			this.disconnecting = false;
		}
	}

	async loadDevices(): Promise<boolean> {
		try {
			const response = await fetch(serverUrl(AGENT_DEVICES_PATH), {
				cache: 'no-store',
				credentials: 'include'
			});

			if (response.ok) {
				this.devices = await response.json();

				return true;
			}
		} catch {
			// the server restarts or is away: the list stays as it was
		}

		return false;
	}

	async loadReach() {
		try {
			const app = bridge();

			if (!app) {
				const response = await fetch(serverUrl(AGENT_STATUS_PATH) + '?reach=1', {
					cache: 'no-store',
					credentials: 'include'
				});

				this.browserExposed = response.ok && (await response.json()).remote_access === true;

				return;
			}

			this.reach = ((await app.postMessage({ action: 'reach' })) as RemoteReachState) ?? null;

			if (this.reach) savePreferredReach(this.reach.reach);
		} catch {
			this.reach = null;
		}
	}

	async removeDevice(id: string) {
		try {
			const response = await fetch(serverUrl(`${AGENT_DEVICES_PATH}/${encodeURIComponent(id)}`), {
				credentials: 'include',
				method: 'DELETE'
			});

			if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
		} catch (error) {
			toast.error(REMOTE_CONTROL_TEXT.REMOVE_FAILED, {
				description: error instanceof Error ? error.message : String(error)
			});
		}

		await this.loadDevices();
	}

	async sessionAccess(environment: string, session: string, enabled?: boolean): Promise<boolean> {
		const response = await fetch(serverUrl(AGENT_SESSION_ACCESS_PATH), {
			body: JSON.stringify({ enabled, environment, session }),
			credentials: 'same-origin',
			headers: { 'Content-Type': 'application/json' },
			method: 'POST',
			redirect: 'error',
			signal: AbortSignal.timeout(AGENT_REQUEST_TIMEOUT_MS)
		});

		if (!response.ok) throw new Error('Session access unavailable');

		const data = await response.json();

		if (typeof data.enabled !== 'boolean') throw new Error('Invalid session access response');

		return data.enabled;
	}

	/** Restarts the server for another reach. A pairing code issued before is gone with it. */
	async setReach(reach: RemoteReach): Promise<boolean> {
		const app = bridge();

		if (!app || this.changing) return false;

		this.changing = reach;
		try {
			this.reach = (await app.postMessage({ action: 'setReach', reach })) as RemoteReachState;

			if (this.reach) savePreferredReach(this.reach.reach);

			return true;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));

			return false;
		} finally {
			this.changing = null;
		}
	}
}

export const remoteControl = new RemoteControl();
