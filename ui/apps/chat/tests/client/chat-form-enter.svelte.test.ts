// Guards the Enter-key contract of the chat form: Enter sends, and Shift+Enter or
// Ctrl/Cmd+Enter adds a line (continuing lists), in the small form and in the expanded
// editor alike. With sending on Enter turned off, or on a touch screen, the two swap.

import ChatFormTestWrapper from './components/ChatFormTestWrapper.svelte';
import { EditorView } from '@codemirror/view';
import { SETTINGS_KEYS } from '@ggml-org/llama-ui/chat/constants/index.ts';
import { deviceStore } from '@ggml-org/llama-ui/chat/stores/index.ts';
import { settingsStore } from '@ggml-org/llama-ui/chat/stores/settings/index.svelte.ts';
import { tick } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

// the screen the tests start on, which the expanded ones leave
const INITIAL_VIEWPORT = { height: window.innerHeight, width: window.innerWidth };
const DESKTOP = { height: 900, width: 1280 };
// the expanded editor opens from a message of more than one row, and closes once it is empty
const EXPANDED_DRAFT = 'one\n';

async function renderForm({ expanded = false } = {}) {
	const onSubmit = vi.fn();

	// a phone has no expanded editor
	if (expanded) await page.viewport(DESKTOP.width, DESKTOP.height);

	const { container } = render(ChatFormTestWrapper, { expandable: true, onSubmit });

	await tick();

	const content = container.querySelector<HTMLElement>('.cm-content');
	const editor = content && EditorView.findFromDOM(content);

	if (!editor) throw new Error('editor not rendered');

	const draft = expanded ? EXPANDED_DRAFT : '';

	if (expanded) {
		editor.dispatch({ changes: { from: 0, insert: draft } });

		const expand = page.getByRole('button', { name: 'Expand editor' });

		await expect.element(expand).toBeVisible();
		await expand.click();
		await tick();
	}

	await userEvent.click(editor.contentDOM);
	// what the test types follows the draft
	editor.dispatch({ selection: { anchor: editor.state.doc.length } });

	return { draft, editor, onSubmit };
}

describe('ChatForm Enter', () => {
	afterEach(async () => {
		settingsStore.updateConfig(SETTINGS_KEYS.SEND_ON_ENTER, true);
		vi.restoreAllMocks();
		await page.viewport(INITIAL_VIEWPORT.width, INITIAL_VIEWPORT.height);
	});

	it.each([false, true])('sends on Enter (expanded: %s)', async (expanded) => {
		const { draft, editor, onSubmit } = await renderForm({ expanded });

		await userEvent.keyboard('hello{Enter}');
		await tick();

		expect(onSubmit).toHaveBeenCalledOnce();
		expect(editor.state.doc.toString()).toBe(`${draft}hello`);
	});

	it('sends on Enter inside a code block too', async () => {
		const { onSubmit } = await renderForm();

		await userEvent.keyboard('```js{Enter}');
		await tick();

		expect(onSubmit).toHaveBeenCalledOnce();
	});

	it.each(['Shift', 'Control', 'Meta'])('adds a line on %s+Enter', async (modifier) => {
		const { editor, onSubmit } = await renderForm();

		await userEvent.keyboard(`hello{${modifier}>}{Enter}{/${modifier}}world`);
		await tick();

		expect(onSubmit).not.toHaveBeenCalled();
		expect(editor.state.doc.toString()).toBe('hello\nworld');
	});

	it('continues a list on Shift+Enter', async () => {
		const { draft, editor, onSubmit } = await renderForm({ expanded: true });

		await userEvent.keyboard('- one{Shift>}{Enter}{/Shift}two');
		await tick();

		expect(onSubmit).not.toHaveBeenCalled();
		expect(editor.state.doc.toString()).toBe(`${draft}- one\n- two`);
	});

	it('adds a line on Enter with a touch screen', async () => {
		vi.spyOn(deviceStore, 'isTouch', 'get').mockReturnValue(true);

		const { draft, editor, onSubmit } = await renderForm({ expanded: true });

		await userEvent.keyboard('hello{Enter}world');
		await tick();

		expect(onSubmit).not.toHaveBeenCalled();
		expect(editor.state.doc.toString()).toBe(`${draft}hello\nworld`);
	});

	it('swaps the two with sending on Enter turned off', async () => {
		settingsStore.updateConfig(SETTINGS_KEYS.SEND_ON_ENTER, false);

		const { editor, onSubmit } = await renderForm();

		await userEvent.keyboard('hello{Enter}world');
		await tick();
		expect(onSubmit).not.toHaveBeenCalled();
		expect(editor.state.doc.toString()).toBe('hello\nworld');

		await userEvent.keyboard('{Control>}{Enter}{/Control}');
		await tick();
		expect(onSubmit).toHaveBeenCalledOnce();
	});
});
