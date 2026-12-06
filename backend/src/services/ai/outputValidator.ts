import { z } from 'zod';
import type { LlmProposal } from './geminiClient.js';
import type {
  OrchestrationContext,
  OrchestrationTurnResult,
  ProjectMemory,
  StructuredIdeaBrief,
} from './types.js';
import type { QuestionEngineOutput } from './questionEngine.js';

const milestoneSchema = z.object({
  title: z.string().trim().min(2),
  deliverables: z.array(z.string().trim().min(1)).min(1),
  acceptanceCriteria: z.array(z.string().trim().min(1)).min(1),
  estimatedDuration: z.string().trim().min(1),
});

const briefSchema = z.object({
  projectTitle: z.string().trim().min(2),
  summary: z.string().trim().min(5),
  problemStatement: z.string().trim().min(5),
  platforms: z.array(z.string().trim().min(1)).min(1),
  targetUsers: z.array(z.string().trim().min(1)).min(1),
  coreFeatures: z.array(z.string().trim().min(1)).min(1),
  recommendedSkills: z.array(z.string().trim().min(1)).min(1),
  suggestedMilestones: z.array(milestoneSchema).min(1),
  estimatedBudgetRange: z.string().trim().min(1),
  estimatedTimeline: z.string().trim().min(1),
  openQuestions: z.array(z.string().trim()),
  clarityScore: z.number().int().min(10).max(100),
});

const llmOutputSchema = z.object({
  assistantReply: z.string().trim().min(4),
  suggestedQuestions: z.array(z.string().trim().min(1)).max(4).optional(),
  structuredBrief: briefSchema.optional(),
});

function mergePreservedMemory(
  previousMemory: ProjectMemory | null,
  currentMemory: ProjectMemory,
): ProjectMemory {
  if (!previousMemory) return currentMemory;

  // Invariant: previously confirmed facts & platforms are never dropped
  const mergedFacts: Record<string, string> = {
    ...previousMemory.confirmedFacts,
    ...currentMemory.confirmedFacts,
  };
  const mergedPlatforms = Array.from(
    new Set([...previousMemory.platforms, ...currentMemory.platforms]),
  );
  const mergedAdditionalRequirements = Array.from(
    new Set([
      ...(previousMemory.additionalRequirements ?? []),
      ...(currentMemory.additionalRequirements ?? []),
    ]),
  );

  return {
    ...currentMemory,
    platforms: mergedPlatforms,
    confirmedFacts: mergedFacts,
    additionalRequirements: mergedAdditionalRequirements,
  };
}

function normalizeBriefWithFallback(
  candidate: unknown,
  fallback: StructuredIdeaBrief,
  memory: ProjectMemory,
): StructuredIdeaBrief {
  const parsed = briefSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ...fallback,
      platforms: memory.platforms,
    };
  }

  return {
    ...parsed.data,
    platforms: Array.from(new Set([...memory.platforms, ...parsed.data.platforms])),
    coreFeatures: Array.from(
      new Set([...parsed.data.coreFeatures, ...memory.additionalRequirements]),
    ).slice(0, 12),
  };
}

export function validateOrchestrationOutput(params: {
  ctx: OrchestrationContext;
  qe: QuestionEngineOutput;
  rawLlm: Record<string, unknown> | null;
  fallback: LlmProposal;
  provider: string;
}): OrchestrationTurnResult {
  const { ctx, qe, rawLlm, fallback, provider } = params;
  const safeMemory = mergePreservedMemory(ctx.previousMemory, qe.updatedMemory);

  if (!rawLlm) {
    return {
      responseType: qe.responseType,
      assistantReply: fallback.assistantReply,
      activeQuestionKey: qe.nextQuestionSlot?.key ?? null,
      suggestedQuestions: fallback.suggestedQuestions,
      projectMemory: safeMemory,
      structuredBrief: {
        ...fallback.structuredBrief,
        platforms: safeMemory.platforms,
      },
      provider: fallback.provider,
    };
  }

  const parsed = llmOutputSchema.safeParse(rawLlm);
  if (!parsed.success) {
    console.warn('[OutputValidator] LLM output failed schema validation; using repaired fallback');
    return {
      responseType: qe.responseType,
      assistantReply: fallback.assistantReply,
      activeQuestionKey: qe.nextQuestionSlot?.key ?? null,
      suggestedQuestions: fallback.suggestedQuestions,
      projectMemory: safeMemory,
      structuredBrief: {
        ...fallback.structuredBrief,
        platforms: safeMemory.platforms,
      },
      provider: 'verifylog-scoper',
    };
  }

  const structuredBrief = normalizeBriefWithFallback(
    parsed.data.structuredBrief,
    fallback.structuredBrief,
    safeMemory,
  );

  const suggestedQuestions =
    parsed.data.suggestedQuestions && parsed.data.suggestedQuestions.length > 0
      ? parsed.data.suggestedQuestions
      : fallback.suggestedQuestions;

  return {
    responseType: qe.responseType,
    assistantReply: parsed.data.assistantReply,
    activeQuestionKey: qe.nextQuestionSlot?.key ?? null,
    suggestedQuestions,
    projectMemory: safeMemory,
    structuredBrief,
    provider,
  };
}
