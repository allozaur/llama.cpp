import { BuiltInTool, MessageRole, VisualPlacement } from '#lib/enums/index.ts';
import type { AgenticSection, DatabaseMessage } from '#lib/types/index.ts';
import { parseToolCalls } from '#lib/utils/agentic.ts';

const MAX_HTML_BYTES = 65536;
const MAX_ARTIFACT_ID_BYTES = 128;
const encoder = new TextEncoder();

export function parseLiveVisual(messages: DatabaseMessage[], result: DatabaseMessage) {
	return visualForResult(
		messages.findLast((item) => item.role !== MessageRole.TOOL),
		result
	);
}

/** Keep the latest version of each visual on the current branch. */
export function sessionVisuals(messages: DatabaseMessage[]) {
	const visuals = new Map<string, NonNullable<ReturnType<typeof parseVisual>>>();

	let assistant: DatabaseMessage | undefined;

	for (const message of messages) {
		if (message.role !== MessageRole.TOOL) {
			assistant = message;

			continue;
		}

		const visual = visualForResult(assistant, message);

		if (visual) visuals.set(visual.id, visual);
	}

	return [...visuals.values()].reverse();
}

function visualForResult(assistant: DatabaseMessage | undefined, result: DatabaseMessage) {
	if (assistant?.role !== MessageRole.ASSISTANT) return;

	const call = parseToolCalls(assistant.toolCalls).find((item) => item?.id === result.toolCallId);

	return parseVisual({
		toolArgs: call?.function?.arguments,
		toolCallId: result.toolCallId,
		toolName: call?.function?.name,
		toolResult: result.content,
		toolResultId: result.id
	});
}

export function parseVisual(
	section: Pick<
		AgenticSection,
		'toolName' | 'toolCallId' | 'toolArgs' | 'toolResult' | 'toolResultId'
	>
) {
	if (
		section.toolName !== BuiltInTool.SERVER_RENDER_HTML ||
		!section.toolCallId ||
		!section.toolResultId ||
		!section.toolResult ||
		!section.toolArgs
	)
		return;

	try {
		if (JSON.parse(section.toolResult)?.display !== 'html') return;

		const {
			artifact_id: artifactId,
			html,
			placement = VisualPlacement.INLINE,
			title
		}: Record<string, unknown> = JSON.parse(section.toolArgs);

		if (placement !== VisualPlacement.INLINE && placement !== VisualPlacement.CANVAS) return;

		if (
			artifactId !== undefined &&
			(typeof artifactId !== 'string' ||
				!artifactId.trim() ||
				encoder.encode(artifactId).length > MAX_ARTIFACT_ID_BYTES)
		)
			return;

		if (typeof html !== 'string' || !html.trim() || encoder.encode(html).length > MAX_HTML_BYTES)
			return;

		return {
			html,
			id: artifactId ? 'artifact-' + artifactId : 'result-' + section.toolResultId,
			placement,
			title: (typeof title === 'string' && title.trim()) || 'Agent visual'
		};
	} catch {
		return;
	}
}
