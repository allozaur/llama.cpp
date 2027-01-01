// Guards the exec_shell_command block while the call is still being
// generated: the command must stream into the title and the terminal's
// prompt line from the first character (args arrive as partial JSON), with
// a blinking cursor while the args are incomplete, and the conversation cwd
// standing in for the x-tool-cwd value that only arrives with the result
// message.

import ChatMessageToolCallBlockExecShellCommand from '#lib/components/app/chat/ChatMessages/ChatMessage/ChatMessageToolCall/ChatMessageToolCallBlockExecShellCommand.svelte';
import ChatMessageAgentTrace from '#lib/components/app/chat/ChatMessages/ChatMessageAgentTrace.svelte';
import { SETTINGS_KEYS } from '#lib/constants/index.ts';
import { AgenticSectionType, BuiltInTool, MessageRole, MessageType } from '#lib/enums/index.ts';
import { ToolsService } from '#lib/services/tools.service.ts';
import { agentServers } from '#lib/stores/agent-servers.svelte.ts';
import { conversationsStore, settingsStore, toolsStore } from '#lib/stores/index.ts';
import type { AgenticSection, DatabaseMessage } from '#lib/types/index.ts';
import { tick } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';
import { render } from 'vitest-browser-svelte';

const CONV_ID = 'conv-1';
const TOOL_CALL_ID = 'call-1';
const TOOL_NAME = BuiltInTool.SERVER_EXEC_SHELL_COMMAND;
const CWD = '/home/user/project';

function messageWithArgs(args: string): DatabaseMessage {
	return {
		children: [],
		content: '',
		convId: CONV_ID,
		id: 'assistant-1',
		parent: null,
		role: MessageRole.ASSISTANT,
		timestamp: 0,
		toolCalls: JSON.stringify([
			{ function: { arguments: args, name: TOOL_NAME }, id: TOOL_CALL_ID }
		]),
		type: MessageType.TEXT
	};
}

function toolResultMessage(content: string, toolCwd?: string): DatabaseMessage {
	return {
		children: [],
		content,
		convId: CONV_ID,
		id: 'tool-1',
		parent: null,
		role: MessageRole.TOOL,
		timestamp: 0,
		toolCallId: TOOL_CALL_ID,
		toolCalls: '',
		toolCwd,
		type: MessageType.TEXT
	};
}

function triggerText(container: Element): string {
	return container.querySelector('[data-slot="collapsible-trigger"]')?.textContent ?? '';
}

// A finished call is closed on its own now, so reading its body starts with pointing
// at the trigger.
async function expandCall(container: Element): Promise<void> {
	const trigger = container.querySelector('[data-slot="collapsible-trigger"]');

	if (!(trigger instanceof HTMLButtonElement)) throw new Error('trigger not found');

	await userEvent.click(trigger);
	await tick();
}

function promptText(container: Element): string {
	return container.querySelector('.exec-prompt-line')?.textContent ?? '';
}

function hasCursor(container: Element): boolean {
	return container.querySelector('.shell-cursor') !== null;
}

describe('exec_shell_command streaming title', () => {
	beforeEach(() => {
		settingsStore.updateMultipleConfig({
			[SETTINGS_KEYS.SHOW_WORK_IN_PROGRESS]: true
		});
		conversationsStore.activeConversation = {
			currNode: null,
			cwd: CWD,
			id: CONV_ID,
			lastModified: 0,
			name: 'test'
		};
	});

	afterEach(() => {
		vi.restoreAllMocks();
		conversationsStore.activeConversation = null;
		conversationsStore.activeMessages = [];
	});

	it('shows the session host and home folder while keeping the command itself unchanged', async () => {
		const previousName = agentServers.homeName;

		agentServers.homeName = 'MacBook';
		vi.spyOn(toolsStore, 'serverHome', 'get').mockReturnValue('/Users/alex');
		conversationsStore.activeConversation!.environment = '';

		try {
			const { container } = render(ChatMessageAgentTrace, {
				isLastAssistantMessage: true,
				isStreaming: false,
				message: messageWithArgs('{"command":"git status"}'),
				toolMessages: [toolResultMessage('clean', '/Users/alex/git/project')]
			});

			await expandCall(container);
			expect(promptText(container)).toContain('alex@MacBook ~/git/project $ git status');
			expect(container.querySelector('.shell-command')?.textContent).toBe('git status');
			expect(triggerText(container)).not.toContain('MacBook');
		} finally {
			agentServers.homeName = previousName;
		}
	});

	it('keeps the home folder tied to the machine when two environments share a socket URL', async () => {
		const previous = agentServers.shared;
		const active = agentServers.activeBase;
		const studio = { base: 'https://studio.example', name: 'Studio.local' };
		const linux = { base: 'https://linux.example', name: 'Linux' };

		agentServers.shared = [studio, linux];
		agentServers.activeBase = studio.base;
		conversationsStore.activeConversation!.environment = studio.base;
		vi.spyOn(toolsStore, 'hasServerTool').mockReturnValue(true);
		vi.spyOn(ToolsService, 'executeToolRaw')
			.mockResolvedValueOnce({ base: '/Users/alex' })
			.mockResolvedValueOnce({ base: '/home/sam' });

		try {
			await toolsStore.resolveServerHome();
			const { container } = render(ChatMessageAgentTrace, {
				isLastAssistantMessage: true,
				isStreaming: true,
				message: messageWithArgs('{"command":"pwd'),
				toolMessages: []
			});

			await tick();
			expect(promptText(container)).toContain('alex@Studio.local');

			agentServers.activeBase = linux.base;
			conversationsStore.activeConversation!.environment = linux.base;
			await tick();
			expect(promptText(container)).toContain('Linux');
			expect(promptText(container)).not.toContain('alex');

			await toolsStore.resolveServerHome();
			await tick();
			expect(promptText(container)).toContain('sam@Linux');
		} finally {
			agentServers.shared = previous;
			agentServers.activeBase = active;
		}
	});

	it('streams the partial command into the title with a cursor', async () => {
		const { container } = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: true,
			isStreaming: true,
			message: messageWithArgs('{"command":"git sta'),
			toolMessages: []
		});

		await tick();

		expect(triggerText(container)).toContain('git sta');
		expect(promptText(container)).toContain('git sta');
		expect(promptText(container)).toContain('$');
		expect(promptText(container)).toContain(CWD);
		expect(hasCursor(container)).toBe(true);
	});

	it('drops the cursor once the args JSON is complete', async () => {
		const screen = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: true,
			isStreaming: true,
			message: messageWithArgs('{"command":"git sta'),
			toolMessages: []
		});

		await tick();

		expect(hasCursor(screen.container)).toBe(true);

		screen.rerender({
			isLastAssistantMessage: true,
			isStreaming: true,
			message: messageWithArgs('{"command":"git status"}'),
			toolMessages: []
		});
		await tick();

		expect(triggerText(screen.container)).toContain('git status');
		expect(hasCursor(screen.container)).toBe(false);
	});

	it('switches the prompt from the conversation cwd to the persisted one', async () => {
		const screen = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: true,
			isStreaming: true,
			message: messageWithArgs('{"command":"git status"}'),
			toolMessages: []
		});

		await tick();

		expect(promptText(screen.container)).toContain(CWD);

		// Result message lands: its x-tool-cwd takes over the prompt.
		screen.rerender({
			isLastAssistantMessage: true,
			isStreaming: true,
			message: messageWithArgs('{"command":"git status"}'),
			toolMessages: [toolResultMessage('', '/other/dir')]
		});
		await tick();

		expect(promptText(screen.container)).toContain('/other/dir');
		expect(promptText(screen.container)).not.toContain(CWD);
	});

	it('shows the executing label only after the command finishes streaming', async () => {
		const screen = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: true,
			isStreaming: true,
			message: messageWithArgs('{"command":"git sta'),
			toolMessages: []
		});

		await tick();

		// While the args stream, the title cursor alone signals activity.
		expect(screen.container.textContent).not.toContain('Executing command...');

		screen.rerender({
			isLastAssistantMessage: true,
			isStreaming: true,
			message: messageWithArgs('{"command":"git status"}'),
			toolMessages: []
		});
		await tick();

		expect(screen.container.textContent).toContain('Executing command...');
	});

	it('shows Executing command... while executing before the first output chunk', async () => {
		// The result message is created empty right before execution, so
		// the block must not go blank while the process produces nothing.
		const section: AgenticSection = {
			content: '',
			toolArgs: '{"command":"sleep 1"}',
			toolCallId: TOOL_CALL_ID,
			toolName: TOOL_NAME,
			toolResult: '',
			type: AgenticSectionType.TOOL_CALL
		};
		const { container } = render(ChatMessageToolCallBlockExecShellCommand, {
			isExecuting: true,
			isStreaming: true,
			open: true,
			section
		});

		await tick();

		expect(container.textContent).toContain('Executing command...');
	});

	it('updates the title when the store mutates toolCalls in place, as the stream does', async () => {
		// The live flow never swaps the message object: onToolCallsStreaming
		// writes growing toolCalls strings into the same store row per delta.
		conversationsStore.activeMessages = [messageWithArgs('')];

		const screen = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: true,
			isStreaming: true,
			message: conversationsStore.activeMessages[0]!,
			toolMessages: []
		});

		await tick();

		const idx = conversationsStore.findMessageIndex('assistant-1');

		for (const args of ['{"command', '{"command":"git', '{"command":"git sta']) {
			conversationsStore.updateMessageAtIndex(idx, {
				toolCalls: JSON.stringify([
					{ function: { arguments: args, name: TOOL_NAME }, id: TOOL_CALL_ID }
				])
			});
			await tick();

			expect(triggerText(screen.container)).toContain(args.slice('{"command":"'.length));
			expect(hasCursor(screen.container)).toBe(true);
		}
	});
});

describe('exec_shell_command interrupted call', () => {
	beforeEach(() => {
		settingsStore.updateMultipleConfig({
			[SETTINGS_KEYS.SHOW_WORK_IN_PROGRESS]: true
		});
	});

	it('marks a call without a result as interrupted once streaming stops', async () => {
		const { container } = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: true,
			isStreaming: false,
			message: messageWithArgs('{"command":"git status"}'),
			toolMessages: []
		});

		await tick();

		expect(triggerText(container)).toContain('interrupted');

		await expandCall(container);

		expect(container.textContent).toContain('Command interrupted');
		expect(container.textContent).not.toContain('Executing command...');
	});

	it('marks a command stopped before any output as interrupted', async () => {
		// exec_shell_command creates its result message before running, so a
		// stop mid-run leaves an empty result rather than none.
		const { container } = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: true,
			isStreaming: false,
			message: messageWithArgs('{"command":"sleep 40"}'),
			toolMessages: [toolResultMessage('', CWD)]
		});

		await tick();

		expect(triggerText(container)).toContain('interrupted');

		await expandCall(container);

		expect(container.textContent).toContain('Command interrupted');
	});

	it('does not keep spinning in an earlier message while a newer reply streams', async () => {
		const { container } = render(ChatMessageAgentTrace, {
			isLastAssistantMessage: false,
			isStreaming: true,
			message: messageWithArgs('{"command":"git status"}'),
			toolMessages: []
		});

		await tick();

		expect(triggerText(container)).toContain('interrupted');
		expect(container.textContent).not.toContain('Executing command...');
	});
});
