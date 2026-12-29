/** The `session.` methods of a server's agent socket, without that prefix; they mirror the server's names. */
export enum SessionMethod {
	CANCEL = 'cancel',
	COMPACT = 'compact',
	CREATE = 'create',
	DELETE = 'delete',
	HISTORY = 'history',
	INBOX_CANCEL = 'inbox.cancel',
	INBOX_UPDATE = 'inbox.update',
	INFERENCE_CHUNK = 'inference_chunk',
	INFERENCE_CLAIM = 'inference_claim',
	INFERENCE_END = 'inference_end',
	INFERENCES = 'inferences',
	LIST = 'list',
	PERMISSION = 'permission',
	SEND = 'send',
	SUBSCRIBE = 'subscribe',
	TASK_OUTPUT = 'task_output',
	TASK_STOP = 'task_stop',
	TOOLS = 'tools',
	UNSUBSCRIBE = 'unsubscribe',
	UPDATE = 'update'
}

/** What a server's agent socket sends unasked, by its full method name. */
export enum SessionNotification {
	DELETED = 'session.deleted',
	EVENT = 'session.event',
	UPDATED = 'session.updated',
	VISIBILITY = 'session.visibility'
}

/** Where a session's turn stands, as its server says. */
export enum SessionStatus {
	IDLE = 'idle',
	INTERRUPTED = 'interrupted',
	RUNNING = 'running'
}
