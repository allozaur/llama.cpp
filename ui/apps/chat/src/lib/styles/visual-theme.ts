import mono from '../../../../../lib/ui/src/lib/assets/fonts/LlamaMono.woff2?url';
import sans from '../../../../../lib/ui/src/lib/assets/fonts/LlamaSans.woff2?url';

const tokens = [
	'--fg-default',
	'--fg-muted',
	'--fg-soft',
	'--fg-code',
	'--fg-info',
	'--fg-success',
	'--fg-warning',
	'--fg-danger',
	'--surface-page',
	'--surface-muted',
	'--surface-raised',
	'--surface-code',
	'--line-default',
	'--font-mono',
	'--spacing',
	'--radius'
];

// Model styles can override the default fonts, even with an inline font shorthand.
// Read the requested families before changing inheritance, then replace only the family.
export function applyVisualFonts(doc: Document) {
	const changes = [];
	const text = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);

	for (let node = text.nextNode(); node; node = text.nextNode()) {
		const parent = node.parentElement;

		if (!parent || parent.localName === 'style' || !node.textContent?.trim()) continue;

		const family = getComputedStyle(parent).fontFamily;
		const mono =
			parent.closest('code, pre, kbd, samp, .mono, .font-mono') ||
			/mono|menlo|consolas|courier|monaco/i.test(family);
		const stack = mono
			? '"Llama Mono", ui-monospace, monospace'
			: '"Llama Sans", system-ui, sans-serif';

		if (family !== stack) changes.push({ parent, stack });
	}

	for (const { parent, stack } of changes) {
		parent.style.setProperty('font-family', stack, 'important');
	}
}

export function applyVisualTheme(doc: Document, onFontLoad: () => void) {
	const page = document.documentElement;
	const root = doc.documentElement;
	const content = doc.body.querySelectorAll<HTMLElement>(':scope > :not(style)');
	const wrapper = content[0];

	// A saved visual may paint a separate page behind its headings and cards.
	if (
		content.length === 1 &&
		wrapper.matches('main, section, div') &&
		!wrapper.matches('.card, .carousel, [role]') &&
		wrapper.querySelector(':scope > :is(h1, h2, h3, h4, h5, h6, .carousel)')
	) {
		wrapper.style.setProperty('background', 'transparent', 'important');
		wrapper.style.setProperty('color', 'var(--fg-default)', 'important');
	}

	let active = true;

	// WebKit needs separate faces. Chromium can keep drawing the fallback if we add a pending face.
	for (const [family, url] of [
		['Llama Sans', sans],
		['Llama Mono', mono]
	]) {
		const face = new FontFace(family, `url("${url}")`, { display: 'swap', weight: '400 700' });

		void face.load().then(
			() => {
				if (!active) return;

				doc.fonts.add(face);
				onFontLoad();
			},
			() => console.warn(`Could not load ${family} for the visual`)
		);
	}

	function sync() {
		const theme = getComputedStyle(page);
		const dark = page.classList.contains('dark');

		root.classList.toggle('dark', dark);
		root.style.colorScheme = dark ? 'dark' : 'light';
		root.style.fontSize = theme.fontSize;
		for (const name of tokens) root.style.setProperty(name, theme.getPropertyValue(name));
	}

	sync();
	const observer = new MutationObserver(sync);

	observer.observe(page, { attributeFilter: ['class'] });

	return () => {
		active = false;
		observer.disconnect();
	};
}
