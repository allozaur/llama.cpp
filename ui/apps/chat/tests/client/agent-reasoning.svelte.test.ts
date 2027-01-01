import { ReasoningEffort, SessionMethod } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { conversationsStore } from '#lib/stores/conversations/index.svelte.ts';
import { modelsStore } from '#lib/stores/models/index.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('#lib/utils/navigation.ts', () => ({ goto: vi.fn() }));

afterEach(() => {
	serverSessions.active = null;
	serverSessions.conversations = [];
	vi.restoreAllMocks();
});

it('carries the choice into an Agent session and applies returned effort changes', async () => {
	vi.spyOn(agentMode, 'server', 'get').mockReturnValue(true);
	vi.spyOn(modelsStore.props, 'checkModelSupportsThinking').mockReturnValue(true);
	const levels = vi.spyOn(modelsStore.props, 'getReasoningEfforts').mockReturnValue([]);
	const prefs = conversationsStore.preferences;
	const meta = { head: '', id: 'a', model: 'model', status: 'idle', title: 'Test', updated: 1 };
	const request = vi
		.spyOn(serverSessions.client, 'request')
		.mockResolvedValue({ ...meta, reasoning: { budget: 512, effort: 'low' } });

	vi.spyOn(serverSessions, 'select').mockResolvedValue(true);
	await prefs.setReasoningEffort(ReasoningEffort.LOW);
	await conversationsStore.createConversation('Test', undefined, { model: 'model', system: '' });
	expect(request).toHaveBeenCalledWith(
		SessionMethod.CREATE,
		expect.objectContaining({ reasoning: { budget: 512, effort: 'low' } })
	);
	serverSessions.active = serverSessions.conversations[0];
	levels.mockReturnValue([ReasoningEffort.HIGH]);
	for (const effort of [ReasoningEffort.HIGH, ReasoningEffort.OFF]) {
		request.mockResolvedValue({ ...meta, reasoning: { effort } });
		await prefs.setReasoningEffort(effort);
		expect(request).toHaveBeenLastCalledWith(SessionMethod.UPDATE, {
			reasoning: { effort },
			session: 'a'
		});
		expect(prefs.getReasoningEffort()).toBe(effort);
	}
});
