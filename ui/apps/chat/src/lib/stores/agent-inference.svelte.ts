import type { ServerAgent } from '#lib/services/server-agent.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import type { ApiModelsListResponse } from '#lib/types/index.ts';
import { bareModel, modelServerId, qualifyModel } from '#lib/utils/model-server.ts';
import { SvelteMap } from 'svelte/reactivity';

export interface InferenceServer {
	name: string;
	url: string;
	has_key: boolean;
}

// This UI-only id cannot be a configured server name. Keep a paired agent's own
// models distinct from the desktop's models, which have a local status feed.
const PAIRED = '@';

class AgentInference {
	dialog = $state<string | null>(null);
	error = $state('');
	errors = new SvelteMap<string, string>();
	listings = new SvelteMap<string, ApiModelsListResponse>();
	servers = $state<InferenceServer[]>([]);
	private client?: ServerAgent;
	private generation = 0;
	private pending = new SvelteMap<string, Promise<void>>();
	private revision = 0;

	get ownId() {
		return agentServers.active ? PAIRED : '';
	}

	get sources() {
		return [
			{ id: this.ownId, label: agentServers.activeHostName },
			...this.servers.map(({ name }) => ({ id: name, label: name }))
		];
	}

	async connect(client: ServerAgent) {
		this.client = client;

		if (this.ownId) void this.load(this.ownId, true);

		await this.refresh();
	}

	fromSession(model: string) {
		return model && !modelServerId(model) ? qualifyModel(this.ownId, model) : model;
	}

	isLoading(id: string) {
		return this.pending.has(id);
	}

	// Fetch only the source in use. An idle provider need not delay the session socket.
	async load(id: string, force = false) {
		if (!this.client || !id || !this.sources.some((source) => source.id === id)) return;

		if (this.pending.has(id)) return this.pending.get(id);

		if (!force && this.listings.has(id)) return;

		this.errors.delete(id);
		const request = this.client
			.call<ApiModelsListResponse>('inference.models', id === PAIRED ? {} : { name: id })
			.then((result) => {
				if (this.pending.get(id) !== request) return;

				if (
					!Array.isArray(result?.data) ||
					!result.data.every((item) => typeof item?.id === 'string' && item.id)
				) {
					throw new Error('Expected a list of model IDs from the server.');
				}

				this.listings.set(id, result);
			})
			.catch((error) => {
				if (this.pending.get(id) === request) this.errors.set(id, String(error));
			})
			.finally(() => {
				if (this.pending.get(id) === request) this.pending.delete(id);
			});

		this.pending.set(id, request);
		await request;
	}

	async refresh() {
		if (!this.client) return;

		const revision = ++this.revision;

		try {
			const servers = await this.client.call<InferenceServer[]>('inference.servers.list');

			if (revision !== this.revision) return;

			this.update(servers);
		} catch (error) {
			if (revision === this.revision) this.error = String(error);
		}
	}

	async remove(name: string) {
		await this.change('inference.servers.remove', { name });
	}

	reset() {
		this.generation++;
		this.revision++;
		this.client = undefined;
		this.servers = [];
		this.dialog = null;
		this.listings.clear();
		this.errors.clear();
		this.pending.clear();
		this.error = '';
	}

	async save(name: string, url: string, key?: string) {
		await this.change('inference.servers.save', { api_key: key, name, url });
		await this.load(name);
	}

	toSession(model: string) {
		return modelServerId(model) === PAIRED ? bareModel(model) : model;
	}

	private async change(method: string, params: Record<string, string | undefined>) {
		if (!this.client) throw new Error('Connect to the agent first.');

		const generation = this.generation;
		const servers = await this.client.call<InferenceServer[]>(method, params);

		if (generation !== this.generation) throw new Error('The active environment changed.');

		this.revision++;
		this.update(servers, params.name);
	}

	private update(servers: InferenceServer[], changed?: string) {
		this.error = '';
		for (const { name, url } of this.servers) {
			if (name !== changed && servers.some((server) => server.name === name && server.url === url))
				continue;

			this.pending.delete(name);
			this.listings.delete(name);
			this.errors.delete(name);
		}
		this.servers = servers;
	}
}

export const agentInference = new AgentInference();
