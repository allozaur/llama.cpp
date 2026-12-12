import { chatAppConfig } from '../../lib/ui/src/lib/chat/build/chat-app.ts';
import { pwaManifestPlugin } from './scripts/vite-plugin-pwa-manifest.ts';
import { relativizeBasePlugin } from './scripts/vite-plugin-relativize-base.ts';
import { splashScreenPlugin } from './scripts/vite-plugin-splash-screen.ts';
import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { playwright } from '@vitest/browser-playwright';
import { build } from 'esbuild';
import { mdsvex } from 'mdsvex';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv, mergeConfig, searchForWorkspaceRoot, transformWithOxc } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const browserBaseConfig: any = {
	enabled: true,
	instances: [{ browser: 'chromium' }],
	// CI runs the bundled Chromium without its sandbox, which the runners can't start;
	// locally, the installed (auto-updated) Chrome with its sandbox on, see playwright.config.ts
	provider: playwright({
		launchOptions: process.env.CI
			? { args: ['--no-sandbox'] }
			: { channel: 'chrome', chromiumSandbox: true }
	})
};
// CMake sets LLAMA_UI_OUT_DIR to the staging dir under the build tree; manual
// `npm run build` runs without the env var default to ./dist.
const outDir = process.env.LLAMA_UI_OUT_DIR ?? './dist';

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'VITE_PUBLIC_');

	return mergeConfig(chatAppConfig({ appDir: __dirname, env, esbuild: build, transformWithOxc }), {
		plugins: [
			tailwindcss(),
			sveltekit({
				adapter: adapter({
					assets: outDir,
					fallback: 'index.html',
					pages: outDir,
					precompress: false,
					strict: true
				}),
				extensions: ['.svelte', '.svx'],
				output: { bundleStrategy: 'split' },
				paths: { relative: true },
				// Consult https://svelte.dev/docs/kit/integrations
				// for more information about preprocessors
				// mdsvex is for content pages we write ourselves (e.g. release notes reachable from the
				// chat app): .svx files compiled to components at build time. No page uses it yet.
				// It can't render chat input or messages, which are typed at runtime and go through
				// the remark/rehype pipeline in MarkdownContent instead.
				preprocess: [vitePreprocess(), mdsvex()],
				router: { type: 'hash' },
				// registered by usePwa() so the update prompt can drive it
				serviceWorker: { register: false }
			}),
			pwaManifestPlugin(),
			splashScreenPlugin(),
			relativizeBasePlugin()
		],

		server: {
			fs: { allow: [searchForWorkspaceRoot(process.cwd()), resolve(__dirname, 'tests')] }
		},

		test: {
			projects: [
				{
					extends: './vite.config.ts',
					test: {
						browser: browserBaseConfig,
						// the tests cover llama-server's tools too: Llama Code's build, see SERVER_TOOLS_ENABLED
						env: { VITE_PUBLIC_ADVANCED: 'true', VITE_PUBLIC_SERVER_TOOLS: 'true' },
						include: ['tests/client/**/*.svelte.{test,spec}.{js,ts}'],
						name: 'client',
						setupFiles: ['./vitest-setup-client.ts']
					}
				},

				{
					extends: './vite.config.ts',
					test: {
						env: { VITE_PUBLIC_ADVANCED: 'true', VITE_PUBLIC_SERVER_TOOLS: 'true' },
						environment: 'node',
						include: ['tests/unit/**/*.{test,spec}.{js,ts}'],
						name: 'unit'
					}
				},

				{
					extends: './vite.config.ts',
					plugins: [
						storybookTest({
							storybookScript: 'pnpm run storybook --no-open'
						})
					],
					test: {
						browser: { ...browserBaseConfig, instances: [{ browser: 'chromium', headless: true }] },
						// Llama UI's stories, shown in this Storybook too, are tested by the library itself (ui/lib/ui)
						exclude: ['../../lib/ui/tests/**'],
						name: 'ui'
					}
				}
			]
		}
	});
});
