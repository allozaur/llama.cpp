<script lang="ts">
	import ChatScreenGreetingRecents from './ChatScreenGreetingRecents.svelte';
	import { CHAT_FORM_RESIZE_MS, CHAT_GREETING_ENTER_DELAY_MS } from '#lib/chat/constants/index.ts';
	import { greetingStore, serverStore, settingsStore } from '#lib/chat/stores/index.ts';
	import { untrack } from 'svelte';

	interface Props {
		/** The form stays at the bottom on a new chat: the greeting sits in the middle of the page instead. */
		docked?: boolean;
		/** Transparent but still in place, e.g. behind the expanded chat form. */
		faded?: boolean;
		/** Shown at once, without the entry: a phone's form never moves, so there is none to wait for. */
		instant?: boolean;
		isEmpty: boolean;
	}

	let { docked = false, faded = false, instant = false, isEmpty = false }: Props = $props();

	let hasEntered = $state(false);

	// Starts the entry only once the greeting has been painted hidden, so it
	// plays on a refresh or a first visit too, when the first frames are busy
	// loading the app, not just after the form moves.
	$effect(() => {
		if (!isEmpty) {
			hasEntered = false;

			return;
		}

		let frame = requestAnimationFrame(() => {
			frame = requestAnimationFrame(() => (hasEntered = true));
		});

		return () => cancelAnimationFrame(frame);
	});

	// Code's start screen (the docked form) is greeted by the model, when one is loaded: asked
	// again once a model is in memory. What the request reads is not this effect's to track
	$effect(() => {
		if (docked && isEmpty && isGeneratedWanted && greetingStore.isAvailable) {
			untrack(() => void greetingStore.request());
		}
	});

	// stopped only on leaving the start screen, not each time the model list updates
	$effect(() => {
		if (docked && isEmpty) return () => greetingStore.cancel();
	});

	let isGeneratedWanted = $derived(Boolean(settingsStore.config.generatedGreeting));
	let isGenerated = $derived(docked && isGeneratedWanted && greetingStore.headline !== '');
	// nothing is shown while the model's greeting is on its way, and the sessions come in after it
	let isAwaited = $derived(docked && isGeneratedWanted && greetingStore.isPending);
	let hasGreeting = $derived(isGenerated ? greetingStore.isWritten : !isAwaited);
	let subheadlineWords = $derived(greetingStore.subheadline.split(' ').filter(Boolean));

	let enterClass = $derived([
		'transition-opacity duration-300 ease-out-quint',
		!hasEntered && !instant && 'opacity-0',
		// above a form kept at the bottom, the greeting and what is under it are as wide as the form
		docked && 'mx-auto w-full max-w-3xl'
	]);
</script>

<!-- fades out right away, and back in once the collapsing form has settled -->
<div
	style:transition-delay="{faded ? 0 : CHAT_FORM_RESIZE_MS}ms"
	class={[
		'transition-opacity duration-300',
		faded && 'opacity-0',
		'mb-4 hidden px-4 text-center text-balance select-none',
		isEmpty && 'md:mb-8 block!',
		isEmpty && !faded ? 'pointer-events-auto' : 'pointer-events-none',
		// held just above the middle of a phone screen, so the form growing into its
		// expanded editor never pushes it: it only fades. Its place is counted from the
		// form's wrapper, which floats above the screen's bottom until it is a sheet
		isEmpty && 'max-md:fixed max-md:inset-x-0 max-md:mb-0',
		isEmpty &&
			(faded
				? 'max-md:bottom-[calc(50dvh+1rem)]'
				: 'max-md:bottom-[calc(50dvh+1rem-var(--chat-form-bottom-position,0px))]'),
		// out of the page flow on desktop, so showing it never changes the form wrapper's height:
		// just above the form, inside the wrapper's top padding, or on the middle of the page
		// above a form kept at the bottom
		isEmpty && 'md:absolute md:inset-x-0',
		isEmpty &&
			(docked
				? 'md:mb-0 md:bottom-[50dvh] md:translate-y-1/2 md:px-0'
				: 'md:bottom-[calc(100%-var(--chat-form-padding-top))]')
	]}
>
	<div style:transition-delay="{CHAT_GREETING_ENTER_DELAY_MS}ms" class={enterClass}>
		{#if isGenerated || isAwaited}
			<!-- both lines hold their place from the start, so nothing moves as they are written -->
			<h1 class="mb-2 min-h-[1lh] text-heading tracking-tight md:text-display">
				{#if isGenerated}
					<span class="greeting-line inline-block">{greetingStore.headline}</span>
				{/if}
			</h1>

			<!-- keeps its line while the model is still on the headline -->
			<p class="min-h-[1lh] text-muted-foreground md:text-title md:font-normal">
				{#each subheadlineWords as word, index (index)}
					<span class="greeting-line">{word + ' '}</span>
				{/each}
			</p>
		{:else}
			<h1 class="mb-2 text-heading tracking-tight md:text-display">Hello there</h1>

			<p class="text-muted-foreground md:text-title md:font-normal">
				{serverStore.props?.modalities?.audio ? 'Record audio, type a message ' : 'Type a message'} or
				upload files to get started
			</p>
		{/if}

		{#if docked && settingsStore.config.suggestRecentSessions}
			<!-- in place from the start, shown once the greeting is written -->
			<div
				class={[
					'transition-opacity duration-500 ease-out max-md:hidden',
					!hasGreeting && 'pointer-events-none opacity-0'
				]}
				inert={!hasGreeting}
			>
				<ChatScreenGreetingRecents />
			</div>
		{/if}
	</div>
</div>

<style>
	/* the generated lines come in as they stream */
	.greeting-line {
		animation: greeting-line 400ms ease-out both;
	}

	@keyframes greeting-line {
		from {
			opacity: 0;
			filter: blur(4px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.greeting-line {
			animation: none;
		}
	}
</style>
