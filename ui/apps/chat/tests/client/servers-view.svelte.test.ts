// Guards the Servers dialog's list, the one place a server is added, paired or edited, and the
// way a chat with no server reaches it.

import ServersManagerWrapper from './components/ServersManagerWrapper.svelte';
import { ChatScreenServerError } from '#lib/components/app/index.ts';
import { CODE_CHARS, CODE_LENGTHS, SETTINGS_KEYS } from '#lib/constants/index.ts';
import { serversStore, serverStore, settingsStore, uiStore } from '#lib/stores/index.ts';
import { getAuthHeadersForServer } from '#lib/utils/api-headers.ts';
import { createRemoteServer, createUrlServer } from '#lib/utils/servers.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const PHONE = { height: 844, width: 390 };
const DESKTOP = { height: 900, width: 1280 };
/** A code of the right length, drawn from the alphabet llama-server generates from. */
const CODE = Array.from(
	{ length: CODE_LENGTHS.SHARE },
	(_, index) => CODE_CHARS[index % CODE_CHARS.length]
).join('');

describe('the servers view on a phone', () => {
	beforeEach(async () => {
		settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_REMOTE_PAIRING, true);
		await page.viewport(PHONE.width, PHONE.height);
	});

	afterEach(async () => {
		settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_REMOTE_PAIRING, false);
		await page.viewport(DESKTOP.width, DESKTOP.height);
	});

	it('reaches the pairing form through the add control', async () => {
		const screen = render(ServersManagerWrapper);

		await screen.getByRole('button', { name: 'Add new server' }).click();

		await expect.element(screen.getByRole('heading', { name: 'Add New Server' })).toBeVisible();

		await screen.getByRole('tab', { name: 'Remote server' }).click();

		await expect.element(screen.getByText('Not paired yet')).toBeVisible();
	});

	it('offers only a URL while pairing is switched off', async () => {
		settingsStore.updateConfig(SETTINGS_KEYS.ENABLE_REMOTE_PAIRING, false);

		const screen = render(ServersManagerWrapper);

		await screen.getByRole('button', { name: 'Add new server' }).click();

		await expect.element(screen.getByRole('heading', { name: 'Add New Server' })).toBeVisible();
		expect(screen.getByRole('tab', { name: 'Remote server' }).query()).toBeNull();
	});

	it('opens the form in place of the list, and goes back to it', async () => {
		const screen = render(ServersManagerWrapper);

		await screen.getByRole('button', { name: 'Add new server' }).click();
		await expect.element(screen.getByRole('heading', { name: 'Add New Server' })).toBeVisible();

		// a level below the list, as an MCP server's details are, not a dialog or a drawer of its own
		expect(document.querySelector('[data-slot="drawer-content"]')).toBeNull();

		await screen.getByRole('button', { name: 'Servers' }).click();

		await expect.element(screen.getByRole('button', { name: 'Add new server' })).toBeVisible();
	});

	it('offers the API key of a paired server too', async () => {
		const screen = render(ServersManagerWrapper);

		await screen.getByRole('button', { name: 'Add new server' }).click();
		await screen.getByRole('tab', { name: 'Remote server' }).click();

		// a llama-server started with --connect can still guard its API with a key,
		// and the tunnel carries the header through
		await expect.element(screen.getByLabelText(/API key/)).toBeVisible();
	});
});

describe('server credentials', () => {
	afterEach(() => {
		settingsStore.updateConfig(SETTINGS_KEYS.SERVERS, '[]');
	});

	it('keeps the API key of every server it stores', () => {
		serversStore.addServer(createUrlServer('https://example.com', 'u1', 'Office', 'sk-url'));
		serversStore.addRemoteServer(CODE, 'Home', 'r1', 'sk-tunnel');

		// the list a request is built from is the parsed one: a key that does not
		// survive the round trip is a key that never reaches the server
		const stored = serversStore.external;
		const url = stored.find((server) => server.id === 'u1');
		const remote = stored.find((server) => server.id === 'r1');

		expect(url?.apiKey).toBe('sk-url');
		expect(remote?.apiKey).toBe('sk-tunnel');
		expect(getAuthHeadersForServer(remote!).Authorization).toBe('Bearer sk-tunnel');
	});

	it('keeps the code of a remote server', () => {
		serversStore.addRemoteServer(CODE, 'Home', 'r1');

		expect(serversStore.external.find((server) => server.id === 'r1')?.code).toBe(CODE);
		expect(createRemoteServer(CODE, 'r2', 'Office').code).toBe(CODE);
	});
});

describe('a chat with no server at all', () => {
	beforeEach(() => {
		settingsStore.updateConfig(SETTINGS_KEYS.SERVERS, '[]');
		serverStore.error = 'Connection refused';
	});

	afterEach(() => {
		serverStore.error = null;
		uiStore.serversOpen = false;
	});

	it('offers pairing as the way out', async () => {
		const screen = render(ChatScreenServerError);

		await expect.element(screen.getByText('Server unavailable')).toBeVisible();

		await screen.getByRole('button', { name: 'Pair a remote server' }).click();

		expect(uiStore.serversOpen).toBe(true);
	});
});
