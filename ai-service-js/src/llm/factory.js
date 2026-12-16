import { ConfigurationError } from '../core/errors.js';
import { GeminiLLMClient } from './geminiClient.js';
import { OpenAILLMClient } from './openaiClient.js';

/**
 * Instantiate the LLM client selected in application configuration.
 */
export function createLlmClient(config) {
  if (config.llmProvider === 'gemini') {
    return new GeminiLLMClient(config.geminiApiKey, config.geminiModel);
  }
  if (config.llmProvider === 'openai') {
    return new OpenAILLMClient(config.openaiApiKey, config.openaiModel, config.openaiBaseUrl);
  }
  throw new ConfigurationError(`Unsupported LLM provider: ${config.llmProvider}`);
}
