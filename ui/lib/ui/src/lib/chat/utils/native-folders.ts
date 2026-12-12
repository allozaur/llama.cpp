/**
 * The Finder's folder picker of Llama Code's macOS app (`window.llamaNative.pickFolders`), which
 * answers absolute paths, where a browser's own picker gives only a folder's name.
 */

/** Whether the page can pick folders in the Finder: it runs in Llama Code's macOS app. */
export function canPickNativeFolders(): boolean {
	return typeof window !== 'undefined' && typeof window.llamaNative?.pickFolders === 'function';
}

/** The folders chosen in the Finder, absolute paths; none when the picker was cancelled or failed. */
export async function pickNativeFolders(): Promise<string[]> {
	try {
		const picked: unknown = await window.llamaNative?.pickFolders?.();

		return Array.isArray(picked) ? picked.filter((path) => typeof path === 'string') : [];
	} catch (err) {
		console.error('[pickNativeFolders] the Finder picker failed:', err);

		return [];
	}
}
