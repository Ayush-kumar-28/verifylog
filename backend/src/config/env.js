import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendEnvPath = path.resolve(__dirname, '../../.env');
if (fs.existsSync(backendEnvPath)) {
  dotenv.config({ path: backendEnvPath });
} else {
  dotenv.config();
}

const nodeEnv = process.env.NODE_ENV?.trim() || 'development';
const jwtSecret = process.env.JWT_SECRET?.trim() || '';
const rawPort = process.env.PORT?.trim();
const parsedPort = rawPort ? Number(rawPort) : 5000;

if (!jwtSecret && nodeEnv === 'production') {
  throw new Error('JWT_SECRET must be defined in production');
}

export const env = {
  port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5000,
  nodeEnv,
  frontendUrl: process.env.FRONTEND_URL?.trim() || 'http://localhost:5173',
  jwtSecret: jwtSecret || 'dev-only-verifiedlog-secret-change-in-env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN?.trim() || '7d',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-flash-lite-latest',
  geminiSearchGrounding: process.env.GEMINI_SEARCH_GROUNDING === 'true',
  mlServiceUrl: process.env.ML_SERVICE_URL?.trim() || 'http://127.0.0.1:8001',
  mlServiceEnabled: process.env.ML_SERVICE_ENABLED !== 'false',
  mlServiceTimeoutMs: Number(process.env.ML_SERVICE_TIMEOUT_MS || 2500),
  mlMatcherUseLlm: process.env.ML_MATCHER_USE_LLM === 'true',
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() || '',
  openaiModel: process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini',
  googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || '',
  googleClientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || '',
  smtpHost: process.env.SMTP_HOST?.trim() || '',
  smtpPort: Number(process.env.SMTP_PORT?.trim() || 587),
  smtpUser: process.env.SMTP_USER?.trim() || '',
  smtpPass: process.env.SMTP_PASS?.trim() || '',
  smtpFrom: process.env.SMTP_FROM?.trim() || 'VerifyLog <no-reply@verifylog.local>',
  requireEmailVerification: process.env.REQUIRE_EMAIL_VERIFICATION === 'true',
};
