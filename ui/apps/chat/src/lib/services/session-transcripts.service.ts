/**
 * SessionTranscriptsService - the messages of agent sessions as this browser last showed them.
 * A read-only copy for when the session's server does not answer; it has its own database and is never sent anywhere.
 */
import {
	SESSION_TRANSCRIPTS_IDXDB_NAME,
	SESSION_TRANSCRIPTS_IDXDB_STORES
} from '#lib/constants/index.ts';
import Dexie, { type EntityTable } from 'dexie';

interface SessionTranscript {
	id: string;
	messages: DatabaseMessage[];
}

class SessionTranscriptsDatabase extends Dexie {
	transcripts!: EntityTable<SessionTranscript, 'id'>;

	constructor() {
		super(SESSION_TRANSCRIPTS_IDXDB_NAME);
		this.version(1).stores(SESSION_TRANSCRIPTS_IDXDB_STORES);
	}
}

const db = new SessionTranscriptsDatabase();

export class SessionTranscriptsService {
	static async forget(id: string): Promise<void> {
		await db.transcripts.delete(id).catch(() => {});
	}

	/** The messages last kept for a session; none when it was never opened here. */
	static async get(id: string): Promise<DatabaseMessage[]> {
		try {
			return (await db.transcripts.get(id))?.messages ?? [];
		} catch {
			return [];
		}
	}

	static async keep(id: string, messages: DatabaseMessage[]): Promise<void> {
		await db.transcripts.put({ id, messages }).catch(() => {});
	}
}
