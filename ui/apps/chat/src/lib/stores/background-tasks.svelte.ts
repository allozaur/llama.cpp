/**
 * backgroundTasksStore - The commands the agent left running in this session
 *
 * llama-server runs every `exec_shell_command` as a task, and a task moved to the background
 * belongs to the session that started it. This store keeps the running tasks of the open
 * session as its socket sends them, reads what they print, and stops one. The side panel lists
 * them, and the chat form where the panel has no room.
 *
 * The server owns the list and the processes: this only reads them, and a session keeps its
 * tasks when the user goes back to it.
 */

import {
	BACKGROUND_TASK_DETACH_FAILED,
	BACKGROUND_TASK_STOP_FAILED
} from '#lib/constants/index.ts';
import {
	BackgroundTasksServerEvent,
	BackgroundTaskStatus,
	ChatSidePanel,
	SessionMethod
} from '#lib/enums/index.ts';
import { BackgroundTasksService } from '#lib/services/background-tasks.service.ts';
import { agentMode } from '#lib/stores/agent-mode.svelte.ts';
import { chatCanvasStore } from '#lib/stores/chat-canvas.svelte.ts';
import { chatSidePanelStore } from '#lib/stores/chat-side-panel.svelte.ts';
import { serverSessions } from '#lib/stores/server-sessions.svelte.ts';
import type {
	BackgroundTask,
	BackgroundTaskLog,
	BackgroundTaskOutput,
	BackgroundTasksEvent
} from '#lib/types/index.ts';
import { appendTaskOutput, emptyTaskLog } from '#lib/utils/index.ts';
import { toast } from 'svelte-sonner';

class BackgroundTasksStore {
	dialogOpen = $state(false);

	// a command still attached to the call that started it: its tool call, and the server's id of it
	private attached = $state<Record<string, { conversationId: string; execId: number }>>({});

	// the running tasks of the followed conversation, by id
	private byId = $state<Record<number, BackgroundTask>>({});

	// the session whose tasks are kept, empty until the chat is on one
	private followed = '';

	// what has been read of each task's output
	private logs = $state<Record<number, BackgroundTaskLog>>({});

	// rows open on screen: only their tasks are read when the server says there is new output
	private open = new Map<number, number>();

	// a read of a task in flight, so two events do not read it twice
	private reading = new Set<number>();

	// task ids each session has listed, so only a task that starts later docks the card again
	private seen: Record<string, number[]> = {};

	// tasks that printed again while a read was in flight: read once more when it lands
	private stale = new Set<number>();

	/** A session's commands run on its computer, which keeps the ones that outlive their call */
	get available(): boolean {
		return agentMode.server;
	}

	/** The conversation's running tasks, the newest first */
	get tasks(): BackgroundTask[] {
		return Object.values(this.byId).sort((a, b) => b.started_at - a.started_at || b.id - a.id);
	}

	/** A call whose command is running and can still be moved to the background */
	attach(conversationId: string, toolCallId: string, execId: number): void {
		this.attached[toolCallId] = { conversationId, execId };
	}

	constructor() {
		// a new session starts empty; the same session sent again (the socket came back) keeps what was read
		serverSessions.tasksListener = (session, tasks) => {
			if (session !== this.followed) this.reset(session);

			this.apply(session, { event: BackgroundTasksServerEvent.SNAPSHOT, tasks });
		};
	}

	/**
	 * Moves the command of a running call to the background: its call returns at once and the
	 * command keeps running as a task of the conversation.
	 */
	async detach(toolCallId: string): Promise<void> {
		const call = this.attached[toolCallId];

		if (!call) return;

		try {
			const task = await BackgroundTasksService.detach(call.conversationId, call.execId);

			this.forget(toolCallId);
			this.notice(call.conversationId, [task]);
			this.keep(call.conversationId, task);
		} catch (error) {
			// a command that ended on its own a moment before has left `attached`: nothing to say
			if (this.attached[toolCallId]) {
				toast.error(BACKGROUND_TASK_DETACH_FAILED, {
					description: error instanceof Error ? error.message : undefined
				});
			}
		}
	}

	/** The command a running call is still attached to, by the id of that call */
	execIdOf(toolCallId?: string): number | undefined {
		return toolCallId ? this.attached[toolCallId]?.execId : undefined;
	}

	/** Its call is over: the command either ended with it or is a task the list shows */
	forget(toolCallId: string): void {
		delete this.attached[toolCallId];
	}

	/** What the chat has read of a task's output */
	log(taskId: number): BackgroundTaskLog {
		return this.logs[taskId] ?? emptyTaskLog();
	}

	/** Stops a task, with everything it started */
	async stop(taskId: number): Promise<void> {
		const conversationId = this.followed;

		if (!this.byId[taskId]) return;

		try {
			this.keep(
				conversationId,
				await serverSessions.client.request<BackgroundTask>(SessionMethod.TASK_STOP, {
					id: taskId,
					session: conversationId
				})
			);
		} catch (error) {
			// a task that ended on its own a moment before has left the list: nothing to say
			if (conversationId === this.followed && this.byId[taskId]) {
				toast.error(BACKGROUND_TASK_STOP_FAILED, {
					description: error instanceof Error ? error.message : undefined
				});
			}
		}
	}

	async stopAll(): Promise<void> {
		await Promise.all(this.tasks.map((task) => this.stop(task.id)));
	}

	/**
	 * Reads a task's output while its row is open, and once at once to fill the row in;
	 * give the return value to an `$effect`.
	 */
	watchOutput(taskId: number): () => void {
		const count = this.open.get(taskId) ?? 0;

		this.open.set(taskId, count + 1);

		if (!count) void this.read(taskId);

		return () => {
			const remaining = (this.open.get(taskId) ?? 1) - 1;

			if (remaining) this.open.set(taskId, remaining);
			else this.open.delete(taskId);
		};
	}

	/** One event of the task stream */
	private apply(conversationId: string, event: BackgroundTasksEvent): void {
		switch (event.event) {
			case BackgroundTasksServerEvent.SNAPSHOT:
				this.notice(conversationId, event.tasks);
				this.byId = {};

				for (const task of event.tasks) this.keep(conversationId, task);

				for (const taskId of Object.keys(this.logs)) {
					if (!this.byId[Number(taskId)] && !chatCanvasStore.hasTask(Number(taskId)))
						delete this.logs[Number(taskId)];
				}

				// the list comes again when a task printed: the open rows read what is new
				for (const taskId of this.open.keys()) void this.read(taskId);

				break;
			case BackgroundTasksServerEvent.TASK_STARTED:
			case BackgroundTasksServerEvent.TASK_EXITED:
				this.notice(conversationId, [event.task]);
				this.keep(conversationId, event.task);

				break;
			case BackgroundTasksServerEvent.TASK_OUTPUT:
				if (this.open.has(event.id)) void this.read(event.id);

				break;
		}
	}

	// A task as the server last answered it: listed while it runs, gone once it is done. An
	// answer that lands after the chat moved to another conversation is not this list's.
	private keep(conversationId: string, task: BackgroundTask): void {
		if (conversationId !== this.followed) return;

		if (task.status === BackgroundTaskStatus.RUNNING) {
			this.byId[task.id] = task;
		} else {
			delete this.byId[task.id];

			if (!chatCanvasStore.hasTask(task.id)) delete this.logs[task.id];
		}
	}

	// The first list of a session only records its tasks: a card the user put away stays away
	private notice(conversationId: string, tasks: BackgroundTask[]): void {
		const known = this.seen[conversationId];
		const started = tasks
			.filter((task) => task.status === BackgroundTaskStatus.RUNNING && !known?.includes(task.id))
			.map((task) => task.id);

		if (known && started.length > 0) chatSidePanelStore.dock(ChatSidePanel.BACKGROUND_TASKS);

		this.seen[conversationId] = [...(known ?? []), ...started];
	}

	// What a running task printed since the last read
	private async read(taskId: number): Promise<void> {
		const conversationId = this.followed;

		if (!this.byId[taskId]) return;

		if (this.reading.has(taskId)) {
			this.stale.add(taskId);

			return;
		}

		this.reading.add(taskId);

		try {
			const read = await serverSessions.client.request<BackgroundTaskOutput>(
				SessionMethod.TASK_OUTPUT,
				{ from: this.logs[taskId]?.offset ?? 0, id: taskId, session: conversationId }
			);

			if (conversationId === this.followed) {
				this.logs[taskId] = appendTaskOutput(this.logs[taskId], read);
			}
		} catch {
			// the server went away, or the task left its list: keep what is known of it
		} finally {
			this.reading.delete(taskId);
		}

		if (this.stale.delete(taskId)) await this.read(taskId);
	}

	/** The chat moved to another conversation: start its list empty */
	private reset(conversationId: string): void {
		this.followed = conversationId;
		this.byId = {};
		this.logs = {};
		this.open.clear();
		this.stale.clear();
	}
}

export const backgroundTasksStore = new BackgroundTasksStore();
