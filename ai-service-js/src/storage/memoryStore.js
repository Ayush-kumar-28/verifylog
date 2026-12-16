/**
 * In-memory session/report repository (ideal for tests and ephemeral runs).
 */
export class MemorySessionRepository {
  constructor() {
    this.store = new Map();
  }

  get(sessionId, schema = null) {
    const entry = this.store.get(sessionId);
    if (!entry) return null;
    const parsed = JSON.parse(entry.payloadJson);
    return schema ? schema.parse(parsed) : parsed;
  }

  save(sessionId, agentType, record) {
    this.store.set(sessionId, {
      agentType,
      payloadJson: JSON.stringify(record),
    });
  }

  delete(sessionId) {
    return this.store.delete(sessionId);
  }
}
