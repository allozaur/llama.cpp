import { serverUrl } from './server-config';
import { error } from '@sveltejs/kit';
import { HEADERS } from '#lib/constants/index.ts';
import { MimeTypeApplication } from '#lib/enums/index.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import { browser } from '$app/env';

const HTTP_UNAUTHORIZED_STATUSES: readonly number[] = [401, 403];

/**
 * Validates the API key from the server store's `/props` fetch (the only one),
 * so a 401/403 there asks for the key.
 * Throws SvelteKit errors for authentication failures.
 */
export async function validateApiKey(): Promise<void> {
	if (!browser) {
		return;
	}

	const apiKey = settingsStore.config.apiKey;

	// Fetched even without a stored key: on a server started with --api-key the
	// unauthenticated request returns 401 and surfaces the API key splash, which
	// is the onboarding path for entering the key.
	await serverStore.fetch();

	if (serverStore.status !== null && HTTP_UNAUTHORIZED_STATUSES.includes(serverStore.status)) {
		serverStore.asksForApiKey = true;

		throw error(401, 'Access denied');
	}

	if (!serverStore.props) {
		console.warn('Cannot read server properties for API key validation:', serverStore.error);

		return;
	}

	if (!apiKey) {
		serverStore.asksForApiKey = false;
	} else if (serverStore.asksForApiKey === null) {
		try {
			// the stored key got in; whether the server needs one at all takes a request without it, once
			const open = await fetch(serverUrl('/props'), {
				headers: { [HEADERS.CONTENT_TYPE]: MimeTypeApplication.JSON }
			});

			serverStore.asksForApiKey = HTTP_UNAUTHORIZED_STATUSES.includes(open.status);
		} catch (err) {
			console.warn('Cannot connect to server for API key validation:', err);
		}
	}
}
