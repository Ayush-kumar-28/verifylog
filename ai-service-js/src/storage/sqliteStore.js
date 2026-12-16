import fs from 'node:fs';
import path from 'node:path';

let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  DatabaseSync = null;
}

export function isNodeSqliteAvailable() {
  return Boolean(DatabaseSync);
}

/**
 * Zero-setup SQLite repository backed by Node's built-in node:sqlite module.
 */
export class SQLiteSessionRepository {
  constructor(dbPath = 'data/verifiedlog_ai.db') {
    if (!DatabaseSync) {
      throw new Error('Built-in node:sqlite is unavailable in this Node.js version.');
    }
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS agent_sessions (
        session_id TEXT PRIMARY KEY,
        agent_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
  }

  get(sessionId, schema = null) {
    const row = this.db
      .prepare('SELECT payload_json FROM agent_sessions WHERE session_id = ?')
      .get(sessionId);
    if (!row) return null;
    const parsed = JSON.parse(row.payload_json);
    return schema ? schema.parse(parsed) : parsed;
  }

  save(sessionId, agentType, record) {
    const updatedAt = new Date().toISOString();
    const payloadJson = JSON.stringify(record);
    this.db
      .prepare(
        `
        INSERT INTO agent_sessions (session_id, agent_type, payload_json, updated_at)
        VALUES (?, ?, ?, ?)
        ON CONFLICT(session_id) DO UPDATE SET
          agent_type = excluded.agent_type,
          payload_json = excluded.payload_json,
          updated_at = excluded.updated_at
        `,
      )
      .run(sessionId, agentType, payloadJson, updatedAt);
  }

  delete(sessionId) {
    const result = this.db
      .prepare('DELETE FROM agent_sessions WHERE session_id = ?')
      .run(sessionId);
    return result.changes > 0;
  }
}
