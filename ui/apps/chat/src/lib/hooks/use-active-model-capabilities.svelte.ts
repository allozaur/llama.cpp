/**
 * The active model's modalities (vision / audio / video), fetching its props on
 * demand if they are not cached yet. The props manager reads its cache version
 * itself, so the flags update once the fetch lands.
 */

import { modelsStore } from '#lib/stores/index.ts';

export function useActiveModelCapabilities() {
	const activeModelId = $derived(modelsStore.activeModelId);

	$effect(() => {
		if (activeModelId && !modelsStore.props.getModelProps(activeModelId)) {
			void modelsStore.props.fetchModelProps(activeModelId);
		}
	});

	const hasAudioModality = $derived(
		activeModelId ? modelsStore.props.modelSupportsAudio(activeModelId) : false
	);
	const hasVideoModality = $derived(
		activeModelId ? modelsStore.props.modelSupportsVideo(activeModelId) : false
	);
	const hasVisionModality = $derived(
		activeModelId ? modelsStore.props.modelSupportsVision(activeModelId) : false
	);

	return {
		get activeModelId() {
			return activeModelId;
		},
		get hasAudioModality() {
			return hasAudioModality;
		},
		get hasVideoModality() {
			return hasVideoModality;
		},
		get hasVisionModality() {
			return hasVisionModality;
		}
	};
}
