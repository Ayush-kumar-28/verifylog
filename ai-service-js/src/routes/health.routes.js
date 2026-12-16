import { Router } from 'express';

export function createHealthRouter(config) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: config.appName,
      version: config.appVersion,
      environment: config.appEnv,
      llm_provider: config.llmProvider,
      storage_backend: config.storageBackend,
    });
  });

  return router;
}
