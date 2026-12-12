import { buildInfoPlugin } from './vite-plugin-build-info.ts';
import { llamaUiPlugin } from './vite-plugin-llama-ui.ts';
import { nerdamerPlugin } from './vite-plugin-nerdamer.ts';
import type { build } from 'esbuild';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProxyOptions, transformWithOxc, UserConfig } from 'vite';

const UI_DIR = fileURLToPath(new URL('../../../../../../', import.meta.url));
const LLAMA_VOICE_SOURCE = resolve(UI_DIR, 'lib/voice/src');
const LLAMA_HUGGINGFACE_ROOT = resolve(UI_DIR, 'lib/huggingface');
const LLAMA_MCP_ROOT = resolve(UI_DIR, 'lib/mcp');
const LLAMA_HARNESS_ROOT = resolve(UI_DIR, 'lib/harness');
const CHAT_DIR = fileURLToPath(new URL('../', import.meta.url));
// what a chat-only build (VITE_PUBLIC_AGENTIC=false) gets in place of the harness: its trace phrasing, no loop
const LLAMA_HARNESS_CHAT_ONLY_ENTRY = resolve(CHAT_DIR, 'stores/agentic/harness-chat-only.ts');
// what a build without sharing to Hugging Face (VITE_PUBLIC_HUGGING_FACE=false) gets in place of the
// package's Svelte entry: an account that is never signed in, and components that draw nothing
const LLAMA_HUGGINGFACE_DISABLED_ENTRY = resolve(CHAT_DIR, 'stores/huggingface-disabled.ts');

export interface ChatAppOptions {
	/** The app's folder, which holds its tsconfig.json and node_modules. */
	appDir: string;
	/** The app's `VITE_PUBLIC_` variables, as `loadEnv` reads them. */
	env: Record<string, string>;
	/** The app's own Vite's and esbuild's, which the plugins call (see llamaUiPlugin for why). */
	transformWithOxc: typeof transformWithOxc;
	esbuild: typeof build;
}

/**
 * What every chat app (ui/apps/chat, ui/apps/code) builds the shared code with: Llama UI and the
 * other ui/lib packages compiled from source, their build flags, and a dev server that calls
 * llama-server (VITE_PUBLIC_SERVER_ORIGIN, by default http://localhost:9931) as its own page.
 * The app merges its own on top (mergeConfig): SvelteKit with its adapter, Tailwind and the rest.
 */
export function chatAppConfig({ appDir, env, esbuild, transformWithOxc }: ChatAppOptions): UserConfig {
	const serverOrigin = env.VITE_PUBLIC_SERVER_ORIGIN || 'http://localhost:9931';
	// A build has sharing to Hugging Face unless told otherwise: VITE_PUBLIC_HUGGING_FACE=false
	const huggingFace = env.VITE_PUBLIC_HUGGING_FACE !== 'false';
	// llama-server takes cross-origin browser requests only from --cors-origins, so the proxy
	// calls it as its own page: the Host of the server and no Origin. Sec-Fetch-Site still
	// passes through, so the server keeps refusing requests from other sites.
	const toServer = (ws = false): ProxyOptions => ({
		changeOrigin: true,
		configure: (proxy) => {
			proxy.on('proxyReq', (req) => req.removeHeader('origin'));
			proxy.on('proxyReqWs', (req) => req.removeHeader('origin'));
		},
		target: serverOrigin,
		ws
	});

	return {
		build: {
			assetsInlineLimit: 32000,
			chunkSizeWarningLimit: 3072,
			minify: true
		},

		// what the app reads as HUGGING_FACE_ENABLED, so it agrees with the alias below
		define: {
			'import.meta.env.VITE_PUBLIC_HUGGING_FACE': JSON.stringify(String(huggingFace))
		},

		plugins: [
			llamaUiPlugin(resolve(appDir, 'tsconfig.json'), transformWithOxc),
			buildInfoPlugin(),
			nerdamerPlugin(esbuild)
		],

		resolve: {
			alias: [
				// the other ui/lib packages have no build step in the repo either: the app compiles
				// them from source. Exact matches, so a package's root does not swallow its ./svelte entry
				{
					find: /^@ggml-org\/llama-voice\/svelte$/,
					replacement: resolve(LLAMA_VOICE_SOURCE, 'svelte/index.ts')
				},
				{ find: /^@ggml-org\/llama-voice$/, replacement: resolve(LLAMA_VOICE_SOURCE, 'index.ts') },
				{
					find: /^@ggml-org\/llama-huggingface\/svelte$/,
					replacement: huggingFace
						? resolve(LLAMA_HUGGINGFACE_ROOT, 'src/svelte/index.ts')
						: LLAMA_HUGGINGFACE_DISABLED_ENTRY
				},
				{
					find: /^@ggml-org\/llama-huggingface$/,
					replacement: resolve(LLAMA_HUGGINGFACE_ROOT, 'src/index.ts')
				},
				// the package's logo, which the app imports as a string (?raw)
				{
					find: /^@ggml-org\/llama-mcp\/logo\.svg/,
					replacement: resolve(LLAMA_MCP_ROOT, 'src/logo.svg')
				},
				{ find: /^@ggml-org\/llama-mcp$/, replacement: resolve(LLAMA_MCP_ROOT, 'src/index.ts') },
				{
					find: /^@ggml-org\/llama-harness\/trace$/,
					replacement: resolve(LLAMA_HARNESS_ROOT, 'src/trace/index.ts')
				},
				{
					find: /^@ggml-org\/llama-harness$/,
					replacement:
						env.VITE_PUBLIC_AGENTIC === 'false'
							? LLAMA_HARNESS_CHAT_ONLY_ENTRY
							: resolve(LLAMA_HARNESS_ROOT, 'src/index.ts')
				},
				{ find: 'katex-fonts', replacement: resolve(appDir, 'node_modules/katex/dist/fonts') }
			],
			// the MCP client's source imports the SDK, which only the app installs
			dedupe: ['@modelcontextprotocol/client']
		},

		server: {
			fs: {
				allow: [LLAMA_VOICE_SOURCE, LLAMA_HUGGINGFACE_ROOT, LLAMA_MCP_ROOT, LLAMA_HARNESS_ROOT]
			},
			headers: {
				'Cross-Origin-Embedder-Policy': 'credentialless',
				'Cross-Origin-Opener-Policy': 'same-origin'
			},
			proxy: {
				// the coding agent llama-server runs with `--agent pi`
				'/agent': toServer(),
				'/cors-proxy': toServer(),
				'/mcp': toServer(),
				'/models': toServer(),
				'/props': toServer(),
				'/slots': toServer(),
				'/storage': toServer(),
				'/tokenize': toServer(),
				'/tools': toServer(),
				// ws: realtime transcription (/v1/realtime) is a WebSocket
				'/v1': toServer(true)
			}
		}
	};
}
