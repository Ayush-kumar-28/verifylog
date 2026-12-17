import { createApp } from './app.js';
import { env } from './config/env.js';
import { attachChatWebSocketServer } from './lib/chatWs.js';
import { prisma } from './lib/prisma.js';
import { ensureFreelancersSeeded } from './scripts/seed-freelancers.js';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(`VerifiedLog backend listening on http://localhost:${env.port}`);
  ensureFreelancersSeeded().catch((err) => {
    console.warn('[Seed] Could not auto-seed freelancer profiles on startup:', err?.message ?? err);
  });
});

const chatWss = attachChatWebSocketServer(server);

server.on('error', async (err) => {
  console.error('[Server] HTTP server error:', err?.message ?? err);
  try {
    for (const client of chatWss.clients) {
      client.terminate();
    }
    chatWss.close();
  } catch {
    // Ignore WebSocket shutdown errors
  }
  try {
    await prisma.$disconnect();
  } catch {
    // Ignore Prisma disconnect errors
  }
  process.exit(1);
});

let isShuttingDown = false;

async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;

  for (const client of chatWss.clients) {
    try {
      client.close(1001, 'Server restarting');
    } catch {
      // Ignore already-closing sockets
    }
  }
  const wsTerminateTimer = setTimeout(() => {
    for (const client of chatWss.clients) {
      try {
        client.terminate();
      } catch {
        // Ignore terminate errors
      }
    }
  }, 150);
  wsTerminateTimer.unref();

  chatWss.close();
  server.closeIdleConnections?.();

  const forceTimer = setTimeout(() => {
    server.closeAllConnections?.();
    prisma.$disconnect().catch(() => {}).finally(() => process.exit(0));
  }, 800);
  forceTimer.unref();

  server.close(async () => {
    clearTimeout(forceTimer);
    try {
      await prisma.$disconnect();
    } catch (err) {
      console.error('[Server] Error disconnecting Prisma during shutdown:', err);
    }
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
