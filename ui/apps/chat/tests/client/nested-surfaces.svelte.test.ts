// The sidebar's action rows are the third of three nested surfaces: the page, the sidebar on it
// and a row inset in the sidebar. This holds the rule app.css states for them, on what the browser
// actually renders: a row takes the one corner every row of the sidebar has, an action's and a
// chat's alike, and sits inset by the strip's padding.
import '../../src/app.css';
import { activateMcp } from '../helpers/mcp';
import SidebarNavigationActions from '@ggml-org/llama-ui/chat/components/app/navigation/SidebarNavigation/SidebarNavigationActions.svelte';
import { SETTINGS_KEYS, SIDEBAR_ACTIONS_ITEMS } from '@ggml-org/llama-ui/chat/constants/index.ts';
import { settingsStore } from '@ggml-org/llama-ui/chat/stores/index.ts';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

function px(value: string): number {
	return parseFloat(value);
}

/** The pixels the browser makes of a CSS length: a token, a rem, a calc() of either. */
function resolvePx(value: string): number {
	const probe = document.createElement('div');

	probe.style.position = 'absolute';
	probe.style.width = value;
	document.body.append(probe);
	const width = probe.getBoundingClientRect().width;

	probe.remove();

	return width;
}

async function renderActions() {
	const screen = render(SidebarNavigationActions, { class: 'px-2' });
	const rows = () => [...screen.container.querySelectorAll<HTMLElement>('[data-slot="button"]')];

	await vi.waitFor(() => expect(rows()).toHaveLength(SIDEBAR_ACTIONS_ITEMS.length));

	return { rows: rows(), strip: screen.container.firstElementChild as HTMLElement };
}

describe('nested surfaces', () => {
	// the MCP row shows while MCP's tools are offered, so every action row is measured
	beforeAll(activateMcp);

	beforeEach(async () => {
		await page.viewport(1280, 900);

		// Models wait behind their setting: show them, so every action row is measured
		settingsStore.updateConfig(SETTINGS_KEYS.SHOW_MODELS_MANAGER, true);
		// MCP is off by default: turn it on, so its row is measured too
		settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_MCP, true);
	});

	it('round the action rows by the row radius their token states', async () => {
		const { rows } = await renderActions();
		const root = getComputedStyle(document.documentElement);
		const rowRadius = resolvePx(root.getPropertyValue('--surface-row-radius'));

		// the token resolves, so a row is not left square
		expect(rowRadius).toBeGreaterThan(0);

		for (const row of rows) {
			const radius = px(getComputedStyle(row).borderTopLeftRadius);

			expect(radius, row.textContent ?? '').toBeCloseTo(rowRadius, 1);
		}
	});

	it('inset each action row by the padding of its strip', async () => {
		const { rows, strip } = await renderActions();
		const style = getComputedStyle(strip);
		const box = strip.getBoundingClientRect();
		const inner = box.left + px(style.borderLeftWidth) + px(style.paddingLeft);

		for (const row of rows) {
			expect(row.getBoundingClientRect().left, row.textContent ?? '').toBeCloseTo(inner, 0);
		}
	});
});
