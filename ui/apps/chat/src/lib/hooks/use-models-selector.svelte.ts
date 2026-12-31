import { CHAT_INPUT_FOCUS_SELECTOR } from '#lib/constants/index.ts';
import { agentInference } from '#lib/stores/agent-inference.svelte.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { deviceStore, modelsStore, serverStore, uiStore, voiceStore } from '#lib/stores/index.ts';
import type { ModelOption } from '#lib/types/models.js';
import {
	filterModelOptions,
	groupModelOptions,
	isTranscriptionOnlyModel,
	type ModelItem,
	modelServerId,
	optionsByRepo
} from '#lib/utils/index.ts';
import { nameOf, repoOf } from '#lib/utils/model-names.ts';
import { onMount } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';

export interface UseModelsSelectorOptions {
	currentModel: () => string | null;
	useGlobalSelection?: () => boolean;
	onModelChange?: () =>
		| ((modelId: string, modelName: string) => Promise<boolean> | boolean | void)
		| undefined;
	onOpenChange?: (open: boolean) => void;
}

export interface UseModelsSelectorReturn {
	readonly options: ModelOption[];
	readonly servers: { id: string; label: string }[];
	readonly serverId: string;
	readonly hasDownloads: boolean;
	setServerId(id: string): void;
	readonly loading: boolean;
	readonly updating: boolean;
	readonly activeId: string | null;
	readonly emptyMessage: string;
	readonly isMultiModel: boolean;
	readonly isRouter: boolean;
	readonly serverModel: string | null;
	readonly isHighlightedCurrentModelActive: boolean;
	readonly isCurrentModelInCache: boolean;
	readonly unavailableModel: string | null;
	readonly favoriteItems: ModelItem[];
	readonly loadedItems: ModelItem[];
	readonly filteredOptions: ModelOption[];
	readonly isEmpty: boolean;
	readonly groupedFilteredOptions: ReturnType<typeof groupModelOptions>;
	readonly isLoadingModel: boolean;
	readonly searchTerm: string;
	setSearchTerm(value: string): void;
	handleSelect(modelId: string): Promise<void>;
	handleOpenChange(open: boolean): void;
	isFavorite(model: string): boolean;
	getDisplayOption(): ModelOption | undefined;
}

/**
 * Shared reactive state and logic for model selection.
 *
 * Used by the model selector dropdown, which serves the desktop an anchored menu
 * and the phone a bottom drawer, to avoid duplicating store derivations,
 * selection handling, and model loading.
 */
export function useModelsSelector(opts: UseModelsSelectorOptions): UseModelsSelectorReturn {
	let isLoadingModel = $state(false);
	let searchTerm = $state('');
	let pickedServer = $state<string>();

	const options = $derived(
		modelsStore.models.filter((option) => {
			const modelProps = modelsStore.props.getModelProps(option.model);

			return modelProps?.ui !== false;
		})
	);
	const loading = $derived(modelsStore.loading);
	const updating = $derived(modelsStore.updating);
	const activeId = $derived(modelsStore.selectedModelId);
	// a lone llama.cpp server without a router has nothing to choose from
	const isRouter = $derived(serverStore.isRouterMode);
	const serverModel = $derived(modelsStore.singleModelName);
	const currentModel = $derived(opts.currentModel());
	const onModelChange = $derived(opts.onModelChange?.());
	const isHighlightedCurrentModelActive = $derived.by(() => {
		if (!isRouter || !currentModel) return false;

		const currentOption = options.find((option) => option.model === currentModel);

		return currentOption ? currentOption.id === activeId : false;
	});
	const isCurrentModelInCache = $derived.by(() => {
		if (!isRouter || !currentModel) return true;

		return options.some((option) => option.model === currentModel);
	});
	// The trigger still resolves hidden models and downloads. The desktop menu gives downloads their own rows.
	const visibleOptions = $derived(
		options.filter(
			(option) =>
				!modelsStore.isHidden(option.id) &&
				(deviceStore.isMobile || !modelsStore.status.isDownloadInProgress(option.model))
		)
	);
	// Keep every source in reach even when the search matches only one of them.
	const downloading = $derived(
		!deviceStore.isMobile &&
			modelsStore.status.getDownloadEntries().some((entry) => !entry.isPaused)
	);
	const servers = $derived.by(() => {
		if (agentMode.server) return agentInference.sources;

		if (!agentServers.list.length) return [];

		const ids = new SvelteSet(visibleOptions.map((option) => modelServerId(option.model)));

		if (downloading) ids.add('');

		return [
			{ id: '', label: agentServers.homeLabel },
			...agentServers.list.map((server) => ({
				id: agentServers.id(server),
				label: agentServers.label(server)
			}))
		].filter((server) => ids.has(server.id));
	});
	const serverId = $derived.by(() => {
		const preferred = pickedServer ?? modelServerId(currentModel ?? activeId);

		return servers.some((server) => server.id === preferred) ? preferred : (servers[0]?.id ?? '');
	});
	const serverOptions = $derived(
		servers.length > 1
			? visibleOptions.filter((option) => modelServerId(option.model) === serverId)
			: visibleOptions
	);
	const filteredOptions = $derived(filterModelOptions(serverOptions, searchTerm));
	// a section takes a model with all the quants it has: one of them loaded, or a heart on any of
	// them, places the whole family, so a model is never listed twice under two different heads
	const repos = $derived(optionsByRepo(filteredOptions));
	const loadedItems = $derived(
		[...repos.values()]
			.filter((quants) => quants.some((option) => modelsStore.isModelLoaded(option.model)))
			.flatMap((quants) => quants.map((option) => ({ option })))
	);
	const loadedRepos = $derived(new SvelteSet(loadedItems.map((item) => repoOf(item.option.model))));
	// a favorite is a model too, so it brings the quants it has along; a family already shown among
	// the loaded ones stays there
	const favoriteItems = $derived(
		[...repos.values()]
			.filter(
				(quants) =>
					!loadedRepos.has(repoOf(quants[0].model)) &&
					quants.some((option) => modelsStore.isFavorite(option.model))
			)
			.flatMap((quants) => quants.map((option) => ({ option })))
	);
	const favoriteRepos = $derived(
		new SvelteSet(favoriteItems.map((item) => repoOf(item.option.model)))
	);
	// loaded models and favorites are listed once, at the top: the sections skip both
	const sectionOptions = $derived(
		filteredOptions.filter(
			(option) => !loadedRepos.has(repoOf(option.model)) && !favoriteRepos.has(repoOf(option.model))
		)
	);
	const groupedFilteredOptions = $derived(groupModelOptions(sectionOptions));
	const isEmpty = $derived(
		filteredOptions.length === 0 && favoriteItems.length === 0 && loadedItems.length === 0
	);
	const emptyMessage = $derived(
		agentMode.server && agentInference.isLoading(serverId)
			? 'Loading models...'
			: agentMode.server && agentInference.errors.has(serverId)
				? 'Could not load models. Check the server URL and API key.'
				: searchTerm
					? 'No models found.'
					: 'No models yet.'
	);

	onMount(() => {
		modelsStore.fetch().catch((error) => {
			console.error('Unable to load models:', error);
		});
	});

	function handleOpenChange(open: boolean) {
		if (loading || updating) return;

		// a single-model desktop server has no list: the trigger opens the manager
		// instead. a phone has no manager, so its drawer opens with the one model
		if (!isRouter && !deviceStore.isMobile) {
			if (open) uiStore.openModelsManager();

			return;
		}

		searchTerm = '';

		if (open) pickedServer = undefined;

		if (open && isRouter) {
			modelsStore.props.fetchModalitiesForLoadedModels();

			// an added server has no status feed here: its list is asked for when it is looked at
			if (agentMode.server) {
				void agentInference.refresh().then(() => agentInference.load(serverId, true));
			} else void agentServers.refreshAll();
		}

		opts.onOpenChange?.(open);
	}

	async function handleSelect(modelId: string) {
		const option = options.find((opt) => opt.id === modelId);

		if (!option) return;

		if (isTranscriptionOnlyModel(option.model)) {
			voiceStore.useForDictation(option.model);
			handleOpenChange(false);

			return;
		}

		let shouldCloseMenu = true;

		if (onModelChange) {
			const result = await onModelChange(option.id, option.model);

			if (result === false) {
				shouldCloseMenu = false;
			}
		} else {
			await modelsStore.selectModelById(option.id, { recordRecent: true });
		}

		if (shouldCloseMenu) {
			handleOpenChange(false);

			requestAnimationFrame(() => {
				const input = document.querySelector<HTMLElement>(CHAT_INPUT_FOCUS_SELECTOR);

				input?.focus({ preventScroll: true });
			});
		}

		// only the built-in server loads on request, and only in router mode; a model
		// that is already loading is only selected, not loaded a second time
		if (
			!onModelChange &&
			isRouter &&
			(!agentMode.server || (serverStore.isHomeRouter && !modelServerId(option.model))) &&
			!modelsStore.isModelLoaded(option.model) &&
			!modelsStore.isModelLoading(option.model)
		) {
			isLoadingModel = true;

			modelsStore.status
				.load(option.model)
				.catch((error) => console.error('Failed to load model:', error))
				.finally(() => (isLoadingModel = false));
		}
	}

	function getDisplayOption(): ModelOption | undefined {
		if (!isRouter) {
			const displayModel = serverModel || currentModel;

			if (displayModel) {
				return {
					capabilities: [],
					id: serverModel ? 'current' : 'offline-current',
					model: displayModel,
					name: nameOf(displayModel)
				};
			}

			return undefined;
		}

		if (currentModel) {
			if (!isCurrentModelInCache) {
				return {
					capabilities: [],
					id: 'not-in-cache',
					model: currentModel,
					name: nameOf(currentModel)
				};
			}

			return options.find((option) => option.model === currentModel);
		}

		if (activeId) {
			return options.find((option) => option.id === activeId);
		}

		return undefined;
	}

	return {
		get activeId() {
			return activeId;
		},

		get emptyMessage() {
			return emptyMessage;
		},

		get favoriteItems() {
			return favoriteItems;
		},
		get filteredOptions() {
			return filteredOptions;
		},

		getDisplayOption,

		get groupedFilteredOptions() {
			return groupedFilteredOptions;
		},

		handleOpenChange,

		handleSelect,

		get hasDownloads() {
			return !serverId && downloading;
		},

		get isCurrentModelInCache() {
			return isCurrentModelInCache;
		},

		get isEmpty() {
			return isEmpty;
		},

		isFavorite(model: string) {
			return modelsStore.isFavorite(model);
		},

		get isHighlightedCurrentModelActive() {
			return isHighlightedCurrentModelActive;
		},

		get isLoadingModel() {
			return isLoadingModel;
		},

		get isMultiModel() {
			return isRouter;
		},

		get isRouter() {
			return isRouter;
		},

		get loadedItems() {
			return loadedItems;
		},

		get loading() {
			return loading;
		},

		get options() {
			return options;
		},

		get searchTerm() {
			return searchTerm;
		},

		get serverId() {
			return serverId;
		},

		get serverModel() {
			return serverModel;
		},

		get servers() {
			return servers;
		},

		setSearchTerm(value: string) {
			searchTerm = value;
		},

		setServerId(id: string) {
			pickedServer = id;

			if (agentMode.server) void agentInference.load(id);
		},

		get unavailableModel() {
			if (
				!currentModel ||
				(agentMode.server && agentInference.isLoading(serverId)) ||
				isCurrentModelInCache ||
				(servers.length > 1 && modelServerId(currentModel) !== serverId)
			)
				return null;

			return !deviceStore.isMobile && modelsStore.status.isDownloadInProgress(currentModel)
				? null
				: currentModel;
		},

		get updating() {
			return updating;
		}
	};
}
