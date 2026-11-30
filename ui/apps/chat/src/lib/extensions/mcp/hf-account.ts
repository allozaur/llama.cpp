/**
 * The Hugging Face account as a way to sign in to the Hub's MCP server.
 *
 * Signing in with Hugging Face is what lets the Hub's MCP server act for the user: once signed
 * in, the server takes the account's token as a Bearer header and answers for that user, with
 * no switch to turn on. Only the Hub's own MCP endpoint ever gets the token.
 */

import { HUGGING_FACE_ENABLED } from '#lib/constants/app.constants.ts';
import { HUGGING_FACE_MCP_SCOPE } from '#lib/constants/huggingface-account.constants.ts';
import { huggingFace } from '#lib/stores/huggingface.svelte.ts';

const HUB_MCP_HOSTS: ReadonlySet<string> = new Set(['hf.co', 'huggingface.co']);
const HUB_MCP_PATH = '/mcp';
/**
 * Query keys the endpoint may carry and still be the one that is handed the token: `login` asks
 * for a sign-in, `bouquet` picks one of the server's own tool sets. Any other key, `gradio`
 * among them (it names a Space the server hands the token to), is not the endpoint.
 */
const HUB_MCP_QUERY_KEYS: ReadonlySet<string> = new Set(['login', 'bouquet']);
const AUTHORIZATION_HEADER = 'authorization';
const BEARER_PREFIX = 'Bearer ';

/** What a server needs to say, to be given the account's token. */
export interface HuggingFaceAccountServer {
	headers?: string;
	url: string;
}

/** Whether a URL is the Hub's MCP endpoint: https, one of its hosts, `/mcp`, and nothing else. */
export function isHuggingFaceMcpUrl(url: string): boolean {
	try {
		const parsed = new URL(url);

		if (parsed.protocol !== 'https:' || !HUB_MCP_HOSTS.has(parsed.hostname.toLowerCase())) {
			return false;
		}

		if (parsed.port || parsed.username || parsed.password) return false;

		if (parsed.pathname !== HUB_MCP_PATH) return false;

		return [...parsed.searchParams.keys()].every((key) => HUB_MCP_QUERY_KEYS.has(key));
	} catch {
		return false;
	}
}

/** Whether the server's own headers already carry an Authorization, which the account never replaces. */
function hasOwnAuthorization(headers: string | undefined): boolean {
	if (!headers?.trim()) return false;

	try {
		const parsed: unknown = JSON.parse(headers);

		return (
			typeof parsed === 'object' &&
			parsed !== null &&
			Object.keys(parsed).some((key) => key.toLowerCase() === AUTHORIZATION_HEADER)
		);
	} catch {
		return false;
	}
}

/**
 * The header that signs a server in with the account: the Bearer token, only for the Hub's MCP
 * endpoint, and never over an Authorization the user set themselves.
 */
export function huggingFaceAccountHeaders(
	server: HuggingFaceAccountServer,
	token: string | null
): Record<string, string> | undefined {
	if (!token) return undefined;

	if (!isHuggingFaceMcpUrl(server.url) || hasOwnAuthorization(server.headers)) return undefined;

	return { Authorization: `${BEARER_PREFIX}${token}` };
}

/** The account's header for a server, with the token held now. */
export function currentHuggingFaceAccountHeaders(
	server: HuggingFaceAccountServer
): Record<string, string> | undefined {
	return huggingFaceAccountHeaders(server, HUGGING_FACE_ENABLED ? huggingFace.accessToken : null);
}

/** Renews the account's token when it is due, so the next connection is built with a live one. */
export async function refreshHuggingFaceAccount(server: HuggingFaceAccountServer): Promise<void> {
	if (!HUGGING_FACE_ENABLED || !isHuggingFaceMcpUrl(server.url)) return;

	try {
		await huggingFace.freshToken();
	} catch {
		// a failed renewal leaves the old token, which the server refuses: the card says so
	}
}

/** Signs the Hugging Face account out, forgetting its tokens: the Hub's MCP connector was removed. */
export function signOutHuggingFaceAccount(): void {
	// signed out even when the account was never looked up: stored tokens go either way
	if (!HUGGING_FACE_ENABLED) return;

	huggingFace.signOut();
}

/** Whether the account is signed in and its token lets the Hub's MCP server act for it. */
export function huggingFaceAccountCanSignIn(): boolean {
	return (
		HUGGING_FACE_ENABLED && huggingFace.user !== null && huggingFace.grants(HUGGING_FACE_MCP_SCOPE)
	);
}
