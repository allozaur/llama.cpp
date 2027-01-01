<script lang="ts">
	import { Check } from '@lucide/svelte';
	import {
		AGENT_ADD_ICONS,
		AGENT_ADD_TEXT as TEXT,
		type AgentAddKind
	} from '#lib/constants/index.ts';
	import { AgentAddLinkState } from '#lib/enums/index.ts';

	interface Props {
		/** The pasted link is for this kind of computer. */
		active?: boolean;
		kind: AgentAddKind;
		/** Idle for the kind the link is not for. */
		state?: AgentAddLinkState;
	}

	let { active = false, kind, state = AgentAddLinkState.IDLE }: Props = $props();

	const computers = $derived([
		{
			agent: !kind.agentThere,
			icon: AGENT_ADD_ICONS.THIS,
			label: TEXT.THIS_COMPUTER,
			model: false
		},
		{ agent: kind.agentThere, icon: AGENT_ADD_ICONS.OTHER, label: TEXT.OTHER_COMPUTER, model: true }
	]);
</script>

<div
	aria-hidden="true"
	class={['flex items-center', state === AgentAddLinkState.FAILED && 'shake']}
>
	{#each computers as computer, index (computer.label)}
		{#if index > 0}
			<span
				class={[
					'relative h-0.5 w-6 shrink-0 overflow-hidden rounded-full transition-colors duration-300',
					state === AgentAddLinkState.FAILED
						? 'bg-destructive'
						: active
							? 'bg-(--action-primary)/40'
							: 'bg-foreground/30'
				]}
			>
				{#if state === AgentAddLinkState.CONNECTING}
					<span class="link-run absolute inset-y-0 left-0 w-2 rounded-full bg-(--action-primary)"
					></span>
				{:else if state === AgentAddLinkState.CONNECTED}
					<span class="link-fill absolute inset-0 rounded-full bg-(--action-primary)"></span>
				{/if}
			</span>
		{/if}

		<div
			class="relative flex min-w-0 flex-1 flex-col gap-1.5 rounded-md bg-(--surface-lifted) p-2 elevated-control"
		>
			<span class="flex min-w-0 items-center gap-1 text-caption-sm text-muted-foreground">
				<computer.icon class="size-icon-xs shrink-0" />

				<span class="truncate">{computer.label}</span>
			</span>

			<span class="flex h-4 flex-wrap gap-1">
				{#if computer.agent}
					<span
						class="flex items-center gap-1 rounded-full bg-foreground px-1.5 text-caption-sm font-medium text-background"
					>
						<span class="size-1 rounded-full bg-fill-success"></span>

						{TEXT.AGENT}
					</span>
				{/if}

				{#if computer.model}
					<span class="rounded-full bg-muted px-1.5 text-caption-sm text-muted-foreground">
						{TEXT.MODEL}
					</span>
				{/if}
			</span>

			{#if index > 0 && state === AgentAddLinkState.CONNECTING}
				<!-- while connecting, a ring grows out of the other computer's card and fades -->
				<span class="waiting-ring pointer-events-none absolute inset-0 rounded-md"></span>
			{:else if index > 0 && state === AgentAddLinkState.CONNECTED}
				<span
					class="check-pop absolute -top-1.5 -right-1.5 grid size-4 place-items-center rounded-full bg-(--action-primary) text-(--fg-on-action) ring-2 ring-background"
				>
					<Check class="size-3" strokeWidth={3} />
				</span>
			{/if}
		</div>
	{/each}
</div>

<style>
	.waiting-ring {
		box-shadow: 0 0 0 2px var(--action-primary);
		opacity: 0.4;
	}

	@media (prefers-reduced-motion: no-preference) {
		.link-run {
			animation: link-run 0.9s ease-in-out infinite;
		}

		.link-fill {
			animation: link-fill 0.35s cubic-bezier(0.2, 0, 0, 1) both;
			transform-origin: left;
		}

		.waiting-ring {
			animation: waiting-ring 1.2s ease-out infinite;
		}

		.check-pop {
			animation: check-pop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) 0.25s both;
		}

		.shake {
			animation: shake 0.3s ease-in-out;
		}
	}

	/* the dot is a third of the line: it runs from just before the start to just past the end */
	@keyframes link-run {
		from {
			transform: translateX(-100%);
		}
		to {
			transform: translateX(300%);
		}
	}

	@keyframes link-fill {
		from {
			transform: scaleX(0);
		}
		to {
			transform: scaleX(1);
		}
	}

	@keyframes waiting-ring {
		from {
			opacity: 0.6;
			transform: scale(1);
		}
		to {
			opacity: 0;
			transform: scale(1.08);
		}
	}

	@keyframes check-pop {
		from {
			transform: scale(0);
		}
		to {
			transform: scale(1);
		}
	}

	@keyframes shake {
		25% {
			transform: translateX(-3px);
		}
		75% {
			transform: translateX(3px);
		}
	}
</style>
