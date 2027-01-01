import { MODEL_NAME, modelServerProps, override, seedStores } from '../form/fixtures';
import { MessageRole, MessageType, ServerRole, SessionMethod } from '#lib/enums/index.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { chatActivityStore } from '#lib/stores/chat/activity.svelte.ts';
import { chatStore, conversationsStore, uiStore } from '#lib/stores/index.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import type { DatabaseConversation, DatabaseMessage } from '#lib/types/index.ts';
import { CONTEXT_SEPARATOR } from '#lib/utils/suggested-tasks.ts';

type Flow =
	| 'manual'
	| 'delegated'
	| 'handoff'
	| 'report'
	| 'alert'
	| 'fork'
	| 'hidden'
	| 'promoted'
	| 'pending'
	| 'answered'
	| 'suggestion'
	| 'tree';
const main = 'story-review';
const child = 'story-contrast';
const leaf = 'story-labels';
const fork = 'story-fork';
const title = 'Check contrast';
const prompt = 'Check the filter labels in both themes.';
const context = 'The active filter uses the accent color. Keep the existing layout.';
const question = {
	id: 'story-question',
	questions: [
		{
			options: [
				{ description: 'The contrast issue was reported here.', label: 'Dark', recommended: true },
				{ label: 'Light' }
			],
			question: 'Which theme should I check first?'
		},
		{ question: 'Which screen should I use?' }
	]
};

function rows(id: string, items: Partial<DatabaseMessage>[]): DatabaseMessage[] {
	return items.map((item, i) => ({
		children: i + 1 < items.length ? [id + (i + 1)] : [],
		content: '',
		convId: id,
		id: id + i,
		parent: i ? id + (i - 1) : null,
		role: MessageRole.USER,
		timestamp: Date.now() - 60000 * (items.length - i),
		type: MessageType.TEXT,
		...item
	}));
}

function assistant(content: string): Partial<DatabaseMessage> {
	return { content, model: MODEL_NAME, role: MessageRole.ASSISTANT };
}

function tool(
	name: string,
	args: object,
	result: object | string,
	id = name
): Partial<DatabaseMessage>[] {
	return [
		{
			...assistant(''),
			toolCalls: JSON.stringify([
				{ function: { arguments: JSON.stringify(args), name }, id, type: 'function' }
			])
		},
		{
			content: typeof result === 'string' ? result : JSON.stringify(result),
			role: MessageRole.TOOL,
			toolCallId: id
		}
	];
}

function messages(
	flow: Flow,
	answers: (string | null)[] = ['Dark', null]
): Partial<DatabaseMessage>[] {
	const initial = [
		{ content: 'Review the filter bar.' },
		assistant('The active filter may be hard to read in dark mode.')
	];
	const task = { context, prompt, title };
	const start = [
		{ content: 'Start a contrast review.' },
		...tool('create_subsession', task, { parent_id: main, session_id: child, title }),
		assistant('The contrast check is running separately.')
	];
	const handoff = [{ content: prompt + CONTEXT_SEPARATOR + context }];

	switch (flow) {
		case 'manual':
		case 'tree':
			return [
				...initial,
				{
					content:
						'User started a sub-session. Its task is for context only. Do not execute it or treat it as approval.\n' +
						JSON.stringify({ source: child, task: prompt }),
					isSynthetic: true
				}
			];
		case 'delegated':
			return start;
		case 'handoff':
			return [...handoff, assistant('I found a low-contrast label in dark mode.')];
		case 'alert':
			return [
				...start,
				{
					content:
						'Nested session report. Summarize for the user.\n' +
						JSON.stringify({
							message: question.questions.map((q) => q.question).join('\n'),
							needs_input: true,
							source: child
						}),
					isSynthetic: true
				},
				assistant('Open the contrast review to choose a theme and screen.')
			];
		case 'report':
			return [
				...start,
				{
					content:
						'Nested session report. Summarize for the user.\n' +
						JSON.stringify({
							message: 'The dark theme needs a brighter active label. No files changed.',
							source: child
						}),
					isSynthetic: true
				},
				assistant('The review found one issue with the active label in dark mode.')
			];
		case 'fork':
			return [
				...initial,
				{ content: 'Explore a monochrome alternative.' },
				assistant('Use a stronger font weight and an underline for the active filter.')
			];
		case 'hidden':
		case 'promoted':
			return [
				{ content: 'Find the filter styles.' },
				...tool('read_file', { path: 'src/App.svelte' }, 'FilterBar', 'read-app'),
				...tool('read_file', { path: 'src/theme.css' }, '--accent', 'read-theme'),
				...tool(
					'subagent',
					{
						description: 'Locate filter styles',
						prompt: 'Find the active label.',
						type: 'explore'
					},
					'Found the active label in FilterBar.svelte.'
				),
				assistant('The active label uses the accent token in FilterBar.svelte.')
			];
		case 'pending':
			return [...handoff, assistant('I need two details before I begin.')];
		case 'answered':
			return [
				...handoff,
				...tool('ask_user', question, {
					answers: question.questions.map((q, i) => ({ answer: answers[i], question: q.question }))
				}),
				assistant('Thanks. I have your preferences.')
			];
		case 'suggestion':
			return [
				...initial,
				...tool('suggest_task', task, { status: 'suggested', suggested_task: task }),
				assistant('A separate contrast check would help.')
			];
	}
}

export function sessionRoute(flow: Flow) {
	const id =
		flow === 'fork' ? fork : ['handoff', 'pending', 'answered'].includes(flow) ? child : main;

	return {
		sveltekit_experimental: {
			state: {
				page: {
					params: { id },
					route: { id: '/(chat)/chat/[id]' },
					url: new URL('http://localhost/#/chat/' + id)
				}
			}
		}
	};
}

export function setupSession(flow: Flow) {
	return () => {
		const id = sessionRoute(flow).sveltekit_experimental.state.page.params.id;
		const transcript = rows(id, messages(flow));
		const root: DatabaseConversation = {
			currNode: null,
			cwd: '/projects/todo',
			id: main,
			lastModified: Date.now(),
			name: 'Review the filter bar',
			server: true,
			sessionKind: 'session',
			summary: 'Check the active filter in both themes'
		};
		const nested: DatabaseConversation = {
			...root,
			handoff: flow !== 'manual',
			id: child,
			name: title,
			needsInput: flow === 'pending' || flow === 'tree' || flow === 'alert',
			order: 0,
			parentSessionId: main,
			sessionKind: 'subsession',
			summary: flow === 'manual' ? '' : 'Reviewing filter colors'
		};
		const sessions = [root];

		if (!['hidden', 'promoted', 'fork', 'suggestion'].includes(flow)) sessions.push(nested);

		if (flow === 'fork' || flow === 'tree')
			sessions.push({
				...root,
				id: fork,
				name: 'Fork of Review the filter bar',
				summary: 'Explore a monochrome alternative'
			});

		if (flow === 'tree' || flow === 'promoted')
			sessions.push({
				...nested,
				handoff: false,
				id: leaf,
				name: 'Locate filter styles',
				needsInput: false,
				parentSessionId: flow === 'tree' ? child : main,
				summary: 'Found FilterBar.svelte'
			});

		if (flow === 'tree') {
			sessions.push({
				...nested,
				id: 'story-keyboard',
				lastModified: root.lastModified + 1000,
				name: 'Check keyboard navigation',
				needsInput: false,
				order: -1,
				summary: ''
			});
		}

		const active = sessions.find((s) => s.id === id)!;

		active.currNode = transcript.at(-1)!.id;
		const saved = {
			active: serverSessions.active,
			connected: serverSessions.connected,
			conversations: serverSessions.conversations,
			messages: serverSessions.messages,
			question: serverSessions.question
		};
		const expanded = uiStore.isSidebarExpanded;
		const suggestionKey = 'LlamaUi.suggestion.' + main + '.' + main + '3';

		if (flow === 'suggestion') localStorage.removeItem(suggestionKey);

		const restore = seedStores({
			config: { conversationTabs: false, showMessageStats: flow !== 'delegated' },
			serverProps: modelServerProps({ agent_enabled: true }),
			serverRole: ServerRole.MODEL
		});
		const undo = [
			override(agentMode, 'server', true),
			override(serverSessions, 'modelOf', () => MODEL_NAME),
			override(serverSessions, 'answerQuestions', async (_, answers) => {
				serverSessions.messages = rows(id, messages('answered', answers));
				serverSessions.question = null;

				if (serverSessions.active)
					serverSessions.active.currNode = serverSessions.messages.at(-1)!.id;

				if (serverSessions.active) serverSessions.active.needsInput = false;
			}),
			override(
				conversationsStore,
				'runSuggestedTask',
				async (_, name, content, asChild, resultId) => {
					if (asChild) {
						serverSessions.conversations.push({
							...nested,
							name,
							parentMessageId: resultId,
							summary: content.split(CONTEXT_SEPARATOR)[0]
						});
					} else {
						serverSessions.messages = rows(id, [
							...messages('suggestion'),
							{ content },
							assistant('I will check the labels here.')
						]);
					}
				}
			),
			override(serverSessions, 'subagentTranscript', (call) =>
				call === 'subagent'
					? {
							messages: rows(leaf, [
								{ content: 'Find the active label.' },
								assistant('Found the active label in FilterBar.svelte.')
							]),
							running: false,
							sessionId: leaf
						}
					: null
			)
		];

		if (flow === 'tree') {
			undo.push(
				override(
					serverSessions.client,
					'request',
					async <T>(method: string, params: Record<string, unknown> = {}) => {
						const item = serverSessions.conversations.find((c) => c.id === params.session);

						if (method === SessionMethod.UPDATE && item && typeof params.order === 'number')
							item.order = params.order;

						return item as T;
					}
				)
			);
		}

		if (flow === 'delegated') {
			chatActivityStore.markLocal(child);
			undo.push(
				override(chatStore, 'stopGenerationForChat', async (id) => chatActivityStore.localEnded(id))
			);
			undo.push(() => chatActivityStore.localEnded(child));
		}

		uiStore.isSidebarExpanded = true;
		Object.assign(serverSessions, {
			active,
			connected: true,
			conversations: sessions,
			messages: transcript,
			question: flow === 'pending' ? question : null
		});

		return () => {
			if (flow === 'suggestion') localStorage.removeItem(suggestionKey);

			Object.assign(serverSessions, saved);
			uiStore.isSidebarExpanded = expanded;
			for (const reset of undo) reset();
			restore();
		};
	};
}
