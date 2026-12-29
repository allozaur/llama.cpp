import Harness from './components/ConversationRowHarness.svelte';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';

afterEach(() => vi.restoreAllMocks());

it('shows the session machine beside the folder and keeps the host name accessible', async () => {
	const conversation = { currNode: null, id: 'row', lastModified: 1, name: 'Check', server: true };
	const screen = render(Harness, { conversation, folder: 'llama.cpp' });
	const icon = (name: string) => screen.container.querySelector('svg.lucide-' + name);

	expect(icon('laptop')).toBeTruthy();
	expect(icon('folder')).toBeNull();
	vi.spyOn(agentServers, 'nameOf').mockReturnValue('Studio');
	const external = { ...conversation, environment: 'https://studio.example' };

	await screen.rerender({ conversation: external });
	expect(icon('globe')?.parentElement?.nextElementSibling?.textContent).toBe('llama.cpp');
	expect(icon('laptop')).toBeNull();
	expect(screen.getByText('Runs on Studio').element().classList.contains('sr-only')).toBe(true);
	await screen.rerender({ folder: '' });
	expect(icon('globe')).toBeTruthy();
	await screen.rerender({ conversation: { ...conversation, server: false }, folder: 'docs' });
	expect(icon('globe')).toBeNull();
	expect(icon('folder')).toBeTruthy();
});
