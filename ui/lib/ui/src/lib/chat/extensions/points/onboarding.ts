import type { OnboardingStep } from '#lib/chat/enums/onboarding.enums.ts';
import type { Component } from 'svelte';

/** What a step's body is handed: it reports what the user chose, kept as their answer. */
export interface OnboardingStepProps {
	onAnswer?: (answer: string | undefined) => void;
}

/**
 * A setup step of the first-run onboarding that an extension fills, e.g. MCP's recommended
 * servers. The onboarding owns the step's place and line; the extension draws what is under it.
 */
export interface OnboardingStepContribution {
	/** The step it fills, at its place in ONBOARDING_STEP_ORDER. */
	step: OnboardingStep;
	/** What the step shows under the app's line. */
	body: Component<OnboardingStepProps>;
	/** Whether the step still has something to offer, so the onboarding shows it. */
	applies: () => boolean;
	/** Whether what the step set up lets the model search the web, for the first tasks. */
	webSearch?: () => boolean;
}
