// Regression: when the conversation's last assistant message names a model that is no
// longer available, picking an available model in the chat form must clear the submit
// button's error state. The form's selection always decides it.

import ChatFormTestWrapper from './components/ChatFormTestWrapper.svelte';
import { MessageRole, ServerRole } from '@ggml-org/llama-ui/chat/enums/index.ts';
import { conversationsStore } from '@ggml-org/llama-ui/chat/stores/conversations/index.svelte.ts';
import { serverStore } from '@ggml-org/llama-ui/chat/stores/llama-server.svelte.ts';
import { modelsStore } from '@ggml-org/llama-ui/chat/stores/models/index.svelte.ts';
import type { DatabaseMessage, ModelOption } from '@ggml-org/llama-ui/chat/types/index.ts';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';

const AVAILABLE: ModelOption = {
	capabilities: [],
	id: 'org/available:Q4_K_M',
	model: 'org/available:Q4_K_M',
	name: 'org/available:Q4_K_M'
};
const GONE = 'org/gone:Q4_K_M';

function assistantMessage(model: string): DatabaseMessage {
	return {
		children: [],
		content: 'Hello',
		convId: 'c1',
		id: 'm1',
		model,
		parent: null,
		role: MessageRole.ASSISTANT,
		timestamp: 0,
		type: 'text'
	} as DatabaseMessage;
}

function sendButton(container: HTMLElement) {
	const button = container.querySelector<HTMLButtonElement>('button[type="submit"]');

	if (!button) throw new Error('send button not rendered');

	return button;
}

const isErrorState = (button: HTMLButtonElement) => button.classList.contains('bg-surface-danger');

beforeEach(() => {
	serverStore.role = ServerRole.ROUTER;
	modelsStore.models = [AVAILABLE];
	modelsStore.clearSelection();
	conversationsStore.activeMessages = [assistantMessage(GONE)];
});

afterEach(() => {
	conversationsStore.activeMessages = [];
	modelsStore.clearSelection();
	modelsStore.models = [];
});

describe('ChatForm model availability', () => {
	it('shows the error state while the only model is the conversation one that is gone', async () => {
		const { container } = render(ChatFormTestWrapper, { initialValue: 'Hi' });

		await tick();

		const button = sendButton(container);

		expect(isErrorState(button)).toBe(true);
		expect(button.disabled).toBe(true);
	});

	it('clears the error state once an available model is selected in the form', async () => {
		const { container } = render(ChatFormTestWrapper, { initialValue: 'Hi' });

		await tick();
		await modelsStore.selectModelById(AVAILABLE.id);
		await tick();

		const button = sendButton(container);

		expect(isErrorState(button)).toBe(false);
		expect(button.disabled).toBe(false);
	});
});
