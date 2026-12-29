import '../../src/app.css';
import ModelsSelectorWrapper from './components/ModelsSelectorWrapper.svelte';
import { ReasoningEffort, ServerRole } from '#lib/enums/index.ts';
import { conversationsStore, modelsStore, serverStore } from '#lib/stores/index.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const currentModel = 'org/Atlas-8B:Q4_K_M';

beforeEach(async () => {
	await page.viewport(390, 844);
	serverStore.role = ServerRole.ROUTER;
	vi.spyOn(modelsStore, 'fetch').mockResolvedValue(undefined);
	vi.spyOn(modelsStore.props, 'fetchModalitiesForLoadedModels').mockResolvedValue(undefined);
	modelsStore.models = [
		{ capabilities: [], id: currentModel, model: currentModel, name: currentModel }
	];
});

afterEach(async () => {
	vi.restoreAllMocks();
	modelsStore.models = [];
	await page.viewport(1280, 900);
});

it('picks the effort inside the model sheet and updates the combined phone trigger', async () => {
	let effort = $state(ReasoningEffort.MEDIUM);

	vi.spyOn(conversationsStore.preferences, 'getReasoningEffort').mockImplementation(() => effort);
	vi.spyOn(conversationsStore.preferences, 'setReasoningEffort').mockImplementation(
		async (value) => {
			effort = value;
		}
	);
	const screen = render(ModelsSelectorWrapper, { currentModel, showReasoning: true });
	const trigger = screen.getByRole('button');

	await expect.element(trigger).toHaveTextContent('Atlas');
	await expect.element(trigger).toHaveTextContent('Medium');
	const button = trigger.element();

	await trigger.click();
	const sheet = page.getByRole('dialog');

	await sheet.getByRole('button', { name: /Reasoning effort/ }).click();
	await expect.element(sheet.getByRole('button', { name: /^Off/ })).toBeVisible();
	await expect.element(sheet.getByRole('button', { name: /^Max/ })).toBeVisible();
	await sheet.getByRole('button', { name: /^High/ }).click();
	await expect.element(sheet.getByRole('button', { name: /Reasoning effort High/ })).toBeVisible();
	await expect.poll(() => button.textContent).toContain('High');
	await expect.element(sheet.getByRole('button', { name: /^Off/ })).not.toBeInTheDocument();
});

it('keeps reasoning out of model pickers without the chat control', async () => {
	const screen = render(ModelsSelectorWrapper, { currentModel });

	await screen.getByRole('button').click();
	await expect.element(page.getByRole('dialog').getByText('All models')).toBeVisible();
	await expect.element(page.getByText('Reasoning effort')).not.toBeInTheDocument();
});
