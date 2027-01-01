<script lang="ts">
	import styles from './visual.css?inline';
	import { applyVisualFonts, applyVisualTheme } from '#lib/styles/visual-theme.ts';
	import createDOMPurify from 'dompurify';

	interface Props {
		html: string;
		onExitFullscreen?: () => void;
		title: string;
	}

	let { html, onExitFullscreen, title }: Props = $props();
	let frame = $state<HTMLIFrameElement>();
	// A later token can rebuild the trace without changing this visual.
	const markup = $derived(html);

	// Load the policy before inserting any model content. Only the parent can run scripts.
	const shell = `<!doctype html>
		<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
		<style>${styles}</style><body></body>`;

	$effect(() => {
		const host = frame;
		const doc = host?.contentDocument;

		if (!host || !doc?.defaultView) return;

		const purifier = createDOMPurify(doc.defaultView);

		purifier.addHook('uponSanitizeAttribute', (_, attr) => {
			if (attr.attrName === 'href' || attr.attrName === 'xlink:href') {
				attr.keepAttr = attr.attrValue.startsWith('#');
			}
		});
		const fragment = purifier.sanitize(markup, {
			ADD_TAGS: ['use'],
			FORBID_ATTR: ['autofocus', 'contenteditable', 'src', 'srcset', 'tabindex'],
			FORBID_TAGS: [
				'a',
				'area',
				'audio',
				'button',
				'canvas',
				'dialog',
				'form',
				'foreignObject',
				'image',
				'img',
				'input',
				'map',
				'picture',
				'select',
				'source',
				'textarea',
				'track',
				'video'
			],
			FORCE_BODY: true,
			RETURN_DOM_FRAGMENT: true,
			USE_PROFILES: { html: true, svg: true }
		});

		doc.body.replaceChildren(fragment);

		if (!doc.body.textContent?.trim() && !doc.body.querySelector('svg'))
			doc.body.textContent = title;

		const root = doc.documentElement;
		const view = doc.defaultView;
		// The frame spans the message. Keep the text inset and extend only wide scrolling rows.
		const fitRows = () => {
			const inset = -parseFloat(getComputedStyle(host).marginLeft);

			root.style.paddingInline = inset + 'px';
			for (const row of doc.querySelectorAll('[data-chat-scroll]'))
				row.removeAttribute('data-chat-scroll');

			if (!inset) return;

			const rows = doc.querySelectorAll<HTMLElement>('div, section, ul, ol, article, figure, pre');

			for (const row of rows) {
				if (
					!row.clientWidth ||
					row.scrollWidth <= row.clientWidth ||
					row.closest('[data-chat-scroll]')
				)
					continue;

				const { overflowX } = view.getComputedStyle(row);

				if (overflowX !== 'auto' && overflowX !== 'scroll') continue;

				const { left, right } = row.getBoundingClientRect();

				// Leave scrollers inside individual cards alone.
				if (left > inset * 2 || right < root.clientWidth - inset * 2) continue;

				row.style.setProperty('--row-inset', left + 'px');
				row.setAttribute('data-chat-scroll', '');
			}
		};
		const cleanupTheme = applyVisualTheme(doc, fitRows);

		applyVisualFonts(doc);
		fitRows();
		const exit = onExitFullscreen;

		if (exit) {
			const handleKey = (event: KeyboardEvent) => {
				if (event.key === 'Escape') exit();
			};

			root.style.setProperty('overflow', 'auto', 'important');
			doc.addEventListener('keydown', handleKey);

			return () => {
				doc.removeEventListener('keydown', handleKey);
				cleanupTheme();
			};
		}

		window.addEventListener('resize', fitRows);
		doc.addEventListener('toggle', fitRows, true);

		const observer = new ResizeObserver(() => {
			host.style.height = Math.ceil(root.getBoundingClientRect().height) + 'px';
		});

		observer.observe(root, { box: 'border-box' });

		return () => {
			observer.disconnect();
			cleanupTheme();
			window.removeEventListener('resize', fitRows);
			doc.removeEventListener('toggle', fitRows, true);
		};
	});
</script>

<iframe
	class={['block shrink-0 border-0', onExitFullscreen ? 'h-full' : 'my-2']}
	onload={(event) => {
		if (event.currentTarget instanceof HTMLIFrameElement) frame = event.currentTarget;
	}}
	referrerpolicy="no-referrer"
	sandbox="allow-same-origin"
	srcdoc={shell}
	{title}
></iframe>

<style>
	iframe {
		margin-inline: calc(-1 * var(--message-gutter, 0px));
		width: calc(100% + 2 * var(--message-gutter, 0px));
	}
</style>
