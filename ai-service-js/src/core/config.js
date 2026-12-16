import 'dotenv/config';

/**
 * Load application settings from environment variables with optional overrides for tests.
 */
export function loadConfig(overrides = {}) {
  const corsRaw =
    overrides.corsOrigins ??
    process.env.CORS_ORIGINS ??
    'http://localhost:3000,http://localhost:5000,http://localhost:5173';

  return {
    appName: overrides.appName ?? process.env.APP_NAME ?? 'VerifiedLog AI Service (JS)',
    appVersion: overrides.appVersion ?? process.env.APP_VERSION ?? '0.1.0',
    appEnv: overrides.appEnv ?? process.env.APP_ENV ?? 'development',
    port: Number(overrides.port ?? process.env.PORT ?? 8001),
    corsOrigins: corsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),

    llmProvider: (overrides.llmProvider ?? process.env.LLM_PROVIDER ?? 'gemini').trim().toLowerCase(),
    geminiApiKey: (overrides.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '').trim(),
    geminiModel: (overrides.geminiModel ?? process.env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim(),

    openaiApiKey: (overrides.openaiApiKey ?? process.env.OPENAI_API_KEY ?? '').trim(),
    openaiModel: (overrides.openaiModel ?? process.env.OPENAI_MODEL ?? 'gpt-4o-mini').trim(),
    openaiBaseUrl: (overrides.openaiBaseUrl ?? process.env.OPENAI_BASE_URL ?? '').trim(),

    storageBackend: (overrides.storageBackend ?? process.env.STORAGE_BACKEND ?? 'sqlite')
      .trim()
      .toLowerCase(),
    sqliteDbPath: overrides.sqliteDbPath ?? process.env.SQLITE_DB_PATH ?? 'data/verifiedlog_ai.db',
    jsonDbPath:
      overrides.jsonDbPath ?? process.env.JSON_DB_PATH ?? 'data/verifiedlog_ai_store.json',

    maxClarificationRounds: Math.max(
      1,
      Math.min(10, Number(overrides.maxClarificationRounds ?? process.env.MAX_CLARIFICATION_ROUNDS ?? 4)),
    ),

    githubToken: (overrides.githubToken ?? process.env.GITHUB_TOKEN ?? '').trim(),
    githubApiBaseUrl: (
      overrides.githubApiBaseUrl ??
      process.env.GITHUB_API_BASE_URL ??
      'https://api.github.com'
    )
      .trim()
      .replace(/\/+$/, ''),
  };
}
