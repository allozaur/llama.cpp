/**
 * Model state for the chat form's action bar.
 *
 * Syncs the conversation's model into the global selection (a conversation
 * opened from history names the model that produced it), falls back to a
 * loading, then the first loaded, model on a router, and exposes which
 * modalities (vision / audio / video) the active model supports.
 */

import { useActiveModelCapabilities } from './use-active-model-capabilities.svelte.ts';
import { conversationsStore, modelsStore, serverStore } from '#lib/stores/index.ts';
import type { DatabaseMessage } from '#lib/types/database.js';
import { getConversationModel } from '#lib/utils/index.ts';
import { getChatFormModelState } from '#lib/utils/model-selection.ts';

export function useChatFormModel() {
	const isRouter = $derived(serverStore.isRouterMode);
	const conversationModel = $derived(
		getConversationModel(conversationsStore.activeMessages as DatabaseMessage[])
	);

	let lastSyncedConversationModel: string | null = null;

	// the conversation's model wins while it names one: opening a history chat
	// points the selection at the model that produced it
	$effect(() => {
		if (conversationModel && conversationModel !== lastSyncedConversationModel) {
			if (modelsStore.models.some((m) => m.model === conversationModel)) {
				modelsStore.selectModelByName(conversationModel);
			} else {
				modelsStore.clearSelection();
			}

			lastSyncedConversationModel = conversationModel;
		} else if (
			isRouter &&
			!modelsStore.selectedModelId &&
			conversationsStore.activeMessages.length > 0 &&
			!conversationModel
		) {
			lastSyncedConversationModel = null;
			// a model that is loading wins over one that is already up; a model the
			// selector doesn't list is never picked
			const visible = modelsStore.getVisibleModels();
			const first =
				visible.find((m) => modelsStore.isModelLoading(m.model)) ??
				visible.find((m) => modelsStore.loadedModelIds.includes(m.model));

			if (first) modelsStore.selectModelById(first.id);
		}
	});

	const capabilities = useActiveModelCapabilities();
	// the form's selection decides the state; the conversation's model only counts when nothing is selected
	const modelState = $derived(
		getChatFormModelState({
			conversationModel,
			isRouter,
			models: modelsStore.models,
			selectedModelId: modelsStore.selectedModelId
		})
	);
	const hasModelSelected = $derived(modelState.hasModelSelected);
	const isSelectedModelInCache = $derived(modelState.isSelectedModelAvailable);

	return {
		get conversationModel() {
			return conversationModel;
		},
		get hasAudioModality() {
			return capabilities.hasAudioModality;
		},
		get hasModelSelected() {
			return hasModelSelected;
		},
		get hasVideoModality() {
			return capabilities.hasVideoModality;
		},
		get hasVisionModality() {
			return capabilities.hasVisionModality;
		},
		get isRouter() {
			return isRouter;
		},
		get isSelectedModelInCache() {
			return isSelectedModelInCache;
		}
	};
}
