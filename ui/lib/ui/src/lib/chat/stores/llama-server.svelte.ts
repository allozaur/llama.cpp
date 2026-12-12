/**
 * serverStore - Server connection state, configuration and role detection
 *
 * Owns the connection state and properties fetched from /props, plus MODEL
 * vs ROUTER role detection and server-wide generation defaults. Uses
 * PropsService for the /props fetch.
 */

import { HTTP_STATUS, RENAMED_SETTINGS_KEYS } from '#lib/chat/constants/index.ts';
import { ServerRole } from '#lib/chat/enums/index.ts';
import { PropsService } from '#lib/chat/services/props.service.ts';
import { ApiError } from '#lib/chat/utils/index.ts';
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
	private fetchPromise: Promise<void> | null = null;
	private graceTimer: ReturnType<typeof setTimeout> | null = null;
	private hasHadGrace = false;

	private retryTimer: ReturnType<typeof setTimeout> | null = null;

	get contextSize(): number | null {
		const nCtx = this.props?.default_generation_settings?.n_ctx;

		return typeof nCtx === 'number' ? nCtx : null;
	}

	get defaultParams(): ApiLlamaCppServerProps['default_generation_settings']['params'] | null {
		return this.props?.default_generation_settings?.params || null;
	}

	get isModelMode(): boolean {
		return this.role === ServerRole.MODEL;
	}

	get isRouterMode(): boolean {
		return this.role === ServerRole.ROUTER;
	}

	/**
	 * Reading it keeps the server watched; it changes when the server restarted or answers with
	 * other props, for a caller to refetch what depends on them (its tools, its models).
	 */
	get revision(): number {
		this.#watch();

		return this.#revision;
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
	 * Ask the server now; the watch's timer, a returning page and a dropped stream call it. It
	 * stays quiet: a server that is restarting is not an error to show, and while it is away the
	 * checks back off, so a restart is not met with a request every second.
	 */
	async check(): Promise<void> {
		if (this.#checking || this.fetchPromise) return;

		if (this.#unreachable && Date.now() - this.#lastFailureAt < this.#backoffMs) return;

		this.#checking = true;

		try {
			const before = fingerprintOf(this.props);
			const props = await PropsService.fetch();

			// the same answer keeps the props held: a new object would rerun all that reads them
			if (JSON.stringify(props) !== JSON.stringify(this.props)) {
				this.props = props;
				this.detectRole(props);
			}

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
	}

	/**
	 * @param background - Set by the automatic retry poll: skips the `loading` flag, so the alert's Retry button doesn't spin on every tick.
	 */
	async fetch({ background = false }: { background?: boolean } = {}): Promise<void> {
		if (this.fetchPromise) return this.fetchPromise;

		this.clearRetryTimer();

		if (!background) {
			this.loading = true;
		}

		if (this.props === null) this.startGrace();

		const fetchPromise = (async () => {
			try {
				const props = await PropsService.fetch();

				this.props = props;
				this.error = null;
				this.status = null;
				this.endGrace();
				this.detectRole(props);
			} catch (error: unknown) {
				this.error = error instanceof Error ? error.message : String(error);
				this.status = error instanceof ApiError ? error.status : null;
				console.error('Error fetching server properties:', error);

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

				this.fetchPromise = null;
			}
		})();

		this.fetchPromise = fetchPromise;
		await fetchPromise;
	}

	private startGrace(): void {
		if (this.hasHadGrace) return;

		this.hasHadGrace = true;
		this.isConnecting = true;
		this.graceTimer = setTimeout(() => this.endGrace(), SERVER_CONNECT_GRACE_MS);
	}

	private endGrace(): void {
		if (this.graceTimer) {
			clearTimeout(this.graceTimer);
			this.graceTimer = null;
		}

		this.isConnecting = false;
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

	private scheduleRetry(): void {
		if (this.retryTimer) return;

		this.retryTimer = setTimeout(() => {
			this.retryTimer = null;
			this.fetch({ background: true });
		}, LOADING_RETRY_INTERVAL_MS);
	}
}

export const serverStore = new ServerStore();
