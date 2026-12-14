import { chatAppConfig } from '../../lib/ui/src/lib/chat/build/chat-app.ts';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { build } from 'esbuild';
import { dirname } from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv, mergeConfig, searchForWorkspaceRoot, transformWithOxc } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * Llama Code: Llama Chat's pages and stores (ui/lib/ui/src/lib/chat) with llama-server's own
 * tools, built as a static app that the native app (macos/) bundles and serves. `npm run dev`
 * serves it against llama-server (VITE_PUBLIC_SERVER_ORIGIN, by default http://localhost:9931).
 */
export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'VITE_PUBLIC_');

	return mergeConfig(chatAppConfig({ appDir: __dirname, env, esbuild: build, transformWithOxc }), {
		define: {
			'import.meta.env.VITE_PUBLIC_APP_NAME': JSON.stringify('Llama Code'),
			'import.meta.env.VITE_PUBLIC_ADVANCED': JSON.stringify('true'),
			'import.meta.env.VITE_PUBLIC_SERVER_TOOLS': JSON.stringify('true')
		},

		plugins: [
			tailwindcss(),
			sveltekit({
				adapter: adapter({ fallback: 'index.html', pages: 'dist', assets: 'dist', strict: true }),
				output: { bundleStrategy: 'split' },
				paths: { relative: true },
				preprocess: [vitePreprocess()],
				router: { type: 'hash' },
				// the native app is its shell: no service worker, no install prompt
				serviceWorker: { register: false }
			})
		],

		server: { fs: { allow: [searchForWorkspaceRoot(process.cwd())] } }
	});
});
