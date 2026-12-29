import { REMOTE_DEVICES_POLL_MS } from '#lib/constants/index.ts';
import { type PairedDevice, remoteControl } from '#lib/stores/remote-control.svelte.ts';

/** The device that used a pairing code: the first device the server lists that it did not list before. */
export function useRemoteLink(code: () => string) {
	let linked = $state<PairedDevice | null>(null);

	$effect(() => {
		if (!code()) return;

		linked = null;

		let known: string[] | null = null;
		let polling = false;
		let stopped = false;

		const poll = async () => {
			// a slow answer must not overlap the next tick
			if (polling) return;

			polling = true;
			try {
				await remoteControl.loadDevices();
			} finally {
				polling = false;
			}

			if (stopped) return;

			const devices = remoteControl.devices;

			if (!known) {
				known = devices.map((device) => device.id);

				return;
			}

			const fresh = devices.find((device) => !known!.includes(device.id));

			if (fresh) {
				linked = fresh;
				stop();
			}
		};
		const timer = setInterval(poll, REMOTE_DEVICES_POLL_MS);
		const stop = () => {
			stopped = true;
			clearInterval(timer);
		};

		void poll();

		return stop;
	});

	return {
		get linked() {
			return linked;
		}
	};
}
