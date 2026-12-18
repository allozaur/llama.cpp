import {
	AGENT_APP_BRIDGE,
	AGENT_APP_UA_REGEX,
	AGENT_DEVICES_PATH,
	PAIRED_DEVICE_BROWSER_UA_PATTERNS,
	PAIRED_DEVICE_OS_UA_PATTERNS,
	PAIRED_DEVICE_TEXT,
	REMOTE_CONTROL_LABEL_SEPARATOR as SEPARATOR,
	REMOTE_CONTROL_TEXT,
	TAILSCALE_HOST_REGEX
} from '#lib/constants/index.ts';
import type { RemoteReach } from '#lib/enums/index.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { deviceStore } from '#lib/stores/device.svelte.ts';
import { urlHostname } from '#lib/utils/url.ts';
import { toast } from 'svelte-sonner';

/** Who can connect, and the addresses this computer has for it, as the Agent app tells them. */
export interface RemoteReachState {
	lan: string[];
	reach: RemoteReach;
	/** The HTTPS address `tailscale serve` shares the server on, if it does. */
	serve?: string | null;
	tailscale: string | null;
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
	if (host.includes('://'))
		return `${REMOTE_CONTROL_TEXT.TAILSCALE}${SEPARATOR}${urlHostname(host)}`;

	const kind = TAILSCALE_HOST_REGEX.test(host)
		? REMOTE_CONTROL_TEXT.TAILSCALE
		: REMOTE_CONTROL_TEXT.LOCAL_NETWORK;

	return `${kind}${SEPARATOR}${host}`;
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

/** Who can connect to this computer (set through the Agent app, which restarts the server) and the paired devices. */
class RemoteControl {
	/** The reach being set while the server restarts. */
	changing = $state<RemoteReach | null>(null);
	devices = $state<PairedDevice[]>([]);
	reach = $state<RemoteReachState | null>(null);

	/** The Agent app can restart the server on other addresses; a browser cannot. */
	get canChangeReach(): boolean {
		return !!bridge();
	}

	async loadDevices() {
		try {
			const response = await fetch(agentServers.agentUrl(AGENT_DEVICES_PATH), {
				...agentServers.requestInit,
				cache: 'no-store'
			});

			if (response.ok) this.devices = await response.json();
		} catch {
			// the server restarts or is away: the list stays as it was
		}
	}

	async loadReach() {
		try {
			this.reach = ((await bridge()?.postMessage({ action: 'reach' })) as RemoteReachState) ?? null;
		} catch {
			this.reach = null;
		}
	}

	async removeDevice(id: string) {
		try {
			const response = await fetch(
				agentServers.agentUrl(`${AGENT_DEVICES_PATH}/${encodeURIComponent(id)}`),
				{ ...agentServers.requestInit, method: 'DELETE' }
			);

			if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
		} catch (error) {
			toast.error(REMOTE_CONTROL_TEXT.REMOVE_FAILED, {
				description: error instanceof Error ? error.message : String(error)
			});
		}

		await this.loadDevices();
	}

	/** Restarts the server for another reach. A pairing code issued before is gone with it. */
	async setReach(reach: RemoteReach): Promise<boolean> {
		const app = bridge();

		if (!app || this.changing) return false;

		this.changing = reach;
		try {
			this.reach = (await app.postMessage({ action: 'setReach', reach })) as RemoteReachState;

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
