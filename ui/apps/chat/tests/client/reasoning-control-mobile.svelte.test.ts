import '../../src/app.css';
import ChatMessages from './components/ChatMessagesWrapper.svelte';
import ModelsSelectorWrapper from './components/ModelsSelectorWrapper.svelte';
import { gaugePopup } from '#lib/components/app/chat/ChatForm/ChatFormContextGauge/gauge-popup.svelte.ts';
import ChatScreenContextKey from '#lib/components/app/chat/ChatScreen/ChatScreenContextKey.svelte';
import { MessageRole, MessageType, ReasoningEffort, ServerRole } from '#lib/enums/index.ts';
import {
	contextStatsStore,
	conversationsStore,
	modelsStore,
	serverStore,
	settingsStore
} from '#lib/stores/index.ts';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const currentModel = 'org/Atlas-8B:Q4_K_M';

beforeEach(async () => {
	await page.viewport(390, 844);
	serverStore.role = ServerRole.ROUTER;
	vi.spyOn(modelsStore, 'fetch').mockResolvedValue(undefined);
	vi.spyOn(modelsStore.props, 'fetchModalitiesForLoadedModels').mockResolvedValue(undefined);
	modelsStore.models = [
		{ capabilities: [], id: currentModel, model: currentModel, name: currentModel }
	];
});

afterEach(async () => {
	gaugePopup.open = false;
	vi.restoreAllMocks();
	modelsStore.models = [];
	await page.viewport(1280, 900);
});

it('keeps the selected effort inside the sheet on a phone', async () => {
	let effort = $state(ReasoningEffort.MEDIUM);

	vi.spyOn(conversationsStore.preferences, 'getReasoningEffort').mockImplementation(() => effort);
	vi.spyOn(conversationsStore.preferences, 'setReasoningEffort').mockImplementation(
		async (value) => {
			effort = value;
		}
	);
	const screen = render(ModelsSelectorWrapper, { currentModel, showReasoning: true });
	const trigger = screen.getByRole('button');

	await expect.element(trigger).toHaveTextContent('Atlas');
	await expect.element(trigger).not.toHaveTextContent('Medium');
	const button = trigger.element();

	await trigger.click();
	const sheet = page.getByRole('dialog');

	await sheet.getByRole('button', { name: /Reasoning effort/ }).click();
	await expect.element(sheet.getByRole('button', { name: /^Off/ })).toBeVisible();
	await expect.element(sheet.getByRole('button', { name: /^Max/ })).toBeVisible();
	await sheet.getByRole('button', { name: /^High/ }).click();
	await expect.element(sheet.getByRole('button', { name: /Reasoning effort High/ })).toBeVisible();
	expect(button.textContent).not.toContain('High');
	await expect.element(sheet.getByRole('button', { name: /^Off/ })).not.toBeInTheDocument();
});

it('shows a filled mobile model trigger at rest', async () => {
	const screen = render(ModelsSelectorWrapper, { currentModel });
	const trigger = screen.getByRole('button');

	await expect.element(trigger).toHaveTextContent('Atlas');
	const button = trigger.element();
	const transparent = 'rgba(0, 0, 0, 0)';

	expect(getComputedStyle(button).backgroundColor).not.toBe(transparent);
	expect(getComputedStyle(button).boxShadow).not.toBe('none');
	await trigger.click();
	await expect.element(page.getByRole('dialog')).toBeVisible();
	expect(button.getAttribute('aria-expanded')).toBe('true');
});

it.each([0, 50, 100, 105])('shows %i%% usage below the environment key', async (percent) => {
	vi.spyOn(contextStatsStore, 'isActiveModelLoaded', 'get').mockReturnValue(true);
	vi.spyOn(contextStatsStore, 'contextPercent', 'get').mockReturnValue(percent);
	const screen = render(ChatScreenContextKey, { belowEnvironment: true });
	const gauge = screen.getByRole('button', { name: 'Context usage, ' + percent + '% used' });
	const key = gauge.element();
	const arc = key.querySelector('circle[stroke-dasharray]')!;

	expect(parseFloat(getComputedStyle(key).marginTop)).toBeGreaterThan(
		key.getBoundingClientRect().height
	);
	expect(Number(arc.getAttribute('stroke-dashoffset'))).toBeCloseTo(
		Number(arc.getAttribute('stroke-dasharray')) * (1 - Math.min(percent, 100) / 100)
	);
});

it('opens context details from the corner instead of the model trigger', async () => {
	vi.spyOn(contextStatsStore, 'contextPercent', 'get').mockReturnValue(50);
	const selector = render(ModelsSelectorWrapper, { currentModel });

	expect(selector.container.querySelector('circle[stroke-dasharray]')).toBeNull();
	const screen = render(ChatScreenContextKey, { belowEnvironment: true });

	await screen.getByRole('button', { name: /Context usage/ }).click();
	await expect.element(page.getByRole('dialog', { name: 'Context' })).toBeVisible();
});

it('keeps the corner key and loads the selected model only on request', async () => {
	vi.spyOn(contextStatsStore, 'activeModelId', 'get').mockReturnValue(currentModel);
	vi.spyOn(contextStatsStore, 'isActiveModelLoaded', 'get').mockReturnValue(false);
	vi.spyOn(contextStatsStore, 'contextPercent', 'get').mockReturnValue(null);
	const load = vi.spyOn(modelsStore.status, 'load').mockResolvedValue(undefined);
	const screen = render(ChatScreenContextKey, { belowEnvironment: true });

	await screen.getByRole('button', { name: 'Context usage' }).click();
	const drawer = page.getByRole('dialog', { name: 'Context' });

	await expect.element(drawer.getByRole('button', { name: 'Load model' })).toBeVisible();
	expect(load).not.toHaveBeenCalled();
	await drawer.getByRole('button', { name: 'Load model' }).click();
	expect(load).toHaveBeenCalledExactlyOnceWith(currentModel);
});

it('keeps reasoning out of model pickers without the chat control', async () => {
	const screen = render(ModelsSelectorWrapper, { currentModel });

	await screen.getByRole('button').click();
	await expect.element(page.getByRole('dialog').getByText('All models')).toBeVisible();
	await expect.element(page.getByText('Reasoning effort')).not.toBeInTheDocument();
	await expect.element(page.getByText('Context', { exact: true })).not.toBeInTheDocument();
});

it.each([320, 390])(
	'keeps the assistant model beside the actions with statistics off at %i px',
	async (width) => {
		await page.viewport(width, 844);
		vi.spyOn(settingsStore, 'config', 'get').mockReturnValue({
			...settingsStore.config,
			showMessageStats: false
		});
		const modelId = width === 320 ? 'org/Atlas-Long-Model-Name-35B-A3B:Q4_K_M' : currentModel;

		modelsStore.models = [{ capabilities: [], id: modelId, model: modelId, name: modelId }];
		const screen = render(ChatMessages, {
			messages: [
				{
					children: [],
					content: 'Hello',
					convId: 'session',
					id: 'reply',
					model: modelId,
					parent: null,
					role: MessageRole.ASSISTANT,
					timestamp: 1,
					type: MessageType.TEXT
				}
			]
		});
		const model = screen.getByRole('button', { name: /Atlas/ });

		await expect.element(model).toBeVisible();
		const trigger = model.element();
		const action = screen.container.querySelector('.lucide-copy')!.closest('button')!;

		expect(getComputedStyle(trigger).backgroundColor).toBe('rgba(0, 0, 0, 0)');
		const rect = trigger.getBoundingClientRect();
		const icon = action.getBoundingClientRect();

		expect(Math.abs(rect.top + rect.height / 2 - icon.top - icon.height / 2)).toBeLessThan(2);
		expect(rect.left).toBeGreaterThanOrEqual(0);
		expect(getComputedStyle(model.getByText(/Atlas/).element()).fontSize).toBe('14px');
		expect(action.querySelector('svg')!.getBoundingClientRect().width).toBe(14);
		expect(icon.width).toBe(20);
		expect(getComputedStyle(trigger).paddingLeft).toBe('0px');
		expect(getComputedStyle(trigger).paddingRight).toBe('0px');
		const row = trigger.parentElement!.parentElement!.getBoundingClientRect();
		const actions = action.parentElement!.getBoundingClientRect();

		expect(icon.left).toBeCloseTo(row.left, 0);
		expect(rect.right).toBeCloseTo(row.right, 0);
		expect(rect.left - actions.right).toBeGreaterThanOrEqual(11.9);
		expect(getComputedStyle(action.parentElement!).columnGap).toBe('10px');
		expect(icon.right).toBeLessThanOrEqual(width);
		await model.click();
		await expect.element(page.getByRole('dialog')).toBeVisible();
	}
);

it.each([320, 390, 430])(
	'keeps the full model and generation stats in one scrollable row at %i px',
	async (width) => {
		await page.viewport(width, 844);
		const modelId = 'unsloth/NemoChonk-Nano-95B-A7B-Preview-GGUF:Q8_K_XL';
		const llm = { predicted_ms: 151000, predicted_n: 8516, prompt_ms: 1000, prompt_n: 50 };

		modelsStore.models = [{ capabilities: [], id: modelId, model: modelId, name: modelId }];
		const screen = render(ChatMessages, {
			messages: [
				{
					children: [],
					content: 'Hello',
					convId: 'session',
					id: 'reply',
					model: modelId,
					parent: null,
					role: MessageRole.ASSISTANT,
					timestamp: 1,
					timings: {
						...llm,
						agentic: { llm, toolCallsCount: 1, toolsMs: 12000, totalMs: 164000, turns: 2 }
					},
					type: MessageType.TEXT
				}
			]
		});
		const model = screen.getByRole('button', { name: /NemoChonk/ });

		await expect.element(model).toBeVisible();
		const row = screen.container.querySelector('.info')!.firstElementChild!;
		const stats = row.querySelectorAll('button[data-tooltip-trigger]');

		let prev = model.element().getBoundingClientRect();

		const name = model.getByText('NemoChonk-Nano').element();

		expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
		await expect.element(model.getByText('95B-A7B')).toBeVisible();
		expect(prev.left).toBeCloseTo(16, 0);
		expect(stats).toHaveLength(4);
		for (const stat of stats) {
			const rect = stat.getBoundingClientRect();

			expect(rect.left - prev.right).toBeCloseTo(14, 0);
			expect(rect.top + rect.height / 2).toBeCloseTo(prev.top + prev.height / 2, 0);
			prev = rect;
		}

		expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
		row.scrollLeft = row.scrollWidth;
		expect(stats[3].getBoundingClientRect().right).toBeCloseTo(width - 16, 0);
		row.scrollLeft = 0;
		expect(document.documentElement.scrollWidth).toBe(width);
		await model.click();
		await expect.element(page.getByRole('dialog')).toBeVisible();
	}
);
