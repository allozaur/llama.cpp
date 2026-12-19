import { HEADERS } from '#lib/constants/index.ts';
import { MimeTypeApplication } from '#lib/enums/index.ts';
import { settingsStore } from '#lib/stores/settings/index.svelte.ts';
import { modelServerId } from '#lib/utils/model-server.ts';

/**
 * Get authorization headers for API requests
 * Includes Bearer token if API key is configured
 */
export function getAuthHeaders(model?: string | null): Record<string, string> {
	// a model of an added server, or of one no longer added, never gets the app's own key
	if (modelServerId(model)) return {};

	const currentConfig = settingsStore.config;
	const apiKey = currentConfig.apiKey?.toString().trim();

	return apiKey ? { [HEADERS.AUTHORIZATION]: `${HEADERS.BEARER}${apiKey}` } : {};
}

/**
 * Get standard JSON headers with optional authorization
 */
export function getJsonHeaders(model?: string | null): Record<string, string> {
	return {
		[HEADERS.CONTENT_TYPE]: MimeTypeApplication.JSON,
		...getAuthHeaders(model)
	};
}
