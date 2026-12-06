import { z } from 'zod';
import { buildDeterministicBrief } from './geminiClient.js';
import { matchesFeatureTarget } from './intentClassifier.js';
import { reconcileMemoryWithLlm } from './questionEngine.js';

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
  intent: z.string().trim().optional().nullable(),
  suggestedQuestions: z.array(z.string().trim().min(1)).max(6).optional().nullable(),
  extractedFacts: z.record(z.string(), z.unknown()).optional().nullable(),
  addedFeatures: z.array(z.string().trim().min(1)).optional().nullable(),
  removedFeatures: z.array(z.string().trim().min(1)).optional().nullable(),
  detectedPlatforms: z.array(z.string().trim().min(1)).optional().nullable(),
  removedPlatforms: z.array(z.string().trim().min(1)).optional().nullable(),
  structuredBrief: z.unknown().optional().nullable(),
});

function mergePreservedMemory(previousMemory, currentMemory) {
  if (!previousMemory) return currentMemory;

  const excludedFeatures = Array.from(
    new Set(currentMemory.excludedFeatures ?? previousMemory.excludedFeatures ?? []),
  );
  const mergedFacts = {
    ...previousMemory.confirmedFacts,
    ...currentMemory.confirmedFacts,
  };
  if (!currentMemory.platforms.includes('mobile_app')) {
    delete mergedFacts.mobilePlatforms;
    delete mergedFacts.mobileFeatures;
  }

  const cleanRequirements = Array.from(
    new Set(currentMemory.additionalRequirements ?? []),
  ).filter((req) => !excludedFeatures.some((ex) => matchesFeatureTarget(req, ex)));

  return {
    ...currentMemory,
    platforms: currentMemory.platforms.length > 0 ? currentMemory.platforms : previousMemory.platforms,
    confirmedFacts: mergedFacts,
    additionalRequirements: cleanRequirements,
    excludedFeatures,
    learningState: currentMemory.learningState ?? previousMemory.learningState ?? null,
  };
}

function didScopeChange(prevMemory, nextMemory) {
  if (!prevMemory) return true;
  return (
    JSON.stringify(prevMemory.platforms ?? []) !== JSON.stringify(nextMemory.platforms ?? []) ||
    JSON.stringify(prevMemory.confirmedFacts ?? {}) !== JSON.stringify(nextMemory.confirmedFacts ?? {}) ||
    JSON.stringify(prevMemory.additionalRequirements ?? []) !==
      JSON.stringify(nextMemory.additionalRequirements ?? []) ||
    JSON.stringify(prevMemory.excludedFeatures ?? []) !==
      JSON.stringify(nextMemory.excludedFeatures ?? [])
  );
}

function normalizeBriefWithFallback(candidate, fallback, memory, ctx) {
  const excludedFeatures = memory.excludedFeatures ?? [];
  const isNotExcluded = (feat) => !excludedFeatures.some((ex) => matchesFeatureTarget(feat, ex));

  const parsed = briefSchema.safeParse(candidate);
  if (!parsed.success) {
    return {
      ...fallback,
      platforms: memory.platforms,
      coreFeatures: fallback.coreFeatures.filter(isNotExcluded),
    };
  }

  const combinedFeatures = Array.from(
    new Set([...parsed.data.coreFeatures, ...(memory.additionalRequirements ?? [])]),
  )
    .filter(isNotExcluded)
    .slice(0, 18);

  const scopeChanged = didScopeChange(ctx?.previousMemory, memory);
  const prevSummary = ctx?.previousBrief?.summary;
  const prevProblem = ctx?.previousBrief?.problemStatement;

  const summary =
    scopeChanged && prevSummary && parsed.data.summary.trim() === prevSummary.trim()
      ? fallback.summary
      : parsed.data.summary;

  const problemStatement =
    scopeChanged && prevProblem && parsed.data.problemStatement.trim() === prevProblem.trim()
      ? fallback.problemStatement
      : parsed.data.problemStatement;

  const suggestedMilestones =
    memory.platforms.includes('mobile_app') &&
    parsed.data.suggestedMilestones.length < fallback.suggestedMilestones.length
      ? fallback.suggestedMilestones
      : parsed.data.suggestedMilestones;

  return {
    ...parsed.data,
    summary,
    problemStatement,
    platforms: memory.platforms,
    coreFeatures: combinedFeatures.length > 0 ? combinedFeatures : fallback.coreFeatures,
    suggestedMilestones,
  };
}

export function validateOrchestrationOutput({ ctx, qe, rawLlm, fallback, provider }) {
  if (!rawLlm) {
    const safeMemory = mergePreservedMemory(ctx.previousMemory, qe.updatedMemory);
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
    const safeMemory = mergePreservedMemory(ctx.previousMemory, qe.updatedMemory);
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

  const reconciledMemory = reconcileMemoryWithLlm({
    ctx,
    qe,
    llmData: parsed.data,
  });
  const safeMemory = mergePreservedMemory(ctx.previousMemory, reconciledMemory);
  const refreshedFallback = buildDeterministicBrief(ctx, safeMemory);
  const structuredBrief = normalizeBriefWithFallback(
    parsed.data.structuredBrief,
    refreshedFallback,
    safeMemory,
    ctx,
  );

  const rawSuggested =
    parsed.data.suggestedQuestions && parsed.data.suggestedQuestions.length > 0
      ? parsed.data.suggestedQuestions
      : fallback.suggestedQuestions;

  const suggestedQuestions = rawSuggested.filter(
    (q) => !(safeMemory.platforms.includes('mobile_app') && /\bmobile\s*app\b/i.test(q)),
  );

  const activeQuestionKey = safeMemory.lastQuestionKey ?? qe.nextQuestionSlot?.key ?? null;
  const responseType = activeQuestionKey ? 'NEXT_QUESTION' : 'PROJECT_BRIEF';

  return {
    responseType,
    assistantReply: parsed.data.assistantReply,
    activeQuestionKey,
    suggestedQuestions,
    projectMemory: safeMemory,
    structuredBrief,
    provider,
  };
}
