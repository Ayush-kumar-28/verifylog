import { createApp } from './app.js';
import { loadConfig } from './core/config.js';

const config = loadConfig();
const app = createApp({ config });

const server = app.listen(config.port, () => {
  console.log(`${config.appName} listening on http://127.0.0.1:${config.port}`);
});

function shutdown() {
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
