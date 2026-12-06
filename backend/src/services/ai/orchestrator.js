import { buildOrchestrationContext } from './contextBuilder.js';
import { invokeGeminiScoper } from './geminiClient.js';
import { validateOrchestrationOutput } from './outputValidator.js';
import { runQuestionEngine } from './questionEngine.js';

/**
 * VerifyLog Phase 2 AI Orchestration Pipeline:
 * Context Builder -> Question Engine -> Gemini LLM -> Output Validator.
 */
export async function orchestrateIdeaTurn(params) {
  const ctx = await buildOrchestrationContext(params);
  const qe = runQuestionEngine(ctx);
  const llmResult = await invokeGeminiScoper(ctx, qe);

  return validateOrchestrationOutput({
    ctx,
    qe,
    rawLlm: llmResult.rawLlm,
    fallback: llmResult.fallback,
    provider: llmResult.provider,
  });
}
