import type { Attachment } from 'svelte/attachments';

interface SmoothHeightOptions {
	duration: number;
	easing: string;
	/** Off while something else already moves the element's size, a drag of its width say. */
	isPaused?: () => boolean;
}

/**
 * Attachment that eases an element's height to its content's whenever the content changes
 * (rows coming or going, text wrapping onto another line). The element keeps `height: auto` and
 * wraps a single child, its content: a change plays from the height it had, clipped meanwhile, so
 * what comes is uncovered and what goes is covered rather than popping in or out.
 */
export function smoothHeight(options: SmoothHeightOptions): Attachment<HTMLElement> {
	return (node) => {
		const content = node.firstElementChild;

		if (!(content instanceof HTMLElement) || typeof ResizeObserver === 'undefined') return;

		let height = content.offsetHeight;
		let animation: Animation | undefined;

		const observer = new ResizeObserver(() => {
			const next = content.offsetHeight;

			if (next === height) return;

			// from where it stands: a change that comes mid-way carries on from there
			const from =
				animation?.playState === 'running' ? node.getBoundingClientRect().height : height;

			height = next;
			animation?.cancel();
			animation = undefined;

			// nothing to ease from or to while out of the page (a folded card), or when asked not to
			const isStill =
				from === 0 ||
				next === 0 ||
				options.isPaused?.() ||
				matchMedia('(prefers-reduced-motion: reduce)').matches;

			if (isStill) return;

			animation = node.animate(
				[
					{ height: `${from}px`, overflowY: 'clip' },
					{ height: `${next}px`, overflowY: 'clip' }
				],
				{ duration: options.duration, easing: options.easing }
			);
		});

		observer.observe(content);

		return () => {
			observer.disconnect();
			animation?.cancel();
		};
	};
}
