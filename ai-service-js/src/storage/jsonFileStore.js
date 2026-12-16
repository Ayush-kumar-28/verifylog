import fs from 'node:fs';
import path from 'node:path';

/**
 * Zero-dependency JSON file repository (works across all Node.js versions).
 */
export class JsonFileSessionRepository {
  constructor(filePath = 'data/verifiedlog_ai_store.json') {
    this.filePath = path.resolve(filePath);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    if (!fs.existsSync(this.filePath)) {
      fs.writeFileSync(this.filePath, '{}', 'utf8');
    }
  }

  _readAll() {
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  _writeAll(data) {
    fs.writeFileSync(this.filePath, JSON.stringify(data, null, 2), 'utf8');
  }

  get(sessionId, schema = null) {
    const all = this._readAll();
    const entry = all[sessionId];
    if (!entry) return null;
    return schema ? schema.parse(entry.payload) : entry.payload;
  }

  save(sessionId, agentType, record) {
    const all = this._readAll();
    all[sessionId] = {
      agentType,
      payload: record,
      updatedAt: new Date().toISOString(),
    };
    this._writeAll(all);
  }

  delete(sessionId) {
    const all = this._readAll();
    if (!(sessionId in all)) return false;
    delete all[sessionId];
    this._writeAll(all);
    return true;
  }
}
