import { AgentImportSource } from '@ggml-org/llama-ui/chat/enums/agent-import.enums.ts';
import { MessageRole } from '@ggml-org/llama-ui/chat/enums/index.ts';
import {
	agentImportConversationId,
	buildAgentImportConversation
} from '@ggml-org/llama-ui/chat/utils/agent-import.ts';
import {
	detectAgentImportSource,
	parseAgentImportFile
} from '@ggml-org/llama-ui/chat/utils/agent-import-files.ts';
import { isPiSession, parsePiSession } from '@ggml-org/llama-ui/chat/utils/agent-import-pi.ts';
import { describe, expect, it } from 'vitest';

const SESSION_ID = '019dafa5-21df-7192-9e53-7e86423cd73e';
const CWD = '/Users/me/project';

function message(id: string, parentId: string | null, body: object): object {
	return { id, message: { timestamp: 1_700_000_000_000, ...body }, parentId, type: 'message' };
}

const header = {
	cwd: CWD,
	id: SESSION_ID,
	timestamp: '2026-12-12T10:00:00.000Z',
	type: 'session',
	version: 3
};
const entries = [
	header,
	{ id: 'm0', modelId: 'qwen', parentId: null, provider: 'llama.cpp', type: 'model_change' },
	message('s', 'm0', { content: 'Pi system prompt', role: 'system' }),
	message('u1', 's', {
		content: [
			{
				text: '<conversation_so_far>\nUser: hi\n</conversation_so_far>\n\nList the files',
				type: 'text'
			}
		],
		role: 'user'
	}),
	message('a1', 'u1', {
		content: [
			{ thinking: 'I should run ls', type: 'thinking' },
			{ arguments: { command: 'ls' }, id: 'call_1', name: 'bash', type: 'toolCall' },
			{ arguments: {}, id: '', name: '', type: 'toolCall' }
		],
		model: 'qwen',
		role: 'assistant'
	}),
	message('r1', 'a1', {
		content: [{ text: 'README.md', type: 'text' }],
		role: 'toolResult',
		toolCallId: 'call_1',
		toolName: 'bash'
	}),
	// a branch left behind by /tree: not imported
	message('a-old', 'u1', { content: [{ text: 'old answer', type: 'text' }], role: 'assistant' }),
	message('a2', 'r1', {
		content: [{ text: 'There is a README.', type: 'text' }],
		role: 'assistant'
	}),
	{ id: 'i1', name: 'Files', parentId: 'a2', type: 'session_info' }
];
const text = entries.map((entry) => JSON.stringify(entry)).join('\n');

describe('parsePiSession', () => {
	it('recognises a Pi session by its header', () => {
		expect(isPiSession(text)).toBe(true);
		expect(isPiSession('{"type":"user","sessionId":"x"}')).toBe(false);
		expect(detectAgentImportSource(`2026-12-12T10-00-00-000Z_${SESSION_ID}.jsonl`, text)).toBe(
			AgentImportSource.PI
		);
	});

	it('keeps the branch the session ended on, without the system prompt or a transcript prefix', () => {
		const session = parsePiSession(text)!;

		expect(session).toMatchObject({ cwd: CWD, id: SESSION_ID, name: 'Files' });
		expect(session.turns.map(({ role }) => role)).toEqual([
			MessageRole.USER,
			MessageRole.ASSISTANT,
			MessageRole.TOOL,
			MessageRole.ASSISTANT
		]);
		expect(session.turns[0].content).toBe('List the files');
		expect(session.turns[1]).toMatchObject({
			model: 'qwen',
			reasoningContent: 'I should run ls',
			toolCalls: [
				{
					function: { arguments: '{"command":"ls"}', name: 'bash' },
					id: 'call_1',
					type: 'function'
				}
			]
		});
		expect(session.turns[2]).toMatchObject({ content: 'README.md', toolCallId: 'call_1' });
		expect(session.turns.some(({ content }) => content === 'old answer')).toBe(false);
	});

	it('imports as an agent session in its folder, which Pi goes on with under its own id', () => {
		const [conversation] = parseAgentImportFile(text);
		const convId = agentImportConversationId(AgentImportSource.PI, SESSION_ID);

		expect(conversation.conv).toMatchObject({
			agent: true,
			cwd: CWD,
			harness: 'pi',
			harnessSessionId: SESSION_ID,
			id: convId,
			title: 'Files'
		});
		expect(buildAgentImportConversation(parsePiSession(text)!)?.messages).toHaveLength(5);
		// made again under a chat's own id, as when Pi's file changed
		expect(
			buildAgentImportConversation(parsePiSession(text)!, 'chat-1')?.messages[1]
		).toMatchObject({ convId: 'chat-1', id: 'chat-1-0' });
	});
});
