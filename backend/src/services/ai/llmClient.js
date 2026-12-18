import { env } from '../../config/env.js';

const DEFAULT_GEMINI_MODELS = [
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-3.5-flash-lite',
  'gemini-2.5-flash',
];

const NOT_FOUND_COOLDOWN_MS = 30 * 60 * 1000;
const TRANSIENT_COOLDOWN_MS = 2 * 60 * 1000;
const SEARCH_COOLDOWN_MS = 10 * 60 * 1000;

let preferredWorkingModel = null;
let searchGroundingCooldownUntil = 0;

const modelCooldownUntil = new Map();
const modelsRejectingThinkingConfig = new Set();
const modelsRejectingSearchWithJsonMime = new Set();
const modelsRejectingSearchTool = new Set();

/**
 * Extracts the first top-level JSON object from an LLM text response.
 */
export function extractJsonObject(text) {
  if (!text || typeof text !== 'string') return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text.trim();

  const start = candidate.indexOf('{');
  if (start === -1) return null;

  // Fast path: full span from first '{' to last '}'
  const last = candidate.lastIndexOf('}');
  if (last > start) {
    try {
      return JSON.parse(candidate.slice(start, last + 1));
    } catch {
      // Fall through to balanced-brace scanner in case trailing prose contains '}'
    }
  }

  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < candidate.length; i += 1) {
    const ch = candidate[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(candidate.slice(start, i + 1));
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function getOrderedGeminiModels(extraModels = []) {
  const now = Date.now();
  const ordered = Array.from(
    new Set(
      [
        preferredWorkingModel,
        env.geminiModel,
        ...extraModels,
        ...DEFAULT_GEMINI_MODELS,
      ].filter(Boolean),
    ),
  );

  const active = ordered.filter((model) => (modelCooldownUntil.get(model) ?? 0) <= now);
  return active.length > 0 ? active : ordered.slice(0, 1);
}

function markModelCooldown(model, ms) {
  modelCooldownUntil.set(model, Date.now() + ms);
  if (preferredWorkingModel === model) {
    preferredWorkingModel = null;
  }
}

function buildGeminiConfig({ model, temperature, maxOutputTokens, includeJsonMime }) {
  const generationConfig = {
    temperature,
    ...(includeJsonMime ? { responseMimeType: 'application/json' } : {}),
    ...(typeof maxOutputTokens === 'number' && maxOutputTokens > 0 ? { maxOutputTokens } : {}),
    ...(!modelsRejectingThinkingConfig.has(model)
      ? { thinkingConfig: { thinkingBudget: 0 } }
      : {}),
  };
  return generationConfig;
}

async function sendGeminiRequest({ model, systemPrompt, userContent, bodyExtra, timeoutMs }) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

  return fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userContent }] }],
      ...bodyExtra,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function requestGeminiWithFallbacks({
  model,
  systemPrompt,
  userContent,
  temperature,
  maxOutputTokens,
  timeoutMs,
  useSearchGrounding,
}) {
  let res = null;
  const allowSearch =
    useSearchGrounding &&
    Date.now() >= searchGroundingCooldownUntil &&
    !modelsRejectingSearchTool.has(model);

  if (allowSearch) {
    if (!modelsRejectingSearchWithJsonMime.has(model)) {
      res = await sendGeminiRequest({
        model,
        systemPrompt,
        userContent,
        timeoutMs,
        bodyExtra: {
          tools: [{ google_search: {} }],
          generationConfig: buildGeminiConfig({
            model,
            temperature,
            maxOutputTokens,
            includeJsonMime: true,
          }),
        },
      });
      if (res.status === 400 && !modelsRejectingThinkingConfig.has(model)) {
        modelsRejectingThinkingConfig.add(model);
        res = await sendGeminiRequest({
          model,
          systemPrompt,
          userContent,
          timeoutMs,
          bodyExtra: {
            tools: [{ google_search: {} }],
            generationConfig: buildGeminiConfig({
              model,
              temperature,
              maxOutputTokens,
              includeJsonMime: true,
            }),
          },
        });
      }
      if (res.status === 400) {
        modelsRejectingSearchWithJsonMime.add(model);
      }
    }

    if (!res || res.status === 400) {
      res = await sendGeminiRequest({
        model,
        systemPrompt,
        userContent,
        timeoutMs,
        bodyExtra: {
          tools: [{ google_search: {} }],
          generationConfig: buildGeminiConfig({
            model,
            temperature,
            maxOutputTokens,
            includeJsonMime: false,
          }),
        },
      });
      if (res.status === 400) {
        modelsRejectingSearchTool.add(model);
      }
    }

    if (res.status === 429 || res.status === 403) {
      searchGroundingCooldownUntil = Date.now() + SEARCH_COOLDOWN_MS;
    }
  }

  if (!res || res.status === 400 || res.status === 403 || res.status === 429) {
    res = await sendGeminiRequest({
      model,
      systemPrompt,
      userContent,
      timeoutMs,
      bodyExtra: {
        generationConfig: buildGeminiConfig({
          model,
          temperature,
          maxOutputTokens,
          includeJsonMime: true,
        }),
      },
    });

    // Retry immediately without thinkingConfig if this model rejects thinkingConfig
    if (res.status === 400 && !modelsRejectingThinkingConfig.has(model)) {
      modelsRejectingThinkingConfig.add(model);
      res = await sendGeminiRequest({
        model,
        systemPrompt,
        userContent,
        timeoutMs,
        bodyExtra: {
          generationConfig: buildGeminiConfig({
            model,
            temperature,
            maxOutputTokens,
            includeJsonMime: true,
          }),
        },
      });
    }
  }

  return res;
}

/**
 * Shared low-latency JSON LLM invocation across VerifyLog AI agents.
 * Caches working/failing models globally and disables Gemini thinking tokens when supported.
 */
export async function invokeJsonLlm({
  systemPrompt,
  payload,
  temperature = 0.2,
  timeoutMs = 12000,
  maxOutputTokens,
  extraGeminiModels = [],
  useSearchGrounding = false,
  validateParsed = null,
  tag = 'LLM',
}) {
  const userContent = typeof payload === 'string' ? payload : JSON.stringify(payload);

  if (env.geminiApiKey) {
    const models = getOrderedGeminiModels(extraGeminiModels);

    for (const model of models) {
      try {
        const res = await requestGeminiWithFallbacks({
          model,
          systemPrompt,
          userContent,
          temperature,
          maxOutputTokens,
          timeoutMs,
          useSearchGrounding,
        });

        if (res.ok) {
          const data = await res.json();
          const candidate = data?.candidates?.[0];
          const rawText = (candidate?.content?.parts ?? [])
            .map((part) => (typeof part?.text === 'string' ? part.text : ''))
            .filter(Boolean)
            .join('\n');
          const parsed = extractJsonObject(rawText);
          if (parsed && (!validateParsed || validateParsed(parsed))) {
            preferredWorkingModel = model;
            const webSearchQueries = candidate?.groundingMetadata?.webSearchQueries ?? [];
            const grounded = Array.isArray(webSearchQueries) && webSearchQueries.length > 0;
            return {
              parsed,
              modelUsed: model,
              grounded,
              provider: grounded ? `gemini:${model}+web` : `gemini:${model}`,
            };
          }
          continue;
        }

        if (res.status === 404) {
          markModelCooldown(model, NOT_FOUND_COOLDOWN_MS);
          console.warn(`[${tag}] Gemini model ${model} returned 404; cooling down 30m`);
          continue;
        }

        if (res.status === 429 || res.status === 503 || res.status >= 500) {
          markModelCooldown(model, TRANSIENT_COOLDOWN_MS);
          console.warn(`[${tag}] Gemini model ${model} returned ${res.status}; cooling down 2m`);
          continue;
        }

        if (res.status === 401 || res.status === 403) {
          console.warn(`[${tag}] Gemini auth/permission error (${res.status}); stopping Gemini retries`);
          break;
        }

        if (res.status === 400) {
          console.warn(`[${tag}] Gemini model ${model} rejected request payload (400); stopping retries`);
          break;
        }
      } catch (err) {
        markModelCooldown(model, TRANSIENT_COOLDOWN_MS);
        console.warn(`[${tag}] Gemini model ${model} failed (${err?.name || 'error'}):`, err?.message || err);
      }
    }
  }

  if (env.openaiApiKey) {
    try {
      const openaiModel = env.openaiModel || 'gpt-4o-mini';
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: openaiModel,
          temperature,
          ...(typeof maxOutputTokens === 'number' && maxOutputTokens > 0
            ? { max_tokens: maxOutputTokens }
            : {}),
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
        }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) {
        const data = await res.json();
        const parsed = extractJsonObject(data?.choices?.[0]?.message?.content ?? '');
        if (parsed && (!validateParsed || validateParsed(parsed))) {
          return {
            parsed,
            modelUsed: openaiModel,
            grounded: false,
            provider: `openai:${openaiModel}`,
          };
        }
      }
    } catch (err) {
      console.warn(`[${tag}] OpenAI failed:`, err?.message || err);
    }
  }

  return null;
}
