<script lang="ts">
	import { isLocalOption } from './ModelsManager/utils';
	import { ModelCapabilityIcons } from '@ggml-org/llama-ui/models';
	import { MODEL_ID } from '#lib/constants/index.ts';
	import { ModelCapability } from '#lib/enums/index.ts';
	import { HuggingFaceService } from '#lib/services/index.ts';
	import type { ModelOption } from '#lib/types/models.js';
	import {
		detectThinkingSupport,
		detectToolUseSupport,
		nearViewport,
		repoOf
	} from '#lib/utils/index.ts';

	interface Props {
		/** Name every capability in an outline badge instead of a bare icon. */
		asBadges?: boolean;
		/** Name every capability beside its icon, with no box around it. */
		asLabels?: boolean;
		class?: string;
		/** Hide the modality icons, keeping the capability ones. */
		hideModalities?: boolean;
		option: ModelOption;
	}

	let {
		asBadges = false,
		asLabels = false,
		class: className = '',
		hideModalities = false,
		option
	}: Props = $props();

	// a listing that declares its capabilities (Ollama-compatible servers) needs no lookup
	let declared = $derived(option.capabilities);
	let isNearViewport = $state(false);
	let template = $state('');

	$effect(() => {
		template = '';

		if (!isNearViewport || !isLocalOption(option)) return;

		// only the chat template says whether tools and reasoning work, and the Hub
		// carries it for a local GGUF whether the model is loaded or not
		const repo = repoOf(option.model);

		if (!repo.includes(MODEL_ID.ORG_SEPARATOR)) return;

		let cancelled = false;

		void HuggingFaceService.getDetails(repo)
			.then((details) => {
				if (!cancelled) template = details?.gguf?.chat_template ?? '';
			})
			// best-effort: offline or a repo we cannot read leaves the icons off
			.catch(() => {});

		return () => {
			cancelled = true;
		};
	});

	let supportsThinking = $derived(
		declared.includes(ModelCapability.REASONING) || detectThinkingSupport(template)
	);
	let supportsToolUse = $derived(
		declared.includes(ModelCapability.TOOL_USE) || detectToolUseSupport(template)
	);
</script>

<span {@attach nearViewport(() => (isNearViewport = true))} class={className}>
	<ModelCapabilityIcons
		{asBadges}
		{asLabels}
		{hideModalities}
		modalities={option.modalities}
		{supportsThinking}
		{supportsToolUse}
	/>
</span>
