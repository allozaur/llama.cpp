import '../../src/app.css';
import ModelsSelectorWrapper from './components/ModelsSelectorWrapper.svelte';
import DialogAgentServerAdd from '#lib/components/app/dialogs/DialogAgentServerAdd.svelte';
import { ServerRole } from '#lib/enums/index.ts';
import { PropsService } from '#lib/services/props.service.ts';
import type { ServerAgent } from '#lib/services/server-agent.ts';
import { agentInference } from '#lib/stores/agent-inference.svelte.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { serverStore } from '#lib/stores/llama-server.svelte.ts';
import { modelsStore } from '#lib/stores/models/index.svelte.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const studio = { base: 'https://studio.example', name: 'Studio', token: 'test' };
const provider = { has_key: true, name: 'router', url: 'https://example.test/api/v1' };
const remote = 'org/Beta-8B:Q4_K_M';
const named = 'router::' + remote;

function client(call: ReturnType<typeof vi.fn>) {
	return { call } as unknown as ServerAgent;
}

beforeEach(async () => {
	await page.viewport(1280, 900);
	serverStore.role = ServerRole.MODEL;
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	vi.spyOn(modelsStore, 'fetch').mockResolvedValue(undefined);
	vi.spyOn(modelsStore.props, 'fetchModalitiesForLoadedModels').mockResolvedValue(undefined);
	agentServers.list = [studio];
});

afterEach(async () => {
	agentInference.reset();
	modelsStore.clearSelection();
	agentServers.activeBase = '';
	agentServers.list = [];
	modelsStore.homeModels = [];
	vi.restoreAllMocks();
	await page.viewport(1280, 900);
});

it.each([1280, 390])(
	'picks a named model on an agent without local models at %i px',
	async (width) => {
		await page.viewport(width, 900);
		const props = vi.spyOn(PropsService, 'fetchForModel');
		const load = vi.spyOn(modelsStore.status, 'load');
		const call = vi.fn(async (method: string) =>
			method === 'inference.servers.list' ? [provider] : { data: [{ id: remote }] }
		);

		await agentInference.connect(client(call));
		const screen = render(ModelsSelectorWrapper);

		await screen.getByText('Select model').click();
		await expect.element(page.getByRole('button', { name: 'Studio' })).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'router' }).click();
		await page.getByText('Beta').first().click();
		await expect.poll(() => modelsStore.selectedModelName).toBe(named);
		expect(call).toHaveBeenCalledWith('inference.models', { name: 'router' });
		expect(agentInference.toSession(named)).toBe(named);
		expect(agentInference.fromSession(named)).toBe(named);
		expect(load).not.toHaveBeenCalled();
		expect(props).not.toHaveBeenCalled();
	}
);

it('saves a key on the active agent and never populates it on edit', async () => {
	const call = vi.fn(async (method: string) => {
		if (method === 'inference.servers.list') return [];

		if (method === 'inference.servers.save') return [provider];

		return { data: [{ id: remote }] };
	});

	await agentInference.connect(client(call));
	const screen = render(ModelsSelectorWrapper);

	render(DialogAgentServerAdd);
	await screen.getByText('Select model').click();
	await page.getByRole('button', { name: 'Inference servers' }).click();
	await page.getByPlaceholder('studio').fill(provider.name);
	await page.getByPlaceholder('https://example.com/v1').fill(provider.url);
	await page.getByPlaceholder('API key').fill('fake-test-key');
	await page.getByRole('button', { name: 'Save server' }).click();
	await expect.poll(() => agentInference.dialog).toBeNull();
	expect(call).toHaveBeenCalledWith('inference.servers.save', {
		api_key: 'fake-test-key',
		name: provider.name,
		url: provider.url
	});
	agentInference.dialog = '';
	await page.getByRole('button', { name: 'Edit router' }).click();
	await expect.element(page.getByPlaceholder('Leave blank to keep the saved key')).toHaveValue('');
	await page.getByRole('button', { name: 'Save server' }).click();
	expect(call).toHaveBeenCalledWith('inference.servers.save', {
		api_key: undefined,
		name: provider.name,
		url: provider.url
	});
});

it('ignores a late reply from the previous agent, including a server with the same name', async () => {
	const old = Promise.withResolvers<unknown>();

	await agentInference.connect(
		client(
			vi.fn(async (method: string) =>
				method === 'inference.servers.list' ? [provider] : old.promise
			)
		)
	);
	const pending = agentInference.load('router');

	agentInference.reset();
	agentServers.activeBase = studio.base;
	modelsStore.homeModels = [{ capabilities: [], id: 'home', model: 'home', name: 'home' }];
	const call = vi.fn(async (method: string, params?: { name?: string }) =>
		method === 'inference.servers.list'
			? [provider]
			: { data: [{ id: params?.name ? 'new' : 'own' }] }
	);

	await agentInference.connect(client(call));
	await agentInference.load('router');
	old.resolve({ data: [{ id: 'old' }] });
	await pending;
	expect(agentInference.toSession(agentInference.fromSession('own'))).toBe('own');
	expect(modelsStore.models.map((m) => agentInference.toSession(m.model))).toEqual([
		'own',
		'router::new'
	]);
	expect(call).toHaveBeenCalledWith('inference.models', {});
});
