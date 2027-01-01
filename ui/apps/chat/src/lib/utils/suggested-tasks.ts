import { parseToolCalls } from './agentic';
import { MessageRole } from '#lib/enums/index.ts';

export interface SuggestedTask {
	id: string;
	title: string;
	prompt: string;
	context?: string;
}

export function suggestedTasks(rows: DatabaseMessage[]): SuggestedTask[] {
	const tasks: SuggestedTask[] = [];
	const pending = new Set<string>();

	for (const row of rows) {
		if (row.role === MessageRole.ASSISTANT) {
			pending.clear();
			for (const call of parseToolCalls(row.toolCalls)) {
				if (call?.id && call.function?.name === 'suggest_task') pending.add(call.id);
			}
		} else if (row.role === MessageRole.TOOL && row.toolCallId && pending.delete(row.toolCallId)) {
			try {
				const task = JSON.parse(row.content)?.suggested_task;

				if (
					typeof task?.title === 'string' &&
					task.title.trim() &&
					typeof task.prompt === 'string' &&
					task.prompt.trim()
				) {
					tasks.push({
						context: typeof task.context === 'string' ? task.context : undefined,
						id: row.id,
						prompt: task.prompt,
						title: task.title
					});
				}
			} catch {
				// A failed tool returns a plain text error.
			}
		}
	}

	return tasks;
}

export const CONTEXT_SEPARATOR = '\n\nContext:\n';

export function startedSessions(rows: DatabaseMessage[]) {
	const children: { callId: string; id: string; session?: string; title: string }[] = [];

	for (const row of rows) {
		if (row.role !== MessageRole.ASSISTANT) continue;

		for (const call of parseToolCalls(row.toolCalls)) {
			if (!call?.id || call.function?.name !== 'create_subsession') continue;

			const result = rows
				.slice(rows.indexOf(row) + 1)
				.find(
					(r) =>
						r.role === MessageRole.ASSISTANT ||
						(r.role === MessageRole.TOOL && r.toolCallId === call.id)
				);

			try {
				if (!result) {
					const { title } = JSON.parse(call.function.arguments ?? '{}');

					if (typeof title === 'string')
						children.push({ callId: call.id, id: row.id + call.id, title });
				} else if (result.role === MessageRole.TOOL) {
					const data = JSON.parse(result.content);

					if (typeof data?.session_id === 'string' && data.parent_id === row.convId)
						children.push({
							callId: call.id,
							id: result.id,
							session: data.session_id,
							title: data.title
						});
				}
			} catch {
				// Ignore incomplete arguments and failed calls.
			}
		}
	}

	return children;
}

export function questionRecaps(rows: DatabaseMessage[]) {
	const pending = new Set<string>();
	const recaps: { id: string; answers: { question: string; answer: string | null }[] }[] = [];

	for (const row of rows) {
		if (row.role === MessageRole.ASSISTANT) {
			pending.clear();
			for (const call of parseToolCalls(row.toolCalls)) {
				if (call?.id && call.function?.name === 'ask_user') pending.add(call.id);
			}
		} else if (row.role === MessageRole.TOOL && row.toolCallId && pending.delete(row.toolCallId)) {
			try {
				const answers = JSON.parse(row.content)?.answers;

				if (
					Array.isArray(answers) &&
					answers.length &&
					answers.every(
						(a) =>
							typeof a?.question === 'string' && (a.answer === null || typeof a.answer === 'string')
					)
				)
					recaps.push({ answers, id: row.id });
			} catch {
				// Cancelled calls have no answers.
			}
		}
	}

	return recaps;
}
