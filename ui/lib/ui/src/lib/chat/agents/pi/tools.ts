import {
	PI_TOOLS_COMMAND,
	PI_TOOLS_NOTIFICATION_PREFIX,
	type PiSession,
	type PiToolsReport
} from '#lib/chat/agents/pi/protocol.ts';

export const PI_TOOLS_UNAVAILABLE_ERROR = 'Pi did not report its tools.';

/** The prompt that runs the tools command, with the tools to make active when given. */
export function piToolsPrompt(active?: string[]): string {
	return active ? `/${PI_TOOLS_COMMAND} ${JSON.stringify(active)}` : `/${PI_TOOLS_COMMAND}`;
}

/** Pi's tools, built-in and from its extensions, as the session's Pi reports them. */
export async function listPiTools(session: PiSession): Promise<PiToolsReport> {
	// the report is a record on the stream, before or after the command's own answer
	void session.command({ message: piToolsPrompt(), type: 'prompt' }).catch(() => {});

	for await (const record of session.records) {
		if (
			record.type === 'extension_ui_request' &&
			record.method === 'notify' &&
			record.message?.startsWith(PI_TOOLS_NOTIFICATION_PREFIX)
		) {
			return JSON.parse(record.message.slice(PI_TOOLS_NOTIFICATION_PREFIX.length)) as PiToolsReport;
		}

		if (record.type === 'bridge_error') throw new Error(record.message);
	}

	throw new Error(PI_TOOLS_UNAVAILABLE_ERROR);
}
