import { ConfigurationError, UpstreamError } from '../core/errors.js';
import { parseWithSchema, zodToGeminiSchema } from './base.js';

/**
 * Structured output client for OpenAI and OpenAI-compatible APIs (Groq, OpenRouter).
 */
export class OpenAILLMClient {
  constructor(apiKey, model = 'gpt-4o-mini', baseUrl = '') {
    if (!apiKey || apiKey === 'your_openai_api_key_here') {
      throw new ConfigurationError(
        'OPENAI_API_KEY is not configured. Please set it in your .env file.',
      );
    }
    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  }

  async generateStructured({ systemPrompt, userPrompt, responseSchema }) {
    const schemaHint = JSON.stringify(zodToGeminiSchema(responseSchema), null, 2);
    const enrichedSystem = `${systemPrompt}\n\nReturn ONLY a valid JSON object matching this schema:\n${schemaHint}`;

    let res;
    try {
      res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: enrichedSystem },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch (err) {
      throw new UpstreamError(`OpenAI-compatible network error: ${err.message}`);
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = payload?.error?.message || `HTTP ${res.status}`;
      throw new UpstreamError(`OpenAI-compatible API error: ${msg}`);
    }

    const rawText = payload.choices?.[0]?.message?.content ?? '';
    return parseWithSchema(rawText, responseSchema, 'OpenAI');
  }
}
