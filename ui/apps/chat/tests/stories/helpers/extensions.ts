import { BUILT_IN_EXTENSIONS } from '@ggml-org/llama-ui/chat/extensions/builtin.ts';
import { extensions } from '@ggml-org/llama-ui/chat/extensions/index.ts';

let started: Promise<void> | undefined;

/**
 * Activate the built-in extensions, as the app does at startup. Storybook
 * runs this once before all stories (`.storybook/preview.ts`), so a story
 * does not call it.
 * Safe to call again: they are registered and activated once.
 */
export function activateBuiltInExtensions(): Promise<void> {
	started ??= (async () => {
		for (const manifest of BUILT_IN_EXTENSIONS) extensions.register(manifest);

		await extensions.activateAll();
	})();

	return started;
}
