/**
 * greetingStore - The greeting a model writes for the new chat screen
 *
 * A short agentic flow of its own: the model is given the browser's tools for the time, the
 * machine and the earlier chats, calls the ones it wants, and then writes the two lines. Only
 * a model that is already loaded is asked, and never while a chat is generating: a greeting
 * is not worth a model load or a slot.
 */

import { BuiltInTool, MessageRole } from '#lib/chat/enums/index.ts';
import { ChatService } from '#lib/chat/services/chat.service.ts';
import { chatStore } from '#lib/chat/stores/chat/index.svelte.ts';
import { conversationsStore } from '#lib/chat/stores/conversations/index.svelte.ts';
import { serverStore } from '#lib/chat/stores/llama-server.svelte.ts';
import { modelsStore } from '#lib/chat/stores/models/index.svelte.ts';
import { toolsStore } from '#lib/chat/stores/tools.svelte.ts';
import type {
	ApiChatCompletionToolCall,
	ApiChatMessageData,
	OpenAIToolDefinition
} from '#lib/chat/types/index.ts';

/** A greeting younger than this is shown again instead of asking for another. */
const FRESH_MS = 10 * 60_000;
/** Rounds in which the model may call tools; the one after them has to be the greeting. */
const MAX_TOOL_ROUNDS = 2;
const MAX_TOKENS = 256;
const HEADLINE_MAX_CHARS = 60;
const SUBHEADLINE_MAX_CHARS = 180;
/** The tools the model may call for a greeting; anything else it asks for is refused. */
const TOOL_NAMES: string[] = [
	BuiltInTool.BROWSER_GET_DATETIME,
	BuiltInTool.SERVER_GET_INFO,
	BuiltInTool.BROWSER_SEARCH_CHATS
];
/** Warm enough that two visits don't get the same lines; hotter and a small model overdoes it. */
const SAMPLING = { min_p: 0.05, temperature: 0.9, top_p: 0.95 };
const SYSTEM_PROMPT = `You write the two lines on the empty start screen of a coding app. Calm, plain and to the point, like a colleague who knows what the user has been working on. No jokes, no slang, no exclamation marks, no metaphors. At most a faint dry understatement, and only if it comes naturally.
First call your tools: ${BuiltInTool.BROWSER_GET_DATETIME} for the time of day, and ${BuiltInTool.BROWSER_SEARCH_CHATS} with {"limit_chats": 6, "limit_messages": 2} for the user's latest chats and the folders they worked in. Call them once, together.
Then answer with exactly two lines of plain text and nothing else:
Line 1: a plain greeting of 2 to 3 words that fits the hour. No name, nothing about yourself.
Line 2: one short open question, at most 14 words, about what they want to work on or explore now. Let it show you know the themes of their recent work, but do not offer to resume, continue or pick up a past chat, and never recite a chat title. With no recent chats, just ask what they want to work on.
No quotes, no markdown, no emoji, no times or dates written out.
Examples of the tone for someone else's work. Never reuse their phrases or their topics:
Good evening
More shader work tonight, or something else?

Good morning
After a week of database tuning, what is next?

Late again
Still cleaning things up, or starting something new?`;

function clean(line: string, maxChars: number): string {
	return line
		.replace(/^(line \d|headline|subheadline)\s*[:.-]\s*/i, '')
		.replace(/[*_`#"“”]/g, '')
		.trim()
		.slice(0, maxChars);
}

class GreetingStore {
	/** A request ended without a greeting, or none was worth making: the plain one is shown. */
	hasGivenUp = $state(false);
	headline = $state('');
	isGenerating = $state(false);
	subheadline = $state('');

	private controller: AbortController | null = null;
	private generatedAt = 0;

	/** Whether there is a loaded model to ask. */
	get isAvailable(): boolean {
		return this.model !== null;
	}

	/**
	 * Whether a greeting is on its way: from before the server has said which models it has,
	 * until the lines are written or the request is given up. The start screen shows no
	 * greeting meanwhile, so the plain one never flashes before the model's.
	 */
	get isPending(): boolean {
		if (this.hasGivenUp) return false;

		const isServerUnknown =
			!serverStore.error && (!serverStore.props || modelsStore.models.length === 0);

		return isServerUnknown || (this.isAvailable && (this.isGenerating || !this.headline));
	}

	/** Whether the lines are all there, for what waits for them to appear. */
	get isWritten(): boolean {
		return !this.isGenerating && this.headline !== '';
	}

	/** The model to ask: the selected one, if it is in memory already. */
	private get model(): string | null {
		const model = modelsStore.selectedModelName ?? modelsStore.models[0]?.model ?? null;

		if (!model || !serverStore.props) return null;

		return !serverStore.isRouterMode || modelsStore.isModelLoaded(model) ? model : null;
	}

	/** Stops a greeting in flight, e.g. once the first message is sent. */
	cancel(): void {
		this.controller?.abort();
		this.controller = null;
		this.isGenerating = false;
	}

	/** Asks for a greeting unless one is fresh, in flight or not worth asking for. */
	async request(): Promise<void> {
		const model = this.model;

		if (!model || this.isGenerating) return;

		this.hasGivenUp = false;

		if (this.headline && Date.now() - this.generatedAt < FRESH_MS) return;

		if (chatStore.getAllLoadingChats().length > 0) {
			this.hasGivenUp = !this.headline;

			return;
		}

		const controller = new AbortController();

		this.controller = controller;
		this.isGenerating = true;

		try {
			await this.run(model, controller.signal);

			if (controller.signal.aborted) return;

			if (this.headline) this.generatedAt = Date.now();
			else this.hasGivenUp = true;
		} catch {
			if (!controller.signal.aborted) this.hasGivenUp = true;
		} finally {
			if (this.controller === controller) {
				this.controller = null;
				this.isGenerating = false;
			}
		}
	}

	/** Runs the tools the model asked for and returns their results as tool messages. */
	private async callTools(
		calls: ApiChatCompletionToolCall[],
		model: string,
		signal: AbortSignal
	): Promise<ApiChatMessageData[]> {
		return Promise.all(
			calls.map(async (call): Promise<ApiChatMessageData> => {
				const name = call.function?.name ?? '';
				const source = TOOL_NAMES.includes(name) ? toolsStore.getToolSource(name) : null;
				const provider = source ? toolsStore.providerFor(source) : undefined;

				let content = `Error: no tool named ${name} here`;

				if (provider) {
					try {
						const result = await provider.execute(
							{ arguments: call.function?.arguments ?? '{}', id: call.id ?? '', name },
							{ conversationId: '', model, signal }
						);

						content =
							typeof result.content === 'string' ? result.content : JSON.stringify(result.content);
					} catch (error) {
						content = `Error: ${error instanceof Error ? error.message : String(error)}`;
					}
				}

				return { content, role: MessageRole.TOOL, tool_call_id: call.id };
			})
		);
	}

	/** One completion: the text it streamed, and the tool calls it ended with. */
	private async complete(
		messages: ApiChatMessageData[],
		tools: OpenAIToolDefinition[],
		model: string,
		signal: AbortSignal,
		allowTools: boolean
	): Promise<ApiChatCompletionToolCall[]> {
		let text = '';
		let calls: ApiChatCompletionToolCall[] = [];

		await ChatService.sendMessage(
			messages,
			{
				custom: {
					chat_template_kwargs: { enable_thinking: false },
					tool_choice: allowTools ? 'auto' : 'none'
				},
				...SAMPLING,
				max_tokens: MAX_TOKENS,
				model,
				onChunk: (chunk: string) => {
					if (signal.aborted) return;

					text += chunk;
					this.show(text);
				},
				onComplete: (
					_response: string,
					_reasoning?: string,
					_timings?: unknown,
					toolCalls?: string
				) => {
					try {
						calls = toolCalls ? JSON.parse(toolCalls) : [];
					} catch {
						calls = [];
					}
				},
				stream: true,
				tools
			},
			undefined,
			signal
		);

		return calls;
	}

	/** The flow: tool rounds while the model asks for tools, then the greeting itself. */
	private async run(model: string, signal: AbortSignal): Promise<void> {
		const tools = toolsStore.allTools
			.filter((tool) => TOOL_NAMES.includes(tool.definition.function.name))
			.map((tool) => tool.definition);
		const folder = conversationsStore.preferences.pendingCwd;
		const messages: ApiChatMessageData[] = [
			{ content: SYSTEM_PROMPT, role: MessageRole.SYSTEM },
			{
				content: `I just opened a new chat${folder ? ` in the folder ${folder}` : ''}. Greet me.`,
				role: MessageRole.USER
			}
		];

		for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
			const calls = await this.complete(messages, tools, model, signal, round < MAX_TOOL_ROUNDS);

			if (calls.length === 0 || signal.aborted) return;

			// whatever it said on the way to its tools is not the greeting
			this.headline = '';
			this.subheadline = '';

			messages.push(
				{ content: '', role: MessageRole.ASSISTANT, tool_calls: calls },
				...(await this.callTools(calls, model, signal))
			);
		}
	}

	private show(text: string): void {
		const [first = '', ...rest] = text.split('\n').filter((line) => line.trim());

		this.headline = clean(first, HEADLINE_MAX_CHARS);
		// a model that keeps talking after its two lines is cut there
		this.subheadline = clean(rest[0] ?? '', SUBHEADLINE_MAX_CHARS);
	}
}

export const greetingStore = new GreetingStore();
