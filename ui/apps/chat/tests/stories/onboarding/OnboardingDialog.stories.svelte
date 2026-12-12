<script lang="ts" module>
	import OnboardingDialog from '@ggml-org/llama-ui/chat/components/app/onboarding/OnboardingDialog.svelte';
	import { ONBOARDING_STEP_ORDER } from '@ggml-org/llama-ui/chat/constants/index.ts';
	import { OnboardingStep } from '@ggml-org/llama-ui/chat/enums/index.ts';
	import McpOnboardingServers from '@ggml-org/llama-ui/chat/extensions/mcp/components/McpOnboardingServers.svelte';
	import { resolveOnboardingTasks } from '@ggml-org/llama-ui/chat/utils/onboarding.ts';
	import { defineMeta } from '@storybook/addon-svelte-csf';

	const tasks = resolveOnboardingTasks({ serverTools: true, webSearch: true });
	// what the MCP extension draws for the power-ups step in the app
	const stepBodies = { [OnboardingStep.POWER_UPS]: McpOnboardingServers };

	// the dialog with a given list of steps; the app decides the list with resolveOnboardingSteps
	const { Story } = defineMeta({
		args: {
			open: true,
			stepBodies,
			steps: ONBOARDING_STEP_ORDER,
			tasks
		},
		component: OnboardingDialog,
		parameters: {
			layout: 'fullscreen'
		},
		title: 'Llama Chat/Onboarding/OnboardingDialog'
	});

	const DESKTOP = { viewport: { isRotated: false, value: 'desktop' } };
	const MOBILE = { viewport: { isRotated: false, value: 'mobile2' } };
</script>

<!-- every step, starting on the first intro slide -->
<Story globals={DESKTOP} name="Desktop" />

<!-- full screen -->
<Story globals={MOBILE} name="Mobile" />

<!-- a server that needs nothing set up: the intro, then the last step -->
<Story
	args={{
		steps: [
			OnboardingStep.INTRO_CHAT,
			OnboardingStep.INTRO_TOOLS,
			OnboardingStep.INTRO_VOICE,
			OnboardingStep.DONE
		],
		tasks
	}}
	globals={DESKTOP}
	name="Nothing To Set Up"
/>

<Story
	args={{ steps: [OnboardingStep.CONNECTION, OnboardingStep.DONE] }}
	globals={DESKTOP}
	name="Connection"
/>

<Story
	args={{ steps: [OnboardingStep.MODEL, OnboardingStep.DONE] }}
	globals={DESKTOP}
	name="Get A Model"
/>

<Story
	args={{ steps: [OnboardingStep.POWER_UPS, OnboardingStep.DONE] }}
	globals={DESKTOP}
	name="Power-ups"
/>

<Story
	args={{ steps: [OnboardingStep.POWER_UPS, OnboardingStep.DONE] }}
	globals={MOBILE}
	name="Power-ups Mobile"
/>

<Story
	args={{ steps: [OnboardingStep.IMPORT, OnboardingStep.DONE] }}
	globals={DESKTOP}
	name="Import Chats"
/>

<Story args={{ steps: [OnboardingStep.DONE], tasks }} globals={DESKTOP} name="Done" />
