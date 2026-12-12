<script lang="ts">
	import { CHAT_FORM_RESIZE_MS } from '#lib/chat/constants/index.ts';
	import { serverStore } from '#lib/chat/stores/index.ts';

	interface Props {
		/** The form stays at the bottom on a new chat: the greeting sits in the middle of the page instead. */
		docked?: boolean;
		/** Transparent but still in place, e.g. behind the expanded chat form. */
		faded?: boolean;
		isEmpty: boolean;
	}

	let { docked = false, faded = false, isEmpty = false }: Props = $props();
</script>

<!-- fades with the form's wrapper; behind the expanded form it fades out at once, and back in once the form settles -->
<div
	style:transition-delay="{faded ? 0 : CHAT_FORM_RESIZE_MS}ms"
	class={[
		'transition-opacity duration-300',
		faded && 'opacity-0',
		'pointer-events-none mb-4 hidden px-4 text-center text-balance select-none',
		isEmpty && 'md:mb-8 block!',
		isEmpty && !faded && 'pointer-events-auto',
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
				? 'md:mb-0 md:bottom-[50dvh] md:translate-y-1/2'
				: 'md:bottom-[calc(100%-var(--chat-form-padding-top))]')
	]}
>
	<div>
		<h1 class="mb-2 text-heading tracking-tight md:text-display">Hello there</h1>

		<p class="text-muted-foreground md:text-title md:font-normal">
			{serverStore.props?.modalities?.audio ? 'Record audio, type a message ' : 'Type a message'} or upload
			files to get started
		</p>
	</div>
</div>
