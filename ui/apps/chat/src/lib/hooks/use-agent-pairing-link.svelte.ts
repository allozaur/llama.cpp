import {
	AGENT_PAIR_HASH,
	AGENT_PAIR_ROUTE_PARAM,
	AGENT_PAIR_ROUTE_SEPARATOR,
	AGENT_PAIRING_CODE_TTL_MS,
	AGENT_PAIRING_QR,
	LOOPBACK_HOST_REGEX
} from '#lib/constants/index.ts';
import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { remoteControl } from '#lib/stores/remote-control.svelte.ts';
import { appPath } from '#lib/utils/index.ts';
import { urlHostname } from '#lib/utils/url.ts';
import { toast } from 'svelte-sonner';

type QrCodeFactory = typeof import('qrcode-generator');

/** A pairing link and QR code for another device; `route` is where the link opens once paired, none for the app's start. */
export function useAgentPairingLink(route: () => string | undefined = () => undefined) {
	let code = $state('');
	let expired = $state(false);
	// where the link can open the agent, and the one it is made for; none: the page's own address
	let urls = $state<string[]>([]);
	let url = $state('');
	let qrcode = $state.raw<QrCodeFactory | null>(null);
	let busy = $state(false);
	let expiry: ReturnType<typeof setTimeout> | undefined;
	let generation = 0;

	$effect(() => {
		void agentServers.active?.base;
		route();

		return () => reset();
	});

	const isLoopback = LOOPBACK_HOST_REGEX.test(location.hostname);
	// another device cannot open a loopback address, so there is no link without another one
	const link = $derived.by(() => {
		if (!code || (isLoopback && !url)) return '';

		const base = url || location.origin + appPath(true);
		const to = route();
		const opens = to
			? `${AGENT_PAIR_ROUTE_SEPARATOR}${AGENT_PAIR_ROUTE_PARAM}=${encodeURIComponent(to)}`
			: '';
		const workspace =
			!agentServers.homeIsRemote && agentServers.environments.length
				? '&workspace=' + encodeURIComponent(agentServers.active?.base ?? '')
				: '';

		return base + AGENT_PAIR_HASH + code + opens + workspace;
	});
	const qr = $derived.by(() => {
		if (!link || !qrcode) return '';

		const image = qrcode(AGENT_PAIRING_QR.TYPE_AUTO, AGENT_PAIRING_QR.ERROR_CORRECTION);

		image.addData(link);
		image.make();

		return image.createDataURL(AGENT_PAIRING_QR.CELL_PX);
	});

	async function generate() {
		const request = ++generation;
		const external = agentServers.active?.base;

		busy = true;
		try {
			const [module, issued] = await Promise.all([
				import('qrcode-generator'),
				agentPairing.issue(),
				!agentServers.homeIsRemote && remoteControl.hasAppBridge
					? remoteControl.loadReach()
					: undefined
			]);

			if (generation !== request || external !== agentServers.active?.base) return;

			qrcode = module.default;

			// behind another proxy or domain name only the page's own address reaches the server
			const own = issued.urls.find((entry) => entry.startsWith(`${location.origin}/`));

			urls = (isLoopback || own ? issued.urls : []).filter(
				(entry) => !LOOPBACK_HOST_REGEX.test(urlHostname(entry))
			);

			if (!urls.includes(url)) url = own && urls.includes(own) ? own : (urls[0] ?? '');

			code = issued.code;
			expired = false;
			clearTimeout(expiry);
			expiry = setTimeout(() => {
				code = '';
				expired = true;
			}, AGENT_PAIRING_CODE_TTL_MS);
		} catch (error) {
			if (request === generation)
				toast.error(error instanceof Error ? error.message : String(error));
		} finally {
			if (request === generation) busy = false;
		}
	}

	function reset() {
		generation++;
		busy = false;
		clearTimeout(expiry);
		code = '';
		expired = false;
	}

	return {
		get busy() {
			return busy;
		},
		get code() {
			return code;
		},
		/** The code ran out: a new one is a click away, not issued on its own. */
		get expired() {
			return expired;
		},
		generate,
		/** No link for another device: the server listens on loopback only and has no public address. */
		get isLocalOnly() {
			return isLoopback && !url;
		},
		get link() {
			return link;
		},
		get qr() {
			return qr;
		},
		reset,
		get url() {
			return url;
		},
		set url(value: string) {
			url = value;
		},
		get urls() {
			return urls;
		}
	};
}
