<!--
	The onboarding wired to the app: reads what the server offers, decides which steps show, and
	starts the first chat. Mounted once, in the root layout.
-->
<script lang="ts">
	import { OnboardingDialog } from '#lib/chat/components/app/onboarding/index.ts';
	import { ROUTES } from '#lib/chat/constants/index.ts';
	import type { OnboardingStep } from '#lib/chat/enums/index.ts';
	import { extensions } from '#lib/chat/extensions/index.ts';
	import {
		chatStore,
		conversationsStore,
		modelsStore,
		serverStore,
		toolsStore,
		uiStore
	} from '#lib/chat/stores/index.ts';
	import { canPickFolder } from '#lib/chat/utils/agent-import-files.ts';
	import { goto } from '#lib/chat/utils/navigation.ts';
	import { resolveOnboardingSteps, resolveOnboardingTasks } from '#lib/chat/utils/onboarding.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack } from 'svelte';

	// steps the user has been on: they stay in the flow once what they asked for is done
	let visited = $state<OnboardingStep[]>([]);
	let modelsFetched = $state(false);

	let hasAudioModel = $derived.by(() => {
		void modelsStore.props.cacheVersion;

		return modelsStore.models.some((model) => modelsStore.props.modelSupportsAudio(model.model));
	});

	// setup steps extensions fill, e.g. MCP's recommended servers
	let contributions = $derived(extensions.contributions('onboardingSteps'));
	let stepBodies = $derived(
		Object.fromEntries(contributions.map(({ body, step }) => [step, body]))
	);

	// no first task without a model to answer it
	let tasks = $derived(
		modelsStore.models.length > 0
			? resolveOnboardingTasks({
					serverTools: toolsStore.serverTools.length > 0,
					webSearch: contributions.some((contribution) => contribution.webSearch?.())
				})
			: []
	);

	let steps = $derived(
		resolveOnboardingSteps(
			{
				apiKeyRequired: page.status === 401 || page.status === 403,
				canImportChats: canPickFolder(),
				contributedSteps: contributions
					.filter((contribution) => contribution.applies())
					.map(({ step }) => step),
				hasAudioModel,
				isRouter: serverStore.isRouterMode,
				modelCount: modelsStore.models.length,
				serverReady: serverStore.props !== null && modelsFetched
			},
			visited
		)
	);

	// the models list is loaded by the chat page, which may not be the one under the dialog
	$effect(() => {
		if (!uiStore.onboardingOpen || !serverStore.props) return;

		untrack(() => void modelsStore.fetch().then(() => (modelsFetched = true)));
	});

	function handleFinish() {
		visited = [];
		uiStore.finishOnboarding();
	}

	async function handlePrompt(prompt: string) {
		await goto(resolve(ROUTES.START));

		conversationsStore.clearActiveConversation();

		await modelsStore.ensureFirstModelSelected();
		await chatStore.sendMessage(prompt);
	}
</script>

<OnboardingDialog
	onFinish={handleFinish}
	onPrompt={handlePrompt}
	onStepChange={(step) => (visited = [...visited, step])}
	open={uiStore.onboardingOpen}
	{stepBodies}
	{steps}
	{tasks}
/>
