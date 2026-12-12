/**
 * Pi, the coding agent, as the loop (`llama serve --agent pi`): a run prompts the conversation's
 * Pi session with the last user message and reports what Pi does as harness events. Pi owns its
 * tools, its history and its compaction, so the run ignores `maxTurns` and `prepareTurn`, and
 * reads of `tools` only the names: they become the tools Pi offers the model.
 */

import type {
	ContentPart,
	DoneReason,
	Harness,
	HarnessEvent,
	LlmTimings,
	LlmTotals,
	Message,
	PartialToolCall,
	RunOptions,
	RunTimings,
	Timings,
	Tool,
	ToolCall,
	ToolCallTiming,
	ToolResult,
	TurnStats
} from '@ggml-org/llama-harness';
import { shownToolArgs, shownToolName } from '#lib/chat/agents/pi/equivalents.ts';
import {
	PI_CLIENT_TOOL_DIALOG_TITLE,
	PI_COMMAND_PREFIX,
	PI_PERMISSION_DIALOG_TITLE,
	PI_PROVIDER,
	PI_STREAMING_BEHAVIOR,
	type PiContentPart,
	type PiDialogRequest,
	type PiFolder,
	type PiImageContent,
	type PiMessage,
	type PiPermissionRequest,
	type PiSession,
	type PiToolResult
} from '#lib/chat/agents/pi/protocol.ts';
import { piToolsPrompt } from '#lib/chat/agents/pi/tools.ts';
import { parseCwdMessage, parseFoldersMessage } from '#lib/chat/utils/path-display.ts';

const DATA_URL_REGEX = /^data:([^;,]+);base64,(.+)$/s;
const DIALOG_METHODS: ReadonlySet<string> = new Set(['select', 'confirm', 'input', 'editor']);
const TRANSCRIPT_OPEN = '<conversation_so_far>';
const TRANSCRIPT_CLOSE = '</conversation_so_far>';
const TRANSCRIPT_SPEAKERS: Partial<Record<Message['role'], string>> = {
	assistant: 'Assistant',
	user: 'User'
};

export const PI_NO_USER_MESSAGE_ERROR = 'Pi needs a user message to run.';
export const PI_STOPPED_ERROR = 'Pi stopped before the run ended.';

export interface PiHarnessOptions {
	/** Asked before each of Pi's tool calls runs. Resolve false to block the call. */
	authorize: (toolCall: ToolCall, signal?: AbortSignal) => Promise<boolean>;
	/** Whether a tool is the app's own, e.g. the browser's: Pi has the app run its calls. */
	isClientTool?: (name: string) => boolean;
	/** The llama-server model Pi runs, set before each prompt. */
	model?: string;
	/** Follows the run Pi is in, from its start, in place of prompting it. */
	replay?: boolean;
	/** Every folder the conversation works in, told to Pi with each prompt. */
	folders?: PiFolder[];
	/** Opens the conversation's Pi session. Aborting the signal closes it. */
	open: (signal: AbortSignal) => Promise<PiSession>;
}

/** Whether a message is the app's note of the conversation's folders changing. */
function isFolderNote(text: string): boolean {
	return parseCwdMessage(text) !== null || parseFoldersMessage(text) !== null;
}

function emptyTotals(): LlmTotals {
	return { predicted_ms: 0, predicted_n: 0, prompt_ms: 0, prompt_n: 0 };
}

function addTimings(totals: LlmTotals, timings: LlmTimings): LlmTotals {
	return {
		predicted_ms: totals.predicted_ms + (timings.predicted_ms ?? 0),
		predicted_n: totals.predicted_n + (timings.predicted_n ?? 0),
		prompt_ms: totals.prompt_ms + (timings.prompt_ms ?? 0),
		prompt_n: totals.prompt_n + (timings.prompt_n ?? 0)
	};
}

function toError(error: unknown): Error {
	return error instanceof Error ? error : new Error(String(error));
}

function textOf(content: Message['content'] | undefined): string {
	if (!content) return '';

	if (typeof content === 'string') return content;

	return content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('\n');
}

function imagesOf(content: Message['content'] | undefined): PiImageContent[] {
	if (!content || typeof content === 'string') return [];

	return content.flatMap((part) => {
		const match = part.type === 'image_url' ? DATA_URL_REGEX.exec(part.image_url.url) : null;

		return match ? [{ data: match[2], mimeType: match[1], type: 'image' as const }] : [];
	});
}

function piText(content: string | PiContentPart[] | undefined, separator = '\n'): string {
	if (typeof content === 'string') return content;

	return (content ?? [])
		.flatMap((part) => (part.type === 'text' ? [part.text] : []))
		.join(separator);
}

function resultParts(result: PiToolResult | undefined): ContentPart[] {
	return (result?.content ?? []).flatMap((part) =>
		part.type === 'image'
			? [
					{
						image_url: { url: `data:${part.mimeType};base64,${part.data}` },
						type: 'image_url' as const
					}
				]
			: []
	);
}

/**
 * What to prompt Pi with for the last user message. Pi keeps its own history, so the earlier
 * messages go along only when its session does not end where they do, e.g. after an edit or a
 * regeneration: then it starts a new session and reads them as a transcript in front of the
 * message.
 */
async function nextPrompt(
	session: PiSession,
	messages: Message[]
): Promise<{ images: PiImageContent[]; message: string }> {
	const last = messages.findLastIndex(({ role }) => role === 'user');

	if (last < 0) throw new Error(PI_NO_USER_MESSAGE_ERROR);

	const message = textOf(messages[last].content);
	const images = imagesOf(messages[last].content);
	// the app's notes of a folder change are for its own loop: Pi has the folders in its prompt
	const earlier = messages
		.slice(0, last)
		.filter(({ content, role }) => TRANSCRIPT_SPEAKERS[role] && !isFolderNote(textOf(content)));
	const earlierUsers = earlier.filter(({ role }) => role === 'user');
	const { messages: piMessages } = await session.command<{ messages: PiMessage[] }>({
		type: 'get_messages'
	});
	const piUsers = piMessages.filter(({ role }) => role === 'user');
	const lastEarlier = textOf(earlierUsers.at(-1)?.content);
	// a prompt that carried a transcript ends with the message itself
	const inSync =
		earlierUsers.length === 0
			? piUsers.length === 0
			: piUsers.length > 0 && piText(piUsers.at(-1)?.content).endsWith(lastEarlier);

	if (inSync) return { images, message };

	if (piMessages.length > 0) await session.command({ type: 'new_session' });

	if (earlier.length === 0) return { images, message };

	const transcript = earlier
		.map(({ content, role }) => `${TRANSCRIPT_SPEAKERS[role]}: ${textOf(content)}`)
		.join('\n\n');

	return {
		images,
		message: `${TRANSCRIPT_OPEN}\n${transcript}\n${TRANSCRIPT_CLOSE}\n\n${message}`
	};
}

export function createPiHarness(options: PiHarnessOptions): Harness {
	return {
		run: (messages, tools, signal, runOptions) => run(options, messages, tools, signal, runOptions)
	};
}

async function* run(
	{ authorize, folders, isClientTool = () => false, model, open, replay = false }: PiHarnessOptions,
	messages: Message[],
	tools: Tool[],
	signal?: AbortSignal,
	{ interrupted = () => false }: RunOptions = {}
): AsyncGenerator<HarnessEvent> {
	const totals: RunTimings = {
		llm: emptyTotals(),
		perTurn: [],
		toolCalls: [],
		toolCallsCount: 0,
		toolsMs: 0,
		turns: 0
	};
	const stream = new AbortController();

	let session: PiSession | undefined;
	let lastTimings: LlmTimings | undefined;

	const stopPi = () => void session?.command({ type: 'abort' }).catch(() => {});
	const onAbort = () => {
		stopPi();
		stream.abort();
	};
	const runTimings = (): Timings | undefined =>
		totals.toolCallsCount === 0 ? lastTimings : { ...lastTimings, agentic: totals };
	const done = (reason: DoneReason): HarnessEvent => ({
		reason,
		timings: runTimings(),
		type: 'done'
	});
	const failed = (error: unknown): HarnessEvent => ({
		error: toError(error),
		timings: runTimings(),
		type: 'error'
	});

	async function prompt(pi: PiSession): Promise<void> {
		if (model) await pi.command({ modelId: model, provider: PI_PROVIDER, type: 'set_model' });

		await pi.command({
			message: piToolsPrompt({
				active: tools.map((tool) => tool.definition.function.name),
				client: tools
					.map((tool) => tool.definition.function)
					.filter(({ name }) => isClientTool(name)),
				folders
			}),
			type: 'prompt'
		});

		const { images, message } = await nextPrompt(pi, messages);

		await pi.command({
			images: images.length > 0 ? images : undefined,
			// Pi reads a leading slash as one of its commands: the user's words are never one
			message: message.startsWith(PI_COMMAND_PREFIX) ? ` ${message}` : message,
			// a message sent while Pi still runs joins that run before its next model call
			streamingBehavior: PI_STREAMING_BEHAVIOR,
			type: 'prompt'
		});
	}

	if (signal?.aborted) {
		yield done('aborted');

		return;
	}

	signal?.addEventListener('abort', onAbort, { once: true });

	try {
		session = await open(stream.signal);

		if (!replay) await prompt(session);
	} catch (error) {
		signal?.removeEventListener('abort', onAbort);
		stream.abort();

		yield signal?.aborted ? done('aborted') : failed(error);

		return;
	}

	const pi = session;

	let turn = 0;
	let turnOpen = false;
	let stats: TurnStats = { llm: emptyTotals(), toolCalls: [], toolsMs: 0, turn: 0 };
	// the assistant message that streams now
	let content = '';
	let reasoning = '';
	let partialCalls = new Map<number, PartialToolCall>();
	let messageStartedAt = 0;
	let firstDeltaAt = 0;
	let reportedModel: string | undefined;
	// set by a response that failed, cleared by the next one that did not: Pi retries on its own
	let lastError: string | undefined;
	let cut = false;
	let interruptedRun = false;
	let outcome: HarnessEvent | undefined;

	const callsById = new Map<string, ToolCall>();
	const callStartedAt = new Map<string, number>();

	function* openTurn(): Generator<HarnessEvent> {
		if (turnOpen) return;

		turn++;
		turnOpen = true;
		totals.turns = turn;
		stats = { llm: emptyTotals(), toolCalls: [], toolsMs: 0, turn };

		yield { turn, type: 'turn_start' };
	}

	function* closeTurn(): Generator<HarnessEvent> {
		if (!turnOpen) return;

		turnOpen = false;
		totals.perTurn.push(stats);

		const timings = runTimings();

		if (timings) yield { timings, type: 'turn_end' };
	}

	const partialMessage = (): HarnessEvent => ({
		content,
		final: true,
		reasoning: reasoning || undefined,
		timings: runTimings(),
		type: 'message'
	});
	/** The call under Pi's own name, for the permission gate and the app's own tools. */
	const piToolCall = (id: string, name: string, args: Record<string, unknown>): ToolCall => ({
		function: { arguments: JSON.stringify(args ?? {}), name },
		id,
		type: 'function'
	});
	/** The call as the chat shows it. */
	const toolCallOf = (id: string, name: string, args: Record<string, unknown>): ToolCall =>
		callsById.get(id) ?? piToolCall(id, shownToolName(name), shownToolArgs(name, args));

	/** Runs one of the app's own tools for Pi: the tool asks for permission itself. */
	async function runClientTool(request: PiDialogRequest): Promise<void> {
		try {
			const { input, toolCallId, toolName } = JSON.parse(
				request.placeholder ?? ''
			) as PiPermissionRequest;
			const tool = tools.find(({ definition }) => definition.function.name === toolName);

			if (!tool) throw new Error(`Unknown tool: ${toolName}`);

			const { content, isError = false } = await tool.execute(
				piToolCall(toolCallId, toolName, input),
				{ signal, update: () => {} }
			);

			await pi.respond({
				id: request.id,
				type: 'extension_ui_response',
				value: JSON.stringify({ content, isError })
			});
		} catch {
			// a call that cannot be read, or that was stopped, did not run
			await pi.respond({ cancelled: true, id: request.id, type: 'extension_ui_response' });
		}
	}

	async function answerDialog(request: PiDialogRequest): Promise<void> {
		if (!DIALOG_METHODS.has(request.method)) return;

		if (request.method === 'input' && request.title === PI_CLIENT_TOOL_DIALOG_TITLE) {
			await runClientTool(request);

			return;
		}

		if (request.method !== 'confirm' || request.title !== PI_PERMISSION_DIALOG_TITLE) {
			// the app has no interface for an extension's own dialogs
			await pi.respond({ cancelled: true, id: request.id, type: 'extension_ui_response' });

			return;
		}

		let confirmed = false;

		try {
			const { input, toolCallId, toolName } = JSON.parse(
				request.message ?? ''
			) as PiPermissionRequest;

			confirmed = await authorize(piToolCall(toolCallId, toolName, input), signal);
		} catch {
			// a request that cannot be read or decided does not run
		}

		await pi.respond({ confirmed, id: request.id, type: 'extension_ui_response' });
	}

	try {
		for await (const record of pi.records) {
			if (signal?.aborted || outcome) break;

			// the run is over for the app: only Pi's last record is still read
			if (interruptedRun && record.type !== 'agent_settled') continue;

			switch (record.type) {
				case 'message_start':
					if (record.message.role !== 'assistant') break;

					content = '';
					reasoning = '';
					partialCalls = new Map();
					messageStartedAt = performance.now();
					firstDeltaAt = 0;

					break;

				case 'message_update': {
					const update = record.assistantMessageEvent;

					firstDeltaAt ||= performance.now();

					if (update.type === 'text_delta') {
						yield* openTurn();
						content += update.delta;
						yield { delta: update.delta, type: 'text' };
					} else if (update.type === 'thinking_delta') {
						yield* openTurn();
						reasoning += update.delta;
						yield { delta: update.delta, type: 'reasoning' };
					} else if (
						update.type === 'toolcall_start' ||
						update.type === 'toolcall_delta' ||
						update.type === 'toolcall_end'
					) {
						const call: PartialToolCall = partialCalls.get(update.contentIndex) ?? {
							function: { arguments: '', name: '' },
							type: 'function'
						};

						if (update.type === 'toolcall_start') {
							call.id = update.id;
							call.function = { arguments: '', name: shownToolName(update.toolName) };
						} else if (update.type === 'toolcall_delta') {
							call.function = {
								...call.function,
								arguments: (call.function?.arguments ?? '') + update.delta
							};
						} else {
							call.id = update.toolCall.id;
							call.function = piToolCall(
								update.toolCall.id,
								shownToolName(update.toolCall.name),
								shownToolArgs(update.toolCall.name, update.toolCall.arguments)
							).function;
						}

						partialCalls.set(update.contentIndex, call);

						yield* openTurn();
						yield {
							toolCalls: [...partialCalls.values()].map((partial) => ({ ...partial })),
							type: 'tool_call_delta'
						};
					}

					break;
				}

				case 'message_end': {
					if (record.type !== 'message_end' || record.message.role !== 'assistant') break;

					const { message } = record;
					const blocks = typeof message.content === 'string' ? [] : (message.content ?? []);

					if (message.stopReason === 'error' || message.stopReason === 'aborted') {
						if (message.stopReason === 'error')
							lastError = message.errorMessage || PI_STOPPED_ERROR;

						// keep what streamed before the response failed
						if (turnOpen) yield partialMessage();

						break;
					}

					lastError = undefined;
					cut = message.stopReason === 'length';

					const endedAt = performance.now();
					// Pi reports the tokens, not the times
					const timings: LlmTimings | undefined = message.usage && {
						cache_n: message.usage.cacheRead,
						predicted_ms: Math.round(endedAt - (firstDeltaAt || endedAt)),
						predicted_n: message.usage.output,
						prompt_ms: Math.round((firstDeltaAt || endedAt) - messageStartedAt),
						prompt_n: message.usage.input
					};
					const toolCalls: ToolCall[] = cut
						? []
						: blocks.flatMap((part) =>
								part.type === 'toolCall'
									? [
											piToolCall(
												part.id,
												shownToolName(part.name),
												shownToolArgs(part.name, part.arguments)
											)
										]
									: []
							);

					for (const toolCall of toolCalls) callsById.set(toolCall.id, toolCall);

					yield* openTurn();

					if (timings) {
						lastTimings = timings;
						totals.llm = addTimings(totals.llm, timings);
						stats.llm = addTimings(stats.llm, timings);

						yield { llm: totals.llm, timings, type: 'timings' };
					}

					if (message.model && message.model !== reportedModel) {
						reportedModel = message.model;

						yield { model: message.model, type: 'model' };
					}

					// the blocks hold the whole message, also when no delta streamed
					content = piText(blocks, '');
					reasoning = blocks
						.flatMap((part) => (part.type === 'thinking' ? [part.thinking] : []))
						.join('');

					const final = toolCalls.length === 0;

					yield {
						content,
						final,
						reasoning: reasoning || undefined,
						timings: final ? runTimings() : timings,
						toolCalls: final ? undefined : toolCalls,
						type: 'message'
					};

					break;
				}

				case 'tool_execution_start': {
					const toolCall = toolCallOf(record.toolCallId, record.toolName, record.args);

					callsById.set(toolCall.id, toolCall);
					callStartedAt.set(toolCall.id, Date.now());

					yield { toolCall, type: 'tool_call' };

					break;
				}

				case 'tool_execution_update': {
					const toolCall = callsById.get(record.toolCallId);

					if (toolCall) {
						yield { content: piText(record.partialResult?.content), toolCall, type: 'tool_update' };
					}

					break;
				}

				case 'tool_execution_end': {
					const toolCall = toolCallOf(record.toolCallId, record.toolName, {});
					const endedAt = Date.now();
					const startedAt = callStartedAt.get(toolCall.id) ?? endedAt;
					const durationMs = Math.round(record.durationMs ?? endedAt - startedAt);
					const parts = resultParts(record.result);
					const result: ToolResult = {
						content: piText(record.result?.content),
						durationMs,
						isError: record.isError,
						parts: parts.length > 0 ? parts : undefined
					};
					const timing: ToolCallTiming = {
						duration_ms: durationMs,
						endedAt,
						id: toolCall.id,
						name: toolCall.function.name,
						startedAt,
						success: !record.isError
					};

					totals.toolCalls.push(timing);
					totals.toolCallsCount++;
					totals.toolsMs += durationMs;
					stats.toolCalls.push(timing);
					stats.toolsMs += durationMs;

					yield { result, skipped: false, toolCall, type: 'tool_result' };

					break;
				}

				case 'turn_end': {
					const hadToolCalls = stats.toolCalls.length > 0;

					yield* closeTurn();

					// Pi goes on to the next turn after tool calls: stop it there, the app runs again with the new message
					if (hadToolCalls && interrupted()) {
						interruptedRun = true;
						stopPi();
					}

					break;
				}

				case 'extension_ui_request':
					await answerDialog(record);

					break;

				case 'agent_settled':
					if (interruptedRun) outcome = done('interrupted');
					else if (record.aborted) outcome = done('aborted');
					else if (lastError) outcome = failed(new Error(lastError));
					else outcome = done(cut ? 'length' : 'complete');

					break;

				case 'bridge_error':
					outcome = failed(new Error(record.message));

					break;
			}

			if (outcome) break;
		}
	} catch (error) {
		if (!signal?.aborted) outcome = failed(error);
	} finally {
		signal?.removeEventListener('abort', onAbort);
		stream.abort();
	}

	if (signal?.aborted) {
		// keep the partial output, as the default loop does
		if (turnOpen) yield partialMessage();

		yield done('aborted');

		return;
	}

	yield outcome ?? failed(new Error(PI_STOPPED_ERROR));
}
