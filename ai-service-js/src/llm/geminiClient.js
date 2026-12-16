import { ConfigurationError, UpstreamError } from '../core/errors.js';
import { parseWithSchema, zodToGeminiSchema } from './base.js';

/**
 * Structured output client backed by Google Gemini REST API.
 */
export class GeminiLLMClient {
  constructor(apiKey, model = 'gemini-3.5-flash-lite') {
    if (!apiKey || apiKey === 'your_gemini_api_key_here') {
      throw new ConfigurationError(
        'GEMINI_API_KEY is not configured. Please set it in your .env file.',
      );
    }
    this.apiKey = apiKey;
    this.model = model;
  }

  async generateStructured({ systemPrompt, userPrompt, responseSchema }) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      this.model,
    )}:generateContent?key=${encodeURIComponent(this.apiKey)}`;

    const responseSchemaJson = zodToGeminiSchema(responseSchema);

    let res;
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json',
            responseSchema: responseSchemaJson,
          },
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch (err) {
      throw new UpstreamError(`Gemini network error: ${err.message}`);
    }

    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = payload?.error?.message || `HTTP ${res.status}`;
      throw new UpstreamError(`Gemini API error: ${msg}`);
    }

    const rawText = (payload.candidates?.[0]?.content?.parts ?? [])
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n');

    return parseWithSchema(rawText, responseSchema, 'Gemini');
  }
}
