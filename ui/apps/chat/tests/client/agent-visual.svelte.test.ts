import '../../src/app.css';
import ChatMessages from './components/ChatMessagesWrapper.svelte';
import ChatScreenTestWrapper from './components/ChatScreenTestWrapper.svelte';
import ChatMessageAgentTrace from '#lib/components/app/chat/ChatMessages/ChatMessageAgentTrace.svelte';
import { CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY } from '#lib/constants/index.ts';
import { MessageRole, MessageType } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import {
	chatSidePanelStore,
	chatStore,
	conversationsStore,
	deviceStore,
	uiStore
} from '#lib/stores/index.ts';
import { ServerSessions } from '#lib/stores/server-sessions.svelte.ts';
import type { DatabaseMessage } from '#lib/types/index.ts';
import { expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

interface VisualOptions {
	artifact_id?: string;
	placement?: string;
}

function reply(html: string, options: VisualOptions = {}) {
	const message: DatabaseMessage = {
		children: [],
		content: 'Before',
		convId: 'session',
		id: 'assistant',
		parent: null,
		reasoningContent: 'Compare the two options',
		role: MessageRole.ASSISTANT,
		timestamp: 0,
		toolCalls: JSON.stringify([
			{
				function: {
					arguments: JSON.stringify({ html, title: 'Comparison', ...options }),
					name: 'render_html'
				},
				id: 'visual'
			}
		]),
		type: MessageType.TEXT
	};
	const result = {
		...message,
		content: '{"display":"html"}',
		id: 'tool',
		reasoningContent: '',
		role: MessageRole.TOOL,
		toolCallId: 'visual',
		toolCalls: undefined
	};
	const answer = {
		...result,
		content: 'After',
		id: 'answer',
		role: MessageRole.ASSISTANT,
		toolCallId: undefined
	};

	return { message, toolMessages: [result, answer] };
}

it('shows a visual placeholder during generation, restores it on reconnect and clears it on stop', async () => {
	const store = new ServerSessions();
	const streaming = vi.spyOn(chatStore, 'isStreaming').mockReturnValue(true);
	const call = {
		function: { arguments: '', name: 'render_html' },
		id: 'visual',
		type: 'function' as const
	};
	const partial = { tool_calls: [call] };
	const metadata = {
		archived: false,
		head: '',
		id: 'session',
		model: 'test',
		seq: 0,
		status: 'running',
		title: 'Test',
		updated: 1
	};

	store.active = { currNode: null, id: 'session', lastModified: 1, name: 'Test' };
	try {
		store.event({ data: { delta: 'Before' }, type: 'text' });
		store.event({ data: partial, type: 'tool_call_delta' });
		const screen = render(ChatMessages, { messages: store.messages });
		const status = screen.getByText('Creating visual...');

		await expect.element(status).toBeVisible();
		expect(store.messages[0].content).toBe('Before');
		expect(screen.container.querySelector('iframe')).toBeNull();
		store.event({ data: { inbox: [], metadata, partial, permission: null }, type: 'snapshot' });
		await screen.rerender({ messages: store.messages });
		await expect.element(status).toBeVisible();
		expect(store.messages).toHaveLength(1);
		store.event({ data: { reason: 'aborted' }, type: 'done' });
		await expect.element(status).not.toBeInTheDocument();
		expect(store.messages).toHaveLength(0);
	} finally {
		streaming.mockRestore();
	}
});

it('replaces the progress indicator with the visual only after a successful result', async () => {
	const { message, toolMessages } = reply('<strong>Ready</strong>');
	const props = { isLastAssistantMessage: true, isStreaming: true, message };
	const screen = render(ChatMessageAgentTrace, props);

	await expect.element(screen.getByText('Creating visual...')).toBeVisible();
	expect(screen.container.querySelector('iframe')).toBeNull();
	await screen.rerender({ ...props, toolMessages });
	expect(screen.container.textContent).not.toContain('Creating visual');
	expect(screen.container.querySelectorAll('iframe')).toHaveLength(1);
	await screen.rerender({
		...props,
		toolMessages: [{ ...toolMessages[0], content: 'Error: denied' }]
	});
	expect(screen.container.textContent).not.toContain('Creating visual');
	expect(screen.container.querySelector('iframe')).toBeNull();
});

it('uses Llama Sans with a system fallback in Agent and the system font in Chat', () => {
	const root = document.documentElement;
	const agent = root.hasAttribute('data-agent-ui');

	try {
		root.setAttribute('data-agent-ui', '');
		expect(getComputedStyle(document.body).fontFamily).toMatch(/^["']?Llama Sans["']?, system-ui/);
		root.removeAttribute('data-agent-ui');
		expect(getComputedStyle(document.body).fontFamily).toMatch(/^system-ui/);
	} finally {
		root.toggleAttribute('data-agent-ui', agent);
	}
});

it('uses the chat theme and bundled fonts without resetting the visual on theme changes', async () => {
	const root = document.documentElement;
	const dark = root.classList.contains('dark');
	const { container } = render(
		ChatMessageAgentTrace,
		reply(`
		<h2>Devices</h2><details class="card"><summary>Computer</summary>
		<code>pwd</code><span class="muted">Local</span><p style="color: red">Custom</p></details>`)
	);
	const frame = container.querySelector('iframe')!;

	try {
		await vi.waitFor(() => expect(frame.contentDocument?.querySelector('details')).toBeTruthy());
		const doc = frame.contentDocument!;
		const card = doc.querySelector('details')!;

		card.open = true;
		expect(getComputedStyle(doc.body).fontFamily).toMatch(/^["']?Llama Sans["']?, system-ui/);
		expect(getComputedStyle(doc.querySelector('code')!).fontFamily).toContain('Llama Mono');
		for (const family of ['Llama Sans', 'Llama Mono']) {
			await vi.waitFor(async () => {
				const faces = await doc.fonts.load(`16px "${family}"`);

				expect(faces[0]?.status).toBe('loaded');
			});
		}
		expect(getComputedStyle(card).paddingLeft).toBe('16px');
		expect(getComputedStyle(doc.querySelector('h2')!).marginTop).toBe('0px');
		const color = getComputedStyle(doc.body).color;

		root.classList.toggle('dark', !dark);
		await vi.waitFor(() => expect(getComputedStyle(doc.body).color).not.toBe(color));
		expect(getComputedStyle(doc.body).color).toBe(getComputedStyle(document.body).color);
		expect(getComputedStyle(doc.querySelector('p')!).color).toBe('rgb(255, 0, 0)');
		expect(card.open).toBe(true);
	} finally {
		root.classList.toggle('dark', dark);
	}
});

it('keeps the visual transparent without removing status and chart colors', async () => {
	const { container } = render(
		ChatMessageAgentTrace,
		reply(`<style>html, body { background: #101117 !important; color: white }</style>
			<div style="background: linear-gradient(black, navy) !important; color: white">
				<h2>Example workflows</h2>
				<div class="carousel">
					<article>Build <span role="status" style="background: green">Passed</span></article>
					<article>Deploy</article>
				</div>
				<div class="card"><svg><rect fill="blue" width="32" height="8"/></svg></div>
			</div>`)
	);
	const frame = container.querySelector('iframe')!;

	await vi.waitFor(() => expect(frame.contentDocument?.querySelector('article')).toBeTruthy());
	const doc = frame.contentDocument!;

	for (const selector of ['html', 'body', 'body > div', '.carousel', 'article', '.card']) {
		const style = getComputedStyle(doc.querySelector(selector)!);

		expect(style.backgroundColor, selector).toBe('rgba(0, 0, 0, 0)');
		expect(style.backgroundImage, selector).toBe('none');
	}

	expect(getComputedStyle(doc.querySelector('h2')!).color).toBe(
		getComputedStyle(document.body).color
	);
	expect(getComputedStyle(doc.querySelector('article')!).borderTopStyle).toBe('solid');
	expect(getComputedStyle(doc.querySelector('[role=status]')!).backgroundColor).toBe(
		'rgb(0, 128, 0)'
	);
	expect(getComputedStyle(doc.querySelector('rect')!).fill).toBe('rgb(0, 0, 255)');
});

it('draws model-styled HTML and SVG with the same fonts as Llama UI', async () => {
	const sample = 'Llama WWW iii 0123456789';
	const { container } = render(
		ChatMessageAgentTrace,
		reply(`<style>
			* { font-family: -apple-system, system-ui, sans-serif !important }
			.hash { font-family: Menlo, monospace !important }
		</style>
		<div style="font: 600 18px system-ui !important"><span>${sample}</span></div>
		<code style="font-family: monospace">${sample}</code>
		<div class="hash">${sample}</div>
		<svg><text font-family="Arial">${sample}</text></svg>`)
	);
	const frame = container.querySelector('iframe')!;

	await vi.waitFor(() => expect(frame.contentDocument?.querySelector('text')).toBeTruthy());
	const doc = frame.contentDocument!;
	const reference = document.createElement('div');

	reference.style.cssText = 'position:fixed; white-space:nowrap';
	reference.innerHTML = '<span></span><svg><text></text></svg>';
	container.append(reference);
	for (const [selector, family] of [
		['span', 'Llama Sans'],
		['code', 'Llama Mono'],
		['.hash', 'Llama Mono'],
		['text', 'Llama Sans']
	]) {
		const node = doc.querySelector(selector)!;
		const style = getComputedStyle(node);

		if (selector === 'span') {
			expect(style.fontSize).toBe('18px');
			expect(style.fontWeight).toBe('600');
		}

		const font = `${style.fontWeight} ${style.fontSize} "${family}"`;
		const target =
			selector === 'text' ? reference.querySelector('text')! : reference.querySelector('span')!;

		target.textContent = sample;
		target.style.font = font;
		await vi.waitFor(async () => {
			for (const faces of await Promise.all([document.fonts.load(font), doc.fonts.load(font)])) {
				expect(faces[0]?.status, selector).toBe('loaded');
			}
		});
		const range = doc.createRange();
		const expected = document.createRange();

		range.selectNodeContents(node);
		expected.selectNodeContents(target);
		expect(style.fontFamily, selector).toContain(family);

		if (family === 'Llama Sans')
			expect(style.fontFamily).toMatch(/^["']?Llama Sans["']?, system-ui/);

		await vi.waitFor(() => {
			expect(range.getBoundingClientRect().width, selector).toBeCloseTo(
				expected.getBoundingClientRect().width,
				0
			);
		});
	}
});

it('keeps visuals in transcript order and resizes for expanded rows on a phone', async () => {
	const rows = reply(`<style>td{font-weight:700}</style>
		<table><tr><td><svg viewBox="0 0 16 16" width="18"><circle cx="8" cy="8" r="6"/></svg>Local</td></tr></table>
		<details><summary>More</summary><p>Expanded information</p></details>
		<div class="carousel"><div>First</div><div>Second</div></div>`);
	const screen = render(ChatMessageAgentTrace, rows);

	screen.container.style.width = '320px';
	const frame = screen.container.querySelector('iframe')!;

	expect(frame.title).toBe('Comparison');
	await vi.waitFor(() =>
		expect(frame.contentDocument?.querySelector('td svg circle')).toBeTruthy()
	);
	const doc = frame.contentDocument!;

	expect(doc.defaultView!.getComputedStyle(doc.querySelector('td')!).fontWeight).toBe('700');
	const carousel = doc.querySelector('.carousel')!;

	expect(carousel.scrollWidth).toBeGreaterThan(carousel.clientWidth);
	expect(doc.documentElement.scrollWidth).toBeLessThanOrEqual(320);
	const order = [...screen.container.querySelectorAll('.agent-trace-text, iframe')];

	expect(order[0].textContent).toContain('Before');
	expect(order[1]).toBe(frame);
	expect(order[2].textContent).toContain('After');
	await vi.waitFor(() => expect(frame.style.height).not.toBe(''));
	const initial = frame.clientHeight;

	doc.querySelector('summary')!.click();
	await vi.waitFor(() => expect(frame.clientHeight).toBeGreaterThan(initial));
	await screen.rerender({ ...rows, toolMessages: [...rows.toolMessages] });
	expect(doc.querySelector('details')?.open).toBe(true);
});

it('scrolls across the phone while keeping text and resting cards inset', async () => {
	await page.viewport(390, 844);
	try {
		const { message, toolMessages } = reply(`
			<h2>Workflows</h2>
			<div class="carousel"><div>First</div><div>Second</div><div>Last</div></div>
			<div style="padding:10px"><section style="overflow-x:auto"><div style="width:700px">Wide</div></section></div>
			<details><summary>More</summary><div class="carousel"><div>Left</div><div>Right</div></div></details>`);

		message.content =
			'Before\n\n| Column | Column |\n| --- | --- |\n| ' + 'x'.repeat(90) + ' | End |';
		const { container } = render(ChatMessages, { messages: [message, ...toolMessages] });

		await vi.waitFor(() =>
			expect(container.querySelector('iframe')?.contentDocument?.querySelector('h2')).toBeTruthy()
		);
		const frame = container.querySelector('iframe')!;
		const doc = frame.contentDocument!;
		const carousel = doc.querySelector('.carousel')!;
		const text = container.querySelector('.agent-trace-text')!;
		const gutter = text.getBoundingClientRect().left;

		expect(gutter).toBe(16);
		await vi.waitFor(() => expect(frame.clientWidth).toBe(390));
		expect(frame.getBoundingClientRect().left).toBe(0);
		expect(doc.querySelector('h2')!.getBoundingClientRect().left).toBe(gutter);
		for (const row of [
			carousel,
			doc.querySelector('section')!,
			container.querySelector('.table-wrapper')!
		]) {
			expect(row.getBoundingClientRect().left).toBe(0);
			expect(row.getBoundingClientRect().right).toBe(390);
			expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
		}
		expect(carousel.firstElementChild!.getBoundingClientRect().left).toBe(gutter);
		const y = carousel.getBoundingClientRect().top + 5;

		expect(carousel.contains(doc.elementFromPoint(388, y))).toBe(true);
		carousel.scrollLeft = carousel.scrollWidth;
		await vi.waitFor(() =>
			expect(carousel.lastElementChild!.getBoundingClientRect().right).toBeCloseTo(390 - gutter, 0)
		);
		expect(carousel.contains(doc.elementFromPoint(2, y))).toBe(true);
		doc.querySelector('summary')!.click();
		await vi.waitFor(() => expect(doc.querySelector('details .carousel')!.clientWidth).toBe(390));
		expect(document.documentElement.scrollWidth).toBe(390);
		await page.viewport(1280, 900);
		await vi.waitFor(() => expect(frame.clientWidth).toBe(text.clientWidth));
		await vi.waitFor(() => expect(doc.querySelector('h2')!.getBoundingClientRect().left).toBe(0));
		expect(carousel.clientWidth).toBe(frame.clientWidth);
	} finally {
		await page.viewport(1280, 900);
	}
});

it.each([320, 960])('fits tall visuals at %i px and preserves inner scrolling', async (width) => {
	const { container } = render(
		ChatMessageAgentTrace,
		reply(`<style>body { height: 100vh; overflow-y: auto }</style>
			<details open><summary>More</summary><div style="height: 2400px">Tall</div></details>
			<section style="height: 80px; overflow: auto"><div style="height: 400px">List</div></section>`)
	);

	container.style.width = width + 'px';
	const frame = container.querySelector('iframe')!;

	await vi.waitFor(() => expect(frame.clientHeight).toBeGreaterThan(2400));
	const doc = frame.contentDocument!;
	const panel = doc.querySelector('section')!;

	expect(doc.documentElement.scrollHeight).toBeLessThanOrEqual(frame.clientHeight);
	expect(panel.getBoundingClientRect().bottom).toBeLessThanOrEqual(frame.clientHeight);
	panel.scrollTop = 42;
	expect(panel.scrollTop).toBe(42);

	doc.querySelector('summary')!.click();
	await vi.waitFor(() => expect(frame.clientHeight).toBeLessThan(200));
	expect(panel.scrollTop).toBe(42);
});

it('isolates CSS and removes active content, navigation and external references', async () => {
	const { container } = render(
		ChatMessageAgentTrace,
		reply(`
		<style>body{--visual-test:inside}</style><script>parent.document.title='changed'</script>
		<meta http-equiv="refresh" content="0;url=/test"><iframe></iframe>
		<form><input autofocus></form><a href="/test">Test</a><img src="/test">
		<svg onload="alert(1)"><foreignObject>no</foreignObject><use href="/test#icon"/><use href="#icon"/></svg>`)
	);
	const frame = container.querySelector('iframe')!;

	await vi.waitFor(() => expect(frame.contentDocument?.querySelector('svg')).toBeTruthy());
	const doc = frame.contentDocument!;

	expect(frame.sandbox.value).toBe('allow-same-origin');
	expect(doc.head.querySelector('meta')?.content).toContain("default-src 'none'");
	expect(
		doc.body.querySelector('script,meta,iframe,form,input,a,img,foreignObject,[onload]')
	).toBeNull();
	expect(doc.querySelector('use')?.hasAttribute('href')).toBe(false);
	expect(doc.querySelector('use:last-child')?.getAttribute('href')).toBe('#icon');
	expect(getComputedStyle(document.body).getPropertyValue('--visual-test')).toBe('');
});

it('does not render a partial, failed, unrelated or oversized call', async () => {
	const { message, toolMessages } = reply('<svg></svg>');
	const screen = render(ChatMessageAgentTrace, {
		isLastAssistantMessage: true,
		isStreaming: true,
		message
	});

	expect(screen.container.querySelector('iframe')).toBeNull();
	for (const result of [{ content: 'Error: denied' }, { toolCallId: 'other' }, { content: '{}' }]) {
		await screen.rerender({ message, toolMessages: [{ ...toolMessages[0], ...result }] });
		expect(screen.container.querySelector('iframe')).toBeNull();
	}
	await screen.rerender(reply('a'.repeat(65537)));
	expect(screen.container.querySelector('iframe')).toBeNull();
	await screen.rerender(reply('<svg></svg>'));
	expect(screen.container.querySelectorAll('iframe')).toHaveLength(1);
});

function sendVisual(
	store: ServerSessions,
	seq: number,
	options: VisualOptions,
	result = '{"display":"html"}'
) {
	const data = { seq, synthetic: false, timestamp: seq };
	const args = { ...options, html: `<h2>Version ${seq}</h2>`, title: 'Comparison' };
	const call = {
		function: { arguments: JSON.stringify(args), name: 'render_html' },
		id: 'visual',
		type: 'function' as const
	};

	store.event({
		data: {
			...data,
			id: 'assistant-' + seq,
			message: { role: MessageRole.ASSISTANT, tool_calls: [call] },
			parent: store.active?.currNode ?? ''
		},
		type: 'message'
	});
	store.event({
		data: {
			...data,
			id: 'tool-' + seq,
			message: { content: result, role: MessageRole.TOOL, tool_call_id: call.id },
			parent: 'assistant-' + seq,
			seq: seq + 1
		},
		type: 'message'
	});
}

it('opens successful live canvas artifacts and updates the same tab by ID', async () => {
	await page.viewport(1280, 900);
	const store = new ServerSessions();
	const options = { artifact_id: 'comparison', placement: 'canvas' };

	store.active = { currNode: null, id: 'session', lastModified: 1, name: 'Test' };
	render(ChatScreenTestWrapper, { canvas: true });
	const panel = page.getByRole('complementary', { name: 'Canvas' });
	const trace = render(ChatMessageAgentTrace, reply('<h2>Version 5</h2>', options));
	const card = trace.getByRole('button', { name: 'Open Comparison in canvas' });

	await expect.element(card).toBeVisible();
	await expect.element(trace.getByText('HTML artifact')).toBeVisible();
	expect(trace.container.querySelector('iframe')).toBeNull();
	sendVisual(store, 1, { placement: 'inline' });
	sendVisual(store, 3, options, 'Error: denied');
	await expect.element(panel).not.toBeInTheDocument();

	sendVisual(store, 5, options);
	await expect.element(panel.getByRole('tab', { name: 'Comparison' })).toBeVisible();
	const heading = () =>
		panel.element().querySelector('iframe')?.contentDocument?.querySelector('h2')?.textContent;

	await vi.waitFor(() => expect(heading()).toBe('Version 5'));
	sendVisual(store, 7, options);
	await vi.waitFor(() => expect(heading()).toBe('Version 7'));
	expect(panel.getByRole('tab').all()).toHaveLength(1);
	await panel.getByRole('button', { name: 'Hide canvas' }).click();
	await expect.element(panel).not.toBeInTheDocument();
	store.disconnected();
	sendVisual(store, 9, options);
	await expect.element(panel).not.toBeInTheDocument();
	await card.click();
	await expect.element(panel).toBeVisible();
	await vi.waitFor(() => expect(heading()).toBe('Version 5'));
	expect(panel.getByRole('tab').all()).toHaveLength(1);
});

it('fits the artifact card in narrow chats and opens full screen without opening a canvas tab', async () => {
	await page.viewport(320, 780);
	try {
		render(ChatScreenTestWrapper, { canvas: true });
		const trace = render(
			ChatMessageAgentTrace,
			reply('<h2>Guide</h2>', {
				placement: 'canvas'
			})
		);

		trace.container.style.paddingInline = '16px';
		const card = trace.getByRole('region', { name: 'HTML artifact' });
		const expand = card.getByRole('button', { name: 'Full screen' });
		const dialog = page.getByRole('dialog', { name: 'Comparison' });
		const drawer = page.getByRole('dialog', { name: 'Canvas' });

		await expect.element(expand).toBeVisible();
		expect(card.element().scrollWidth).toBeLessThanOrEqual(card.element().clientWidth);
		expect(card.element().getBoundingClientRect().right).toBeLessThanOrEqual(304);
		await expand.click();
		await expect.element(dialog).toBeVisible();
		await dialog.getByRole('button', { name: 'Exit full screen' }).click();
		await expect.element(dialog).not.toBeInTheDocument();
		await expect.element(drawer).not.toBeInTheDocument();
		await card.getByRole('button', { name: 'Open Comparison in canvas' }).click();
		await expect.element(drawer.getByRole('tab', { name: 'Comparison' })).toBeVisible();
	} finally {
		await page.viewport(1280, 900);
	}
});

it('keeps unnamed canvas artifacts separate when the model reuses a tool call ID on mobile', async () => {
	await page.viewport(390, 844);
	try {
		const store = new ServerSessions();

		store.active = { currNode: null, id: 'session', lastModified: 1, name: 'Test' };
		render(ChatScreenTestWrapper, { canvas: true });
		sendVisual(store, 1, { placement: 'canvas' });
		const drawer = page.getByRole('dialog', { name: 'Canvas' });

		await expect.element(drawer.getByRole('tab')).toBeVisible();
		sendVisual(store, 3, { placement: 'canvas' });
		await vi.waitFor(() => expect(drawer.getByRole('tab').all()).toHaveLength(2));
	} finally {
		await page.viewport(1280, 900);
	}
});

it.each([390, 1440])(
	'opens an older inline visual in full screen at %i px and returns to chat or canvas',
	async (width) => {
		await page.viewport(width, 844);
		try {
			render(ChatScreenTestWrapper, { canvas: true });
			const trace = render(
				ChatMessageAgentTrace,
				reply(
					'<details><summary>Device</summary>Info</details><div style="height:1800px">Tall</div>'
				)
			);
			const trigger = trace.getByRole('button', { name: 'Full screen' });
			const dialog = page.getByRole('dialog', { name: 'Comparison' });
			const inline = trace.container.querySelector('iframe')!;

			await vi.waitFor(() => expect(inline.contentDocument?.querySelector('details')).toBeTruthy());
			inline.contentDocument!.querySelector('summary')!.click();
			expect(trigger.element().getBoundingClientRect().bottom).toBeLessThanOrEqual(
				inline.getBoundingClientRect().top
			);
			await trigger.click();
			await expect.element(dialog).toBeVisible();
			const frame = dialog.element().querySelector('iframe')!;

			await vi.waitFor(() => expect(frame.contentDocument?.querySelector('details')).toBeTruthy());
			expect(dialog.element().clientWidth).toBe(width);
			expect(dialog.element().clientHeight).toBe(844);
			expect(frame.clientHeight).toBeGreaterThan(700);
			expect(frame.sandbox.contains('allow-scripts')).toBe(false);
			const doc = frame.contentDocument!;

			doc.documentElement.scrollTop = 500;
			expect(doc.documentElement.scrollTop).toBe(500);
			doc.querySelector('summary')!.focus();
			expect(document.activeElement).toBe(frame);
			await dialog.getByRole('button', { name: 'Exit full screen' }).click();
			await expect.element(dialog).not.toBeInTheDocument();
			expect(inline.contentDocument!.querySelector('details')!.open).toBe(true);
			await trace.getByRole('button', { name: 'Open in canvas' }).click();
			const canvas = page.getByRole(width === 390 ? 'dialog' : 'complementary', { name: 'Canvas' });

			await canvas.getByRole('button', { name: 'Full screen' }).click();
			await expect.element(dialog).toBeVisible();
			await vi.waitFor(() => expect(dialog.element().contains(document.activeElement)).toBe(true));
			await userEvent.keyboard('{Escape}');
			await expect.element(dialog).not.toBeInTheDocument();
			await expect.element(canvas.getByRole('tab', { name: 'Comparison' })).toBeVisible();
		} finally {
			await page.viewport(1280, 900);
		}
	}
);

it('opens an inline visual in the mobile canvas drawer and docks it beside chat on desktop', async () => {
	await page.viewport(390, 844);
	try {
		const { message, toolMessages } = reply('<h2>Preview</h2><script>window.alert(1)</script>');

		vi.spyOn(conversationsStore, 'activeMessages', 'get').mockReturnValue([
			message,
			...toolMessages
		]);
		render(ChatScreenTestWrapper, { layout: true });
		const trigger = page.getByRole('button', { name: 'Open in canvas' });

		await trigger.click();
		const drawer = page.getByRole('dialog', { name: 'Canvas' });

		await expect.element(drawer.getByRole('tab', { name: 'Comparison' })).toBeVisible();
		const frame = drawer.element().querySelector('iframe')!;

		await vi.waitFor(() =>
			expect(frame.contentDocument?.querySelector('h2')?.textContent).toBe('Preview')
		);
		expect(frame.sandbox.contains('allow-scripts')).toBe(false);
		expect(frame.contentDocument?.querySelector('script')).toBeNull();
		await Promise.all(
			drawer
				.element()
				.getAnimations()
				.map((animation) => animation.finished)
		);
		await drawer.getByRole('button', { name: 'Hide canvas' }).click();
		await expect.element(drawer).not.toBeInTheDocument();
		await page.getByRole('button', { name: 'Show canvas' }).click();
		await expect.element(drawer).toBeVisible();
		expect(drawer.getByRole('tab').all()).toHaveLength(1);
		await page.viewport(1440, 900);
		const panel = page.getByRole('complementary', { name: 'Canvas' });

		await expect.element(panel.getByRole('tabpanel', { name: 'Comparison' })).toBeVisible();
		await expect.element(drawer).not.toBeInTheDocument();
		await panel.getByRole('button', { name: 'Close tab' }).click();
		await expect.element(panel).not.toBeInTheDocument();
	} finally {
		vi.restoreAllMocks();
		await page.viewport(1280, 900);
	}
});

it('keeps chat and its existing cards to the left of the desktop canvas', async () => {
	await page.viewport(1440, 900);
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	vi.spyOn(chatSidePanelStore, 'canDock', 'get').mockReturnValue(true);
	const expanded = uiStore.isSidebarExpanded;
	const { message, toolMessages } = reply('<h2>Preview</h2>');

	uiStore.isSidebarExpanded = true;
	vi.spyOn(conversationsStore, 'activeMessages', 'get').mockReturnValue([message, ...toolMessages]);

	try {
		const screen = render(ChatScreenTestWrapper, { layout: true });
		const cards = screen.getByRole('complementary', { name: 'Side panel' });

		await expect.element(cards).toBeVisible();
		const panel = screen.getByRole('complementary', { name: 'Canvas' });

		await screen.getByRole('button', { name: 'Open in canvas' }).click();
		await expect.element(panel).toBeVisible();
		const main = screen.getByRole('main').element();

		await Promise.all(
			cards
				.element()
				.getAnimations()
				.map((animation) => animation.finished)
		);
		expect(panel.element().clientWidth).toBeGreaterThan(0);
		expect(main.getBoundingClientRect().right).toBeLessThanOrEqual(
			cards.element().getBoundingClientRect().left
		);
		expect(cards.element().getBoundingClientRect().right).toBeLessThanOrEqual(
			panel.element().getBoundingClientRect().left
		);
		expect(panel.element().getBoundingClientRect().right).toBe(
			document.documentElement.clientWidth
		);
		await panel.getByRole('button', { name: 'Hide canvas' }).click();
		await expect.element(panel).not.toBeInTheDocument();
		await expect.element(cards).toBeVisible();
	} finally {
		uiStore.isSidebarExpanded = expanded;
		vi.restoreAllMocks();
		await page.viewport(1280, 900);
	}
});

it.each([false, true])(
	'toggles session cards and canvas independently with title bar overlay %s',
	async (overlay) => {
		await page.viewport(1440, 900);
		const original = deviceStore.isWindowControlsOverlay;
		const root = document.documentElement;
		const previous = root.style.getPropertyValue('--titlebar-area-height');
		const { message, toolMessages } = reply('<h2>Preview</h2>', { placement: 'canvas' });
		const [result, answer] = toolMessages;
		const next: DatabaseMessage = {
			...answer,
			toolCalls: JSON.stringify([
				{
					function: {
						arguments: JSON.stringify({ html: '<h2>Guide</h2>', title: 'Guide' }),
						name: 'render_html'
					},
					id: 'visual'
				}
			])
		};
		const second = { ...result, id: 'second' };

		vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
		vi.spyOn(chatSidePanelStore, 'canDock', 'get').mockReturnValue(true);
		vi.spyOn(conversationsStore, 'activeMessages', 'get').mockReturnValue([
			message,
			result,
			next,
			second
		]);
		const initiallyOpen = chatSidePanelStore.isOpen;

		try {
			if (!initiallyOpen) chatSidePanelStore.toggleOpen();

			deviceStore.isWindowControlsOverlay = overlay;
			root.style.setProperty('--titlebar-area-height', overlay ? '48px' : '0px');
			const screen = render(ChatScreenTestWrapper, { layout: true });
			const cards = screen.getByRole('complementary', { name: 'Side panel' });
			const canvas = screen.getByRole('complementary', { name: 'Canvas' });
			const toggle = screen.getByRole('button', { name: 'Hide side panel' });
			const open = screen.getByRole('button', { name: 'Show canvas' });

			await expect.element(toggle).toBeVisible();
			const top = toggle.element().getBoundingClientRect();

			expect(open.element().getBoundingClientRect().left).toBeGreaterThan(top.right);
			expect(cards.element().getBoundingClientRect().top).toBeGreaterThan(top.bottom);
			await open.click();
			await expect.element(canvas).toBeVisible();
			expect(toggle.element().getBoundingClientRect().right).toBeLessThan(
				canvas.element().getBoundingClientRect().left
			);
			const hide = canvas.getByRole('button', { name: 'Hide canvas' });

			expect(canvas.element().getBoundingClientRect().top).toBe(0);
			expect(hide.element().getBoundingClientRect().top).toBeCloseTo(top.top, 0);

			if (overlay) expect(top.bottom).toBeLessThanOrEqual(48);

			await canvas.getByRole('button', { exact: true, name: 'Comparison' }).click();
			await expect.element(canvas.getByRole('tab', { name: 'Comparison' })).toBeVisible();
			await canvas.getByRole('button', { name: 'Open canvas tab' }).click();
			await page.getByRole('button', { exact: true, name: 'Guide' }).click();
			await expect.element(canvas.getByRole('tabpanel', { name: 'Guide' })).toBeVisible();

			await toggle.click();
			await expect.element(cards).not.toBeInTheDocument();
			await expect.element(canvas).toBeVisible();
			await hide.click();
			await expect.element(canvas).not.toBeInTheDocument();
			await open.click();
			await expect.element(canvas.getByRole('tabpanel', { name: 'Guide' })).toBeVisible();
			expect(canvas.getByRole('tab').all()).toHaveLength(2);
			await screen.getByRole('button', { name: 'Show side panel' }).click();
			await expect.element(cards).toBeVisible();
			await expect.element(canvas).toBeVisible();
		} finally {
			if (initiallyOpen !== chatSidePanelStore.isOpen) chatSidePanelStore.toggleOpen();

			deviceStore.isWindowControlsOverlay = original;
			root.style.setProperty('--titlebar-area-height', previous);
			vi.restoreAllMocks();
			await page.viewport(1280, 900);
		}
	}
);

it.each([true, false])(
	'resizes the desktop canvas by dragging with cards visible %s',
	async (showCards) => {
		await page.viewport(1600, 900);
		vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
		vi.spyOn(chatSidePanelStore, 'canDock', 'get').mockReturnValue(true);
		const { message, toolMessages } = reply('<div style="height:600px">Preview</div>', {
			placement: 'canvas'
		});

		vi.spyOn(conversationsStore, 'activeMessages', 'get').mockReturnValue([
			message,
			...toolMessages
		]);
		const initiallyOpen = chatSidePanelStore.isOpen;
		const expanded = uiStore.isSidebarExpanded;
		const saved = localStorage.getItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY);

		try {
			uiStore.isSidebarExpanded = false;

			if (initiallyOpen !== showCards) chatSidePanelStore.toggleOpen();

			localStorage.removeItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY);
			const screen = render(ChatScreenTestWrapper, { layout: true });
			const canvas = screen.getByRole('complementary', { name: 'Canvas' });
			const handle = screen.getByRole('separator', { name: 'Resize canvas' });
			const cards = screen.getByRole('complementary', { name: 'Side panel' });

			await screen.getByRole('button', { name: 'Open Comparison in canvas' }).click();
			await expect.element(handle).toBeVisible();

			if (showCards)
				await Promise.all(
					cards
						.element()
						.getAnimations()
						.map((a) => a.finished)
				);

			const width = () => canvas.element().clientWidth;
			const original = width();
			const cardWidth = showCards ? cards.element().clientWidth : 0;

			await userEvent.dragAndDrop(handle, canvas, {
				force: true,
				targetPosition: { x: 100, y: 300 }
			});
			await expect.poll(width).toBeLessThan(original - 80);
			const resized = width();

			expect(localStorage.getItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY)).not.toBeNull();

			if (showCards) expect(cards.element().clientWidth).toBe(cardWidth);
			else await expect.element(cards).not.toBeInTheDocument();

			await canvas.getByRole('button', { name: 'Hide canvas' }).click();
			await screen.getByRole('button', { name: 'Show canvas' }).click();
			await expect.poll(width).toBe(resized);
			(handle.element() as HTMLElement).focus();
			await userEvent.keyboard('{ArrowLeft}');
			await expect.poll(width).toBeGreaterThan(resized);
			await handle.dblClick();
			await expect.poll(width).toBe(original);
			expect(localStorage.getItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY)).toBeNull();

			await userEvent.dragAndDrop(handle, screen.getByRole('main'), {
				force: true,
				targetPosition: { x: 12, y: 300 }
			});
			await expect.poll(width).toBeGreaterThan(original + 80);
			expect(screen.getByRole('main').element().clientWidth).toBeGreaterThanOrEqual(319);
			await handle.dblClick();
		} finally {
			if (saved === null) localStorage.removeItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY);
			else localStorage.setItem(CHAT_CANVAS_SPLIT_LOCALSTORAGE_KEY, saved);

			if (initiallyOpen !== chatSidePanelStore.isOpen) chatSidePanelStore.toggleOpen();

			uiStore.isSidebarExpanded = expanded;
			vi.restoreAllMocks();
			await page.viewport(1280, 900);
		}
	}
);
