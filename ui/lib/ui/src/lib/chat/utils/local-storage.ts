/**
 * Values kept in localStorage, read and written without a throw: on the server, in a browser that
 * denies storage and for a value that does not parse, a read finds nothing and a write does nothing.
 */

function storage(): Storage | null {
	try {
		return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
	} catch {
		return null;
	}
}

/** The text kept under a key; null when there is none. */
export function readStoredText(key: string): string | null {
	try {
		return storage()?.getItem(key) ?? null;
	} catch {
		return null;
	}
}

/** Keeps a text under a key, or forgets the key with null. */
export function writeStoredText(key: string, value: string | null): void {
	try {
		if (value === null) storage()?.removeItem(key);
		else storage()?.setItem(key, value);
	} catch {
		// storage unavailable or full: the value lasts for this page only
	}
}

/** The JSON value kept under a key; undefined when there is none or it does not parse. */
export function readStoredJson(key: string): unknown {
	const text = readStoredText(key);

	if (text === null) return undefined;

	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** Keeps a value under a key as JSON. */
export function writeStoredJson(key: string, value: unknown): void {
	writeStoredText(key, JSON.stringify(value));
}
