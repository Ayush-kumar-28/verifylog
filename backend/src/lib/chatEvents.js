const userSockets = new Map();

export function registerUserSocket(userId, ws) {
  let set = userSockets.get(userId);
  if (!set) {
    set = new Set();
    userSockets.set(userId, set);
  }
  set.add(ws);
}

export function unregisterUserSocket(userId, ws) {
  const set = userSockets.get(userId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) {
    userSockets.delete(userId);
  }
}

export function sendSocketEvent(ws, type, payload = {}) {
  if (!ws || ws.readyState !== 1) return;
  try {
    ws.send(JSON.stringify({ type, ...payload }));
  } catch {
    // Ignore transient send error; close/error handler cleans up.
  }
}

export function publishToUsers(userIds, eventName, payload = {}) {
  const serialized = JSON.stringify({ type: eventName, ...payload });
  const uniqueIds = new Set(userIds.filter(Boolean));
  for (const userId of uniqueIds) {
    const sockets = userSockets.get(userId);
    if (!sockets) continue;
    for (const ws of sockets) {
      if (ws.readyState !== 1) continue;
      try {
        ws.send(serialized);
      } catch {
        // Ignore broken socket; close handler cleans it up.
      }
    }
  }
}
