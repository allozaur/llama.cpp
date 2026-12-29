<script lang="ts">
	import { DialogModelNotAvailable } from '#lib/components/app/index.ts';
	import { APP_NAME } from '#lib/constants/index.ts';
	import { useDeepLinkParams } from '#lib/hooks/use-deep-link-params.svelte.ts';
	import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
	import { agentPairing } from '#lib/stores/agent-pairing.svelte.ts';
	import { conversationsStore, modelsStore } from '#lib/stores/index.ts';
	import { onMount } from 'svelte';

	const deepLink = useDeepLinkParams(async () => {
		// the chat route sends the prompt once the conversation id is in the URL
		await conversationsStore.createConversation();
	});

	onMount(async () => {
		if (!conversationsStore.isInitialized) {
			await conversationsStore.initialize();
		}

		conversationsStore.clearActiveConversation();

		const cwd = agentPairing.takeCwd();

		if (cwd && agentMode.server) await conversationsStore.preferences.setCwd(cwd);

		// handle() fetches the models first and drops the `?q=` prompt when that fails
		if (deepLink.hasParams) {
			await deepLink.handle();
		} else {
			await modelsStore.fetch();
		}

		await modelsStore.ensureFirstModelSelected();
	});
</script>

<svelte:head>
	<title>{APP_NAME}</title>
</svelte:head>

<DialogModelNotAvailable
	bind:open={deepLink.showModelNotAvailable}
	availableModels={deepLink.availableModelNames}
	modelName={deepLink.requestedModelName}
/>
