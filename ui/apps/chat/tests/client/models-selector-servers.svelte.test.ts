import '../../src/app.css';
import ModelsSelectorWrapper from './components/ModelsSelectorWrapper.svelte';
import { ServerRole } from '#lib/enums/index.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';
import { modelsStore } from '#lib/stores/models/index.svelte.ts';
import { uiStore } from '#lib/stores/ui.svelte.ts';
import { qualifyModel } from '#lib/utils/model-server.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const studio = { base: 'https://studio.example', name: 'Studio' };
const local = 'org/Alpha-8B:Q4_K_M';
const remote = 'org/Beta-8B:Q4_K_M';
const currentModel = qualifyModel(agentServers.id(studio), remote);
const option = (model: string) => ({ capabilities: [], id: model, model, name: model });

beforeEach(async () => {
	await page.viewport(1280, 900);
	serverStore.role = ServerRole.ROUTER;
	vi.spyOn(modelsStore, 'fetch').mockResolvedValue(undefined);
	vi.spyOn(agentServers, 'refreshAll').mockResolvedValue(undefined);
	vi.spyOn(modelsStore.props, 'fetchModalitiesForLoadedModels').mockResolvedValue(undefined);
	vi.spyOn(uiStore, 'isModelsManagerShown', 'get').mockReturnValue(false);
	agentServers.list = [studio];
	agentServers.states = {
		[studio.base]: { agent: true, models: { data: [{ id: remote }] } as never }
	};
	modelsStore.models = [option(local)];
});

afterEach(async () => {
	vi.restoreAllMocks();
	agentServers.list = [];
	agentServers.states = {};
	modelsStore.models = [];
	await page.viewport(1280, 900);
});

it('opens on the current model server and keeps the query while changing servers', async () => {
	const onModelChange = vi.fn().mockReturnValue(false);
	const screen = render(ModelsSelectorWrapper, { currentModel, onModelChange });

	await screen.getByRole('button').click();
	await expect
		.element(page.getByRole('button', { name: 'Studio' }))
		.toHaveAttribute('aria-pressed', 'true');
	await expect.element(page.getByRole('option')).toHaveTextContent('Beta');

	const search = page.getByPlaceholder('Search models...');

	await search.fill('Alpha');
	await expect.element(page.getByText('No models found.')).toBeVisible();
	await page.getByRole('button', { name: 'Local' }).click();
	await expect.element(search).toHaveValue('Alpha');
	await expect.element(page.getByRole('option')).toHaveTextContent('Alpha');
	expect(onModelChange).not.toHaveBeenCalled();
	await page.getByRole('option').click();
	expect(onModelChange).toHaveBeenCalledWith(local, local);
});

it('keeps downloads on the local chip', async () => {
	vi.spyOn(modelsStore.status, 'getDownloadEntries').mockReturnValue([
		{ isPaused: false, progress: null, repoWithTag: 'org/Gamma-8B:Q4_K_M' }
	]);
	const screen = render(ModelsSelectorWrapper, { currentModel });

	await screen.getByRole('button').click();
	const pause = page.getByRole('button', { name: 'Pause downloading' });

	await expect.element(pause).not.toBeInTheDocument();
	await page.getByRole('button', { name: 'Local' }).click();
	await expect.element(pause).toBeInTheDocument();
});

it('shows models on a phone even when the chosen server has no recent picks', async () => {
	await page.viewport(390, 844);
	const screen = render(ModelsSelectorWrapper, { currentModel });

	await screen.getByRole('button').click();
	const sheet = page.getByRole('dialog');

	await expect.element(sheet.getByRole('button', { name: /Beta/ })).toBeVisible();
	const providers = sheet.getByRole('group', { name: 'Model server' });
	const search = sheet.getByPlaceholder('Search models');

	await expect.element(providers).not.toBeInTheDocument();
	await search.fill('Beta');
	await expect.element(providers).not.toBeInTheDocument();
	await search.fill('');
	await sheet.getByRole('button', { name: 'All models' }).click();
	await expect.element(providers).toBeVisible();
	await sheet.getByRole('button', { name: 'Local' }).click();
	await expect.element(sheet.getByRole('button', { name: /Alpha/ })).toBeVisible();
	await sheet.getByRole('button', { name: 'Studio' }).click();
	await expect.element(sheet.getByRole('button', { name: /Beta/ })).toBeVisible();
	await expect.element(sheet.getByRole('button', { name: /Alpha/ })).not.toBeInTheDocument();
});

it('hides the chips for one server and leaves space under the last row without a footer', async () => {
	agentServers.list = [];
	modelsStore.models = Array.from({ length: 25 }, (_, i) => option(`org/Test${i}-8B:Q4_K_M`));
	const screen = render(ModelsSelectorWrapper);

	await screen.getByRole('button').click();
	const last = page.getByRole('option').last();

	await expect.element(last).toBeInTheDocument();
	await expect.element(page.getByRole('group', { name: 'Model server' })).not.toBeInTheDocument();
	const scrollport = page.getByRole('menu').element().querySelector('.overflow-y-auto')!;

	expect(scrollport.scrollHeight).toBeGreaterThan(scrollport.clientHeight);
	scrollport.scrollTop = scrollport.scrollHeight;
	await expect
		.poll(
			() =>
				scrollport.getBoundingClientRect().bottom - last.element().getBoundingClientRect().bottom
		)
		.toBeGreaterThan(4);
});
