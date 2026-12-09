/**
 * CORS Proxy utility for routing requests through llama-server's CORS proxy.
 */

import { apiUrl } from './api-base';
import { CORS_PROXY, CORS_PROXY_ENDPOINT, LOCAL_BACKEND_ID } from '#lib/constants/index.ts';

/**
 * Build a proxied URL that routes through llama-server's CORS proxy.
 * @param targetUrl - The original URL to proxy
 * @returns URL pointing to the CORS proxy with target encoded
 */
export function buildProxiedUrl(targetUrl: string): URL {
	// the proxy is the llama-server serving this UI, never the active remote server:
	// proxied MCP traffic and its headers must not pass through someone else's machine
	const proxyPath = apiUrl(CORS_PROXY_ENDPOINT, LOCAL_BACKEND_ID);
	const proxyUrl = new URL(proxyPath, window.location.origin);

	proxyUrl.searchParams.set(CORS_PROXY.URL_PARAM, targetUrl);

	return proxyUrl;
}
