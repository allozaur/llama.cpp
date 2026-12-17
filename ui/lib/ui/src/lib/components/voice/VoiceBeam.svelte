<!--
	A beam of light that runs around the edge of something that listens: it lights the border, a soft glow just inside
	it and a blurred bloom. White on a dark theme, black on a light one. Decorative and hidden from screen readers; the
	parent places and sizes it, and it takes the parent's rounded corners. With reduced motion it stays still.
-->
<script lang="ts">
	import { cn } from '../ui/utils';

	interface Props {
		class?: string;
	}

	let { class: className }: Props = $props();
</script>

<div
	aria-hidden="true"
	class={cn(
		'voice-beam pointer-events-none overflow-hidden rounded-[inherit]',
		'[--voice-beam-color:black] dark:[--voice-beam-color:white]',
		className
	)}
	data-slot="voice-beam"
>
	<div class="voice-beam-inner"></div>
	<div class="voice-beam-stroke"></div>
	<div class="voice-beam-bloom"></div>
</div>

<style>
	/* the angle the beam points to, from the center; registered so it animates */
	@property --voice-beam-angle {
		syntax: '<angle>';
		initial-value: 0deg;
		inherits: true;
	}

	.voice-beam {
		/* how it looks: one turn around the edge, the opacity of each layer, the glow inside the border */
		--voice-beam-spin: 3s;
		--voice-beam-stroke: 0.45;
		--voice-beam-inner: 0.3;
		--voice-beam-bloom: 0.25;
		--voice-beam-band: 28px;
		--voice-beam-glow: 9px;
		--voice-beam-blur: 8px;
		--voice-beam-rim: color-mix(in srgb, var(--voice-beam-color) 35%, transparent);
		--voice-beam-fill: color-mix(in srgb, var(--voice-beam-color) 12%, transparent);
		--voice-beam-glow-color: color-mix(in srgb, var(--voice-beam-color) 25%, transparent);

		/* where the beam is: a wide window that fades in and out around the angle */
		--voice-beam-window: conic-gradient(
			from var(--voice-beam-angle),
			transparent 30%,
			rgb(0 0 0 / 0.35) 44%,
			#000 52% 80%,
			rgb(0 0 0 / 0.35) 86%,
			transparent 95%
		);
		/* the beam's bright core, at the front of the window */
		--voice-beam-core: conic-gradient(
			from var(--voice-beam-angle),
			transparent 56%,
			color-mix(in srgb, var(--voice-beam-color) 40%, transparent) 62%,
			color-mix(in srgb, var(--voice-beam-color) 80%, transparent) 66%,
			color-mix(in srgb, var(--voice-beam-color) 40%, transparent) 70%,
			transparent 76%
		);

		position: relative;
		animation: voice-beam-spin var(--voice-beam-spin) linear infinite;
	}

	.voice-beam > div {
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}

	/* the 1px border */
	.voice-beam-stroke {
		padding: 1px;
		background: var(--voice-beam-core), var(--voice-beam-rim);
		mask:
			var(--voice-beam-window),
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		mask-composite: intersect, exclude;
		opacity: var(--voice-beam-stroke);
	}

	/* a soft glow inside the border, in a band along the edges */
	.voice-beam-inner {
		background: var(--voice-beam-fill);
		box-shadow: inset 0 0 var(--voice-beam-glow) 1px var(--voice-beam-glow-color);
		mask-image:
			var(--voice-beam-window),
			linear-gradient(#000, transparent var(--voice-beam-band) calc(100% - var(--voice-beam-band)), #000),
			linear-gradient(to right, #000, transparent var(--voice-beam-band) calc(100% - var(--voice-beam-band)), #000);
		mask-composite: intersect, add;
		opacity: var(--voice-beam-inner);
	}

	/* the core blurred over the border */
	.voice-beam-bloom {
		padding: 1px;
		background: var(--voice-beam-core);
		mask:
			linear-gradient(#000 0 0) content-box,
			linear-gradient(#000 0 0);
		mask-composite: exclude;
		filter: blur(var(--voice-beam-blur));
		opacity: var(--voice-beam-bloom);
	}

	@keyframes voice-beam-spin {
		to {
			--voice-beam-angle: 360deg;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.voice-beam {
			animation: none;
		}
	}
</style>
