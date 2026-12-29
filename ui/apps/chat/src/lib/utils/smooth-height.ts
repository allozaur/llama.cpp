import type { Attachment } from 'svelte/attachments';

interface SmoothHeightOptions {
	durationMs: number;
	easing: string;
	/** Off while something else already moves the element's size, a drag of its width say. */
	isEnabled?: () => boolean;
}

/** Eases an element's height to its single child's on every resize; unlike `useSmoothHeight`, no call around a change is needed. */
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
				options.isEnabled?.() === false ||
				matchMedia('(prefers-reduced-motion: reduce)').matches;

			if (isStill) return;

			animation = node.animate(
				[
					{ height: `${from}px`, overflowY: 'clip' },
					{ height: `${next}px`, overflowY: 'clip' }
				],
				{ duration: options.durationMs, easing: options.easing }
			);
		});

		observer.observe(content);

		return () => {
			observer.disconnect();
			animation?.cancel();
		};
	};
}
