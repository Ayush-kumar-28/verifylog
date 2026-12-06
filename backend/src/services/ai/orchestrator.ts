import { buildOrchestrationContext } from './contextBuilder.js';
import { invokeGeminiScoper } from './geminiClient.js';
import { validateOrchestrationOutput } from './outputValidator.js';
import { runQuestionEngine } from './questionEngine.js';
import type {
  ClientContext,
  IdeaChatTurn,
  OrchestrationTurnResult,
} from './types.js';

export type {
  IdeaResponseMode,
  OrchestrationTurnResult,
  ProjectMemory,
  StructuredIdeaBrief,
} from './types.js';

/**
 * VerifyLog Phase 2 AI Orchestration Pipeline:
 * Context Builder -> Question Engine -> Gemini LLM -> Output Validator.
 */
export async function orchestrateIdeaTurn(params: {
  title: string;
  rawIdea: string;
  category?: string | null;
  budgetHint?: string | null;
  timelineHint?: string | null;
  client: ClientContext;
  history: IdeaChatTurn[];
  latestUserMessage: string;
  previousMemoryRaw: unknown;
  previousBriefRaw: unknown;
  lastQuestionKey: string | null;
}): Promise<OrchestrationTurnResult> {
  // 1. Context Builder: load history, memory, and domain templates (pgvector hook)
  const ctx = await buildOrchestrationContext(params);

  // 2. Question Engine: merge new facts/platforms additively & pick next missing slot
  const qe = runQuestionEngine(ctx);

  // 3. Gemini LLM (with deterministic scoper fallback when no key is configured)
  const llmResult = await invokeGeminiScoper(ctx, qe);

  // 4. Output Validator: Zod validation & memory-preservation check
  return validateOrchestrationOutput({
    ctx,
    qe,
    rawLlm: llmResult.rawLlm,
    fallback: llmResult.fallback,
    provider: llmResult.provider,
  });
}
