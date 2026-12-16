import cors from 'cors';
import express from 'express';
import { GitHubVerificationAgent } from './agents/githubVerification/agent.js';
import { GitHubClient } from './agents/githubVerification/githubClient.js';
import { ProjectUnderstandingAgent } from './agents/projectUnderstanding/agent.js';
import { loadConfig } from './core/config.js';
import { AppError } from './core/errors.js';
import { createLlmClient } from './llm/factory.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createUnderstandingRouter } from './routes/understanding.routes.js';
import { createVerificationRouter } from './routes/verification.routes.js';
import { createSessionRepository } from './storage/factory.js';

export function createApp({
  config = loadConfig(),
  llmClient = null,
  githubClient = null,
  repository = null,
} = {}) {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigins,
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));

  let cachedRepo = repository;
  let cachedLlm = llmClient;
  let cachedGithub = githubClient;

  function getRepository() {
    if (!cachedRepo) {
      cachedRepo = createSessionRepository(config);
    }
    return cachedRepo;
  }

  function getLlmClient() {
    if (!cachedLlm) {
      cachedLlm = createLlmClient(config);
    }
    return cachedLlm;
  }

  function getGithubClient() {
    if (!cachedGithub) {
      cachedGithub = new GitHubClient({
        defaultToken: config.githubToken,
        baseUrl: config.githubApiBaseUrl,
      });
    }
    return cachedGithub;
  }

  function getUnderstandingAgent() {
    return new ProjectUnderstandingAgent({
      llmClient: getLlmClient(),
      repository: getRepository(),
      maxClarificationRounds: config.maxClarificationRounds,
    });
  }

  function getVerificationAgent() {
    return new GitHubVerificationAgent({
      llmClient: getLlmClient(),
      githubClient: getGithubClient(),
      repository: getRepository(),
    });
  }

  app.use('/api/v1', createHealthRouter(config));
  app.use('/api/v1/understanding', createUnderstandingRouter(getUnderstandingAgent));
  app.use('/api/v1/verification', createVerificationRouter(getVerificationAgent));

  app.use((_req, res) => {
    res.status(404).json({ detail: 'Route not found' });
  });

  app.use((err, _req, res, _next) => {
    if (err instanceof AppError) {
      res.status(err.statusCode).json({ detail: err.message });
      return;
    }
    if (err instanceof SyntaxError && err.status === 400) {
      res.status(400).json({ detail: 'Invalid JSON request body' });
      return;
    }
    console.error('[AI Service Error]', err);
    res.status(500).json({ detail: 'Internal server error' });
  });

  return app;
}
