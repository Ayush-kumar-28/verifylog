import { env } from '../../config/env.js';

const CIRCUIT_BREAKER_COOLDOWN_MS = 15 * 1000;
let mlServiceCooldownUntil = 0;

/**
 * Resets the ML circuit breaker (primarily useful in tests).
 */
export function resetMlCircuitBreaker() {
  mlServiceCooldownUntil = 0;
}

async function postMl(path, payload) {
  if (!env.mlServiceEnabled || !env.mlServiceUrl) return null;
  if (Date.now() < mlServiceCooldownUntil) return null;

  const baseUrl = env.mlServiceUrl.replace(/\/+$/, '');
  const timeoutMs = Number.isFinite(env.mlServiceTimeoutMs) && env.mlServiceTimeoutMs > 0
    ? env.mlServiceTimeoutMs
    : 1500;

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      if (res.status >= 500) {
        mlServiceCooldownUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
      }
      return null;
    }

    mlServiceCooldownUntil = 0;
    return await res.json();
  } catch {
    mlServiceCooldownUntil = Date.now() + CIRCUIT_BREAKER_COOLDOWN_MS;
    return null;
  }
}

export async function classifyIntentWithMl({
  text,
  historyLen = 0,
  responseType = 'NEXT_QUESTION',
  sessionStatus = 'IN_DISCOVERY',
}) {
  return postMl('/v1/intent/classify', {
    text,
    historyLen,
    responseType,
    sessionStatus,
  });
}

export async function rankCandidatesWithMl(payload) {
  return postMl('/v1/matching/rank', payload);
}

export async function predictTeamWithMl(payload) {
  return postMl('/v1/team/predict', payload);
}

export async function triageVerificationWithMl(payload) {
  return postMl('/v1/verification/triage', payload);
}
