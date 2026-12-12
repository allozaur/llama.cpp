/**
 * Models discover constants.
 *
 * Endpoints and settings for browsing Hugging Face models on the models page.
 */

import { HfModelSort } from '#lib/chat/enums/index.ts';

/** llama.app model catalog used as the default model list. Online-only source; the discover feature requires an internet connection anyway. */
export const MODELS_DISCOVER_CATALOG_URL = 'https://llama.app/v1/catalog.json';

/**
 * Catalog repos fetched in parallel per batch; small on purpose so the HF API
 * is not hit with the whole catalog at once.
 */
export const MODELS_DISCOVER_CATALOG_BATCH = 4;

/** Quiet time after the last keystroke before a search field searches the Hub. */
export const MODELS_DISCOVER_SEARCH_DEBOUNCE_MS = 300;

/** Matches one Hub search asks for. */
export const MODELS_DISCOVER_SEARCH_LIMIT = 50;

/** Orders a Hub search is asked in; their answers are ranked together. */
export const MODELS_DISCOVER_SEARCH_SORTS: readonly HfModelSort[] = [
	HfModelSort.TRENDING_SCORE,
	HfModelSort.LIKES,
	HfModelSort.DOWNLOADS
];
