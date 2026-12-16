import { JsonFileSessionRepository } from './jsonFileStore.js';
import { MemorySessionRepository } from './memoryStore.js';
import { isNodeSqliteAvailable, SQLiteSessionRepository } from './sqliteStore.js';

/**
 * Instantiate the configured session/report storage backend.
 */
export function createSessionRepository(config) {
  if (config.storageBackend === 'memory') {
    return new MemorySessionRepository();
  }
  if (config.storageBackend === 'json') {
    return new JsonFileSessionRepository(config.jsonDbPath);
  }
  if (isNodeSqliteAvailable()) {
    return new SQLiteSessionRepository(config.sqliteDbPath);
  }
  return new JsonFileSessionRepository(config.jsonDbPath);
}
