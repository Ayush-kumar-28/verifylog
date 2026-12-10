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

async function shutdown() {
  chatWss.close();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
