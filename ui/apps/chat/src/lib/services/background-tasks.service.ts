/**
 * BackgroundTasksService - The commands llama-server keeps running for a conversation
 *
 * `exec_shell_command` runs every command as a task. A task outlives its call once it moves to
 * the background - the model asks for that when it starts the command, the user asks for it while
 * the command runs - and it then belongs to the conversation the call carried in its
 * `X-Conversation-Id` header, which `ToolsService` sends. Every route is scoped to the
 * conversation the request names, so every call here names one. The server side, and what each
 * route answers, is documented in `tools/server/README-dev.md`.
 *
 * No state: the tasks of the conversation the chat is on live in `backgroundTasksStore`.
 */

import { API_TOOLS_TASKS } from '#lib/constants/index.ts';
import type { BackgroundTask } from '#lib/types/index.ts';
import { apiFetch } from '#lib/utils/api-fetch.ts';

export class BackgroundTasksService {
	/** Move a running command to the background: its call returns at once, the command goes on */
	static detach(conversationId: string, execId: number): Promise<BackgroundTask> {
		return apiFetch<BackgroundTask>(API_TOOLS_TASKS.TASKS, {
			body: JSON.stringify({ conv_id: conversationId, from_exec_id: execId }),
			method: 'POST'
		});
	}
}
