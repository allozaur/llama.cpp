/**
 * serverStore - Server connection state, configuration and role detection
 *
 * Owns the connection state and properties fetched from /props, plus MODEL
 * vs ROUTER role detection and server-wide generation defaults. Uses
 * PropsService for the /props fetch.
 */

import {
	HTTP_STATUS,
	LOCAL_BACKEND_ID,
	RENAMED_SETTINGS_KEYS,
	SERVED_BY_LLAMA_SERVER_LOCALSTORAGE_KEY
} from '#lib/constants/index.ts';
import { ServerRole } from '#lib/enums/index.ts';
import { PropsService } from '#lib/services/props.service.ts';
import { getServer } from '#lib/utils/api-base.ts';
import { ApiError } from '#lib/utils/index.ts';
import { on } from 'svelte/events';
import { createSubscriber } from 'svelte/reactivity';

const LOADING_RETRY_INTERVAL_MS = 1000;
/** How long a server that doesn't answer is retried quietly before the UI says it's unavailable. */
const SERVER_CONNECT_GRACE_MS = 3000;
/** How often a visible page asks the server whether it changed: a restart, other flags. */
const SERVER_WATCH_INTERVAL_MS = 2000;
/** While the server is unreachable, the wait between checks starts here and doubles, up to the cap. */
const SERVER_WATCH_BACKOFF_MIN_MS = 1000;
const SERVER_WATCH_BACKOFF_MAX_MS = 5000;
/** The /props fields a restart with other flags changes, compared to tell one apart. */
const SERVER_FINGERPRINT_KEYS = [
	'role',
	'build_info',
	'model_path',
	'model_alias',
	'cors_proxy_enabled',
	'total_slots'
] as const;

function fingerprintOf(props: ApiLlamaCppServerProps | null): string {
	if (!props) return '';

	const fields = props as unknown as Record<string, unknown>;

	return JSON.stringify([
		...SERVER_FINGERPRINT_KEYS.map((key) => fields[key] ?? null),
		props.default_generation_settings?.n_ctx ?? null
	]);
}

function rememberServedByLlamaServer(): void {
	try {
		localStorage.setItem(SERVED_BY_LLAMA_SERVER_LOCALSTORAGE_KEY, 'true');
	} catch {
		/* ignore */
	}
}

function wasServedByLlamaServer(): boolean {
	try {
		return localStorage.getItem(SERVED_BY_LLAMA_SERVER_LOCALSTORAGE_KEY) === 'true';
	} catch {
		return false;
	}
}

class ServerStore {
	/** Whether llama-server turns away a request without an API key (`--api-key`); null until checked. */
	asksForApiKey = $state<boolean | null>(null);
	error = $state<string | null>(null);
	/** In the first seconds of connecting, while the server doesn't answer yet: the UI shows a quiet loading state, not an error. */
	isConnecting = $state(false);
	loading = $state(false);
	props = $state<ApiLlamaCppServerProps | null>(null);
	role = $state<ServerRole | null>(null);
	status = $state<number | null>(null);
	#backoffMs = 0;
	#checking = false;

	#lastFailureAt = 0;
	/** Bumped when the server comes back from being unreachable or answers with other props. */
	#revision = $state(0);
	#unreachable = false;
	/**
	 * Watches the server while something reads `revision`, and stops when nothing does: a check
	 * every few seconds while the page is visible, and at once when it becomes visible, regains
	 * focus or comes back online. A server restarted by the Llama app, with or without `--agent`,
	 * is seen without a reload.
	 */
	#watch = createSubscriber(() => {
		let timer: ReturnType<typeof setInterval> | null = null;

		const stopTimer = () => {
			if (timer) clearInterval(timer);

			timer = null;
		};
		const sync = () => {
			stopTimer();

			if (document.visibilityState !== 'visible') return;

			void this.check();
			timer = setInterval(() => void this.check(), SERVER_WATCH_INTERVAL_MS);
		};
		const offVisibility = on(document, 'visibilitychange', sync);
		const offFocus = on(window, 'focus', () => void this.check());
		const offOnline = on(window, 'online', () => void this.check());

		sync();

		return () => {
			stopTimer();
			offVisibility();
			offFocus();
			offOnline();
		};
	});
	private fetchBackendId: string | undefined;
	private fetchPromise: Promise<void> | null = null;
	private graceTimer: ReturnType<typeof setTimeout> | null = null;
	private hasHadGrace = false;

	/**
	 * Whether a local llama.cpp server answered. Null until the first probe
	 * resolves: the bundled build is served by one, the hosted PWA is not.
	 */
	private localAvailable: boolean | null = null;
	/** Local server state kept alive while an external server is active. */
	private localState: { props: ApiLlamaCppServerProps | null; role: ServerRole | null } | null =
		null;
	private retryTimer: ReturnType<typeof setTimeout> | null = null;

	get contextSize(): number | null {
		const nCtx = this.props?.default_generation_settings?.n_ctx;

		return typeof nCtx === 'number' ? nCtx : null;
	}

	get defaultParams(): ApiLlamaCppServerProps['default_generation_settings']['params'] | null {
		return this.localProps?.default_generation_settings?.params || null;
	}

	/** A local llama.cpp server answered, either now or earlier this session. */
	get hasLocalServer(): boolean {
		return this.localAvailable === true;
	}

	get isModelMode(): boolean {
		return this.role === ServerRole.MODEL;
	}

	get isRouterMode(): boolean {
		return this.role === ServerRole.ROUTER;
	}

	/**
	 * Local server state. The local server is the base of the installation, so
	 * its props and role come from the mirror while another server is active
	 * instead of following the selected model.
	 */
	private get localFacts(): { props: ApiLlamaCppServerProps | null; role: ServerRole | null } {
		// no resolvable server (early startup, non-browser call): props belong to
		// the origin serving this UI, which is the local server
		const serverId = getServer()?.id ?? LOCAL_BACKEND_ID;

		if (serverId === LOCAL_BACKEND_ID) return { props: this.props, role: this.role };

		return this.localState ?? { props: null, role: null };
	}

	/** The local server runs as a router, independent of the active server. */
	get localIsRouter(): boolean {
		return this.localFacts.role === ServerRole.ROUTER;
	}

	/** Props of the local server, from the active server or the cache. */
	get localProps(): ApiLlamaCppServerProps | null {
		return this.localFacts.props;
	}

	/** The local server is known to be unreachable: local-only UI stays out. */
	get localServerMissing(): boolean {
		return this.localAvailable === false;
	}

	/**
	 * Reading it keeps the server watched; it changes when the server restarted or answers with
	 * other props, for a caller to refetch what depends on them (its tools, its models).
	 */
	get revision(): number {
		this.#watch();

		return this.#revision;
	}

	/**
	 * A llama-server serves this page, as `llama serve` serves its built-in UI:
	 * its own origin, on the port it was started with, is the page's server even
	 * while it is down. Remembered per origin, since a PWA can open without it.
	 */
	get servesThisPage(): boolean {
		return this.localAvailable === true || wasServedByLlamaServer();
	}

	get uiSettings(): Record<string, string | number | boolean> | undefined {
		const settings = this.props?.ui_settings ?? this.props?.webui_settings;

		if (!settings) return undefined;

		// a config written before a setting was renamed still applies; the current key wins
		const current = { ...settings };

		for (const [legacy, key] of Object.entries(RENAMED_SETTINGS_KEYS)) {
			if (!(legacy in current)) continue;

			if (!(key in current)) current[key] = current[legacy];

			delete current[legacy];
		}

		return current;
	}

	/**
	 * Keep the local server state before switching to an external server, so
	 * switching back restores it instead of asking the server again.
	 */
	cacheLocalState(): void {
		// props only exist while a llama.cpp server is active; an external to
		// external switch must not overwrite the kept local state with blanks
		if (!this.props) return;

		this.localState = { props: this.props, role: this.role };
	}

	/**
	 * Ask the server now; the watch's timer, a returning page and a dropped stream call it. It
	 * stays quiet: a server that is restarting is not an error to show, and while it is away the
	 * checks back off, so a restart is not met with a request every second.
	 */
	async check(): Promise<void> {
		if (this.#checking || this.fetchPromise) return;

		if (this.#unreachable && Date.now() - this.#lastFailureAt < this.#backoffMs) return;

		this.#checking = true;

		// the watch follows the active server: an answer for one the user switched away from is dropped
		const serverId = getServer()?.id;

		try {
			const before = fingerprintOf(this.props);
			const props = await PropsService.fetch();

			if (getServer()?.id !== serverId) return;

			// the same answer keeps the props held: a new object would rerun all that reads them
			if (JSON.stringify(props) !== JSON.stringify(this.props)) {
				this.props = props;
				this.detectRole(props);
			}

			if (serverId === LOCAL_BACKEND_ID) this.localState = { props, role: this.role };

			this.error = null;
			this.status = null;

			if (this.#unreachable || fingerprintOf(props) !== before) this.#revision++;

			this.#unreachable = false;
			this.#backoffMs = 0;
		} catch {
			this.#unreachable = true;
			this.#lastFailureAt = Date.now();
			this.#backoffMs = Math.min(
				SERVER_WATCH_BACKOFF_MAX_MS,
				Math.max(SERVER_WATCH_BACKOFF_MIN_MS, this.#backoffMs * 2)
			);
		} finally {
			this.#checking = false;
		}
	}

	clear(): void {
		this.clearRetryTimer();
		this.endGrace();
		this.hasHadGrace = false;
		this.props = null;
		this.error = null;
		this.status = null;
		this.loading = false;
		this.role = null;
		this.fetchPromise = null;
		this.fetchBackendId = undefined;
	}

	/**
	 * @param background - Set by the automatic retry poll: skips the `loading` flag, so the alert's Retry button doesn't spin on every tick.
	 */
	async fetch({ background = false }: { background?: boolean } = {}): Promise<void> {
		// props and role describe one server. a fetch started for another server
		// must not be reused, and its response must not commit once the active
		// server has changed while it was in flight
		const serverId = getServer()?.id;

		if (this.fetchPromise && this.fetchBackendId === serverId) return this.fetchPromise;

		this.clearRetryTimer();

		if (!background) {
			this.loading = true;
		}

		if (this.props === null) this.startGrace();

		const promise = (async () => {
			try {
				const props = await PropsService.fetch();

				// the active server changed while this request was in flight
				if (getServer()?.id !== serverId) return;

				this.props = props;
				this.error = null;
				this.status = null;
				this.endGrace();
				this.detectRole(props);

				if (serverId === LOCAL_BACKEND_ID) {
					this.localAvailable = true;
					rememberServedByLlamaServer();
					// mirror the local facts as they arrive: a later clear() must not
					// be able to wipe what the local server told us
					this.localState = { props, role: this.role };
				}
			} catch (error: unknown) {
				if (getServer()?.id !== serverId) return;

				this.error = error instanceof Error ? error.message : String(error);
				this.status = error instanceof ApiError ? error.status : null;
				console.error('Error fetching server properties:', error);

				if (serverId === LOCAL_BACKEND_ID) this.localAvailable = false;

				// no answer at all (apiFetch wraps fetch's TypeError) may be a server still starting
				const isUnreachable = error instanceof Error && error.cause instanceof TypeError;

				if (!isUnreachable) this.endGrace();

				if (isUnreachable || this.status === HTTP_STATUS.SERVICE_UNAVAILABLE) {
					this.scheduleRetry();
				}
			} finally {
				if (!background) {
					this.loading = false;
				}
			}
		})();

		this.fetchPromise = promise;
		this.fetchBackendId = serverId;

		// a server switch clears the in-flight handle; only the fetch that is
		// still the current one may release it
		void promise
			.catch(() => {})
			.finally(() => {
				if (this.fetchPromise === promise) {
					this.fetchPromise = null;
					this.fetchBackendId = undefined;
				}
			});

		await promise;
	}

	/**
	 * Load the local server state in the background at startup. The local tab
	 * then opens from memory instead of asking for props on the first click.
	 */
	async prefetchLocalState(): Promise<void> {
		if (this.localState) return;

		try {
			const props = await PropsService.fetch(false, LOCAL_BACKEND_ID);

			this.localState = {
				props,
				role: props?.role === ServerRole.ROUTER ? ServerRole.ROUTER : ServerRole.MODEL
			};
			this.localAvailable = true;
			rememberServedByLlamaServer();
		} catch {
			// no local server in this deployment: mark it missing so the local
			// server drops out of the enabled list
			this.localAvailable = false;
		}
	}

	/** Restore the state kept by {@link cacheLocalState}; no request is made. */
	restoreLocalState(): void {
		if (!this.localState) return;

		this.props = this.localState.props;
		this.role = this.localState.role;
		this.error = null;
		this.status = null;
	}

	private clearRetryTimer(): void {
		if (this.retryTimer) {
			clearTimeout(this.retryTimer);
			this.retryTimer = null;
		}
	}

	private detectRole(props: ApiLlamaCppServerProps): void {
		const newRole = props?.role === ServerRole.ROUTER ? ServerRole.ROUTER : ServerRole.MODEL;

		if (this.role !== newRole) {
			this.role = newRole;
			console.info(`Server running in ${newRole === ServerRole.ROUTER ? 'ROUTER' : 'MODEL'} mode`);
		}
	}

	private endGrace(): void {
		if (this.graceTimer) {
			clearTimeout(this.graceTimer);
			this.graceTimer = null;
		}

		this.isConnecting = false;
	}

	private scheduleRetry(): void {
		if (this.retryTimer) return;

		this.retryTimer = setTimeout(() => {
			this.retryTimer = null;
			this.fetch({ background: true });
		}, LOADING_RETRY_INTERVAL_MS);
	}

	private startGrace(): void {
		if (this.hasHadGrace) return;

		this.hasHadGrace = true;
		this.isConnecting = true;
		this.graceTimer = setTimeout(() => this.endGrace(), SERVER_CONNECT_GRACE_MS);
	}
}

export const serverStore = new ServerStore();
