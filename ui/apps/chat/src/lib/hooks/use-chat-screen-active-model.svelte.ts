/**
 * Active model resolution and capability detection for the ChatScreen.
 *
 * Picks the model that should be used for the current view
 * (router: user-selected or conversation fallback; non-router: first
 * available option), and exposes which modalities (vision / audio / video)
 * it supports.
 */

import { useActiveModelCapabilities } from './use-active-model-capabilities.svelte.ts';
import { conversationsStore, modelsStore, serverStore } from '#lib/stores/index.ts';
import { getConversationModel } from '#lib/utils/index.ts';

export function useChatScreenActiveModel() {
	const isRouter = $derived(serverStore.isRouterMode);
	const conversationModel = $derived(
		getConversationModel(conversationsStore.activeMessages as DatabaseMessage[])
	);
	const capabilities = useActiveModelCapabilities();

	return {
		get activeModelId() {
			return capabilities.activeModelId;
		},
		get conversationModel() {
			return conversationModel;
		},
		get hasAudioModality() {
			return capabilities.hasAudioModality;
		},
		get hasVideoModality() {
			return capabilities.hasVideoModality;
		},
		get hasVisionModality() {
			return capabilities.hasVisionModality;
		},
		get isRouter() {
			return isRouter;
		}
	};
}
