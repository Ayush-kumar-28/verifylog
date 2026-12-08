import { z } from 'zod';
import { buildDeterministicBrief } from './geminiClient.js';
import { isOffScopeBriefAction, matchesFeatureTarget } from './intentClassifier.js';
import {
  NON_FEATURE_EXPANDING_INTENTS,
  reconcileMemoryWithLlm,
  resolveEffectiveIntent,
} from './questionEngine.js';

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
  clientTargetBudget: z.string().trim().nullable().optional(),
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

function isRawUserTextEcho(featureText, ctx) {
  if (typeof featureText !== 'string') return true;
  const normFeat = featureText.trim().toLowerCase();
  if (!normFeat) return true;
  const candidates = [ctx?.latestUserMessage, ctx?.rawIdea]
    .filter((t) => typeof t === 'string' && t.trim().length >= 8)
    .map((t) => t.trim().toLowerCase());
  return candidates.some((msg) => normFeat === msg || (msg.length >= 20 && normFeat.includes(msg)));
}

function looksLikeRawChatDump(text, rawIdea = '') {
  if (typeof text !== 'string' || !text.trim()) return true;
  if (/\b(?:confirmed\s+scope|added\s+features)\s*:/i.test(text)) return true;
  if (/\b(?:i\s+want\s+to\s+build|they\s+should\s+purchase|yes,\s+sizes\/colors)\b/i.test(text)) {
    return true;
  }
  if ((text.match(/;/g) || []).length >= 2) return true;
  const snippet = String(rawIdea || '').trim().slice(0, 48);
  if (snippet.length >= 16 && text.includes(`"${snippet}`)) {
    return true;
  }
  return false;
}

function normalizeBriefWithFallback(candidate, fallback, memory, ctx, effectiveIntent = null) {
  const excludedFeatures = memory.excludedFeatures ?? [];
  const isNotExcluded = (feat) => !excludedFeatures.some((ex) => matchesFeatureTarget(feat, ex));
  const previousFeatures = Array.isArray(ctx?.previousBrief?.coreFeatures)
    ? ctx.previousBrief.coreFeatures
    : [];
  const scopeChanged = didScopeChange(ctx?.previousMemory, memory);

  const parsed = briefSchema.safeParse(candidate);
  if (!parsed.success) {
    const safeFallbackFeatures =
      previousFeatures.length > 0 && effectiveIntent && NON_FEATURE_EXPANDING_INTENTS.has(effectiveIntent)
        ? Array.from(new Set([...previousFeatures, ...(memory.additionalRequirements ?? [])]))
            .filter(isNotExcluded)
            .slice(0, 18)
        : fallback.coreFeatures.filter(isNotExcluded);
    return {
      ...fallback,
      platforms: memory.platforms,
      coreFeatures: safeFallbackFeatures.length > 0 ? safeFallbackFeatures : fallback.coreFeatures.filter(isNotExcluded),
    };
  }

  let combinedFeatures;
  if (
    previousFeatures.length > 0 &&
    effectiveIntent &&
    NON_FEATURE_EXPANDING_INTENTS.has(effectiveIntent)
  ) {
    let baseFeatures = previousFeatures;
    if (effectiveIntent === 'PLATFORM_REMOVAL') {
      if (!memory.platforms.includes('mobile_app')) {
        baseFeatures = baseFeatures.filter((f) => !/\bmobile\b/i.test(f));
      }
      if (!memory.platforms.includes('website')) {
        baseFeatures = baseFeatures.filter((f) => !/\b(website|web\s*app|storefront)\b/i.test(f));
      }
    }
    combinedFeatures = Array.from(
      new Set([...baseFeatures, ...(memory.additionalRequirements ?? [])]),
    )
      .filter(isNotExcluded)
      .slice(0, 18);
  } else if (previousFeatures.length > 0 && effectiveIntent === 'FEATURE_ADDITION') {
    const allowedAdditions = memory.additionalRequirements ?? [];
    const filteredParsedFeatures = parsed.data.coreFeatures.filter(
      (feat) =>
        previousFeatures.some((prev) => matchesFeatureTarget(feat, prev)) ||
        allowedAdditions.some((req) => matchesFeatureTarget(feat, req)),
    );
    combinedFeatures = Array.from(
      new Set([
        ...(filteredParsedFeatures.length > 0 ? filteredParsedFeatures : previousFeatures),
        ...allowedAdditions,
      ]),
    )
      .filter(isNotExcluded)
      .slice(0, 18);
  } else if (previousFeatures.length > 0) {
    const allowedPool = [
      ...previousFeatures,
      ...(fallback.coreFeatures ?? []),
      ...(memory.additionalRequirements ?? []),
    ];
    const filteredParsedFeatures = parsed.data.coreFeatures.filter(
      (feat) =>
        !isRawUserTextEcho(feat, ctx) &&
        allowedPool.some((allowed) => matchesFeatureTarget(feat, allowed)),
    );
    combinedFeatures = Array.from(
      new Set([
        ...(filteredParsedFeatures.length > 0 ? filteredParsedFeatures : fallback.coreFeatures),
        ...(memory.additionalRequirements ?? []),
      ]),
    )
      .filter(isNotExcluded)
      .slice(0, 18);
  } else {
    const cleanedInitialFeatures = parsed.data.coreFeatures.filter(
      (feat) => !isRawUserTextEcho(feat, ctx),
    );
    combinedFeatures = Array.from(
      new Set([
        ...(cleanedInitialFeatures.length > 0 ? cleanedInitialFeatures : fallback.coreFeatures),
        ...(memory.additionalRequirements ?? []),
      ]),
    )
      .filter(isNotExcluded)
      .slice(0, 18);
  }

  const prevSummary = ctx?.previousBrief?.summary;
  const prevProblem = ctx?.previousBrief?.problemStatement;
  const allowRefinementRewrite = effectiveIntent === 'IDEA_REFINEMENT';

  const summaryCandidate = looksLikeRawChatDump(parsed.data.summary, ctx?.rawIdea)
    ? fallback.summary
    : parsed.data.summary;
  const problemCandidate = looksLikeRawChatDump(parsed.data.problemStatement, ctx?.rawIdea)
    ? fallback.problemStatement
    : parsed.data.problemStatement;

  const summary =
    !scopeChanged && !allowRefinementRewrite && prevSummary
      ? prevSummary
      : (scopeChanged || allowRefinementRewrite) &&
          prevSummary &&
          summaryCandidate.trim() === prevSummary.trim()
        ? fallback.summary
        : summaryCandidate;

  const problemStatement =
    !scopeChanged && !allowRefinementRewrite && prevProblem
      ? prevProblem
      : (scopeChanged || allowRefinementRewrite) &&
          prevProblem &&
          problemCandidate.trim() === prevProblem.trim()
        ? fallback.problemStatement
        : problemCandidate;

  const suggestedMilestones =
    !scopeChanged &&
    Array.isArray(ctx?.previousBrief?.suggestedMilestones) &&
    ctx.previousBrief.suggestedMilestones.length > 0
      ? ctx.previousBrief.suggestedMilestones
      : memory.platforms.includes('mobile_app') &&
          parsed.data.suggestedMilestones.length < fallback.suggestedMilestones.length
        ? fallback.suggestedMilestones
        : parsed.data.suggestedMilestones;

  const confirmedBudget = memory.confirmedFacts?.budget?.trim();
  const clientTargetBudget =
    confirmedBudget ||
    ctx?.budgetHint?.trim() ||
    ctx?.client?.preferredBudgetRange?.trim() ||
    null;
  const confirmedTimeline = memory.confirmedFacts?.timeline?.trim();

  // Always show the independent Market Estimate in Est. Budget; never let LLM echo client's budget as market estimate
  const normalizeBudgetCompare = (val) =>
    String(val || '')
      .replace(/[\s,$₹€£]/g, '')
      .toLowerCase();
  const llmMarketBudget = parsed.data.estimatedBudgetRange?.trim();
  const llmEchoedClientBudget =
    clientTargetBudget &&
    llmMarketBudget &&
    normalizeBudgetCompare(llmMarketBudget) === normalizeBudgetCompare(clientTargetBudget);
  const estimatedBudgetRange =
    !llmMarketBudget || llmEchoedClientBudget
      ? fallback.estimatedBudgetRange
      : llmMarketBudget;

  const openQuestions =
    (memory.missingKeys?.length ?? 0) === 0
      ? []
      : parsed.data.openQuestions?.length > 0
        ? parsed.data.openQuestions
        : fallback.openQuestions;

  return {
    ...parsed.data,
    summary,
    problemStatement,
    platforms: memory.platforms,
    coreFeatures: combinedFeatures.length > 0 ? combinedFeatures : fallback.coreFeatures,
    suggestedMilestones,
    estimatedBudgetRange,
    clientTargetBudget,
    estimatedTimeline: confirmedTimeline || parsed.data.estimatedTimeline || fallback.estimatedTimeline,
    openQuestions,
  };
}

const DEFAULT_PROJECT_IDEA_QUICK_REPLIES = [
  'Refine my project idea & summary.',
  'Suggest optional features for v1.',
  'Explain Milestone 2 deliverables.',
];

function sanitizeSuggestedQuestions(rawList, platforms, fallbackList, responseType) {
  const filterOne = (q) =>
    typeof q === 'string' &&
    q.trim().length > 0 &&
    !(platforms.includes('mobile_app') && /\bmobile\s*app\b/i.test(q)) &&
    !isOffScopeBriefAction(q);

  const filtered = (Array.isArray(rawList) ? rawList : []).filter(filterOne);
  if (filtered.length > 0) return filtered;

  const filteredFallback = (Array.isArray(fallbackList) ? fallbackList : []).filter(filterOne);
  if (filteredFallback.length > 0) return filteredFallback;

  return responseType === 'PROJECT_BRIEF' ? DEFAULT_PROJECT_IDEA_QUICK_REPLIES : [];
}
function resolveFallbackBrief(ctx, fallback, safeMemory) {
  const clientTargetBudget =
    safeMemory.confirmedFacts?.budget?.trim() ||
    ctx?.budgetHint?.trim() ||
    ctx?.client?.preferredBudgetRange?.trim() ||
    null;

  if (ctx?.previousBrief && !didScopeChange(ctx.previousMemory, safeMemory)) {
    return {
      ...ctx.previousBrief,
      platforms: safeMemory.platforms,
      clientTargetBudget: ctx.previousBrief.clientTargetBudget ?? clientTargetBudget,
    };
  }
  return {
    ...fallback.structuredBrief,
    platforms: safeMemory.platforms,
    clientTargetBudget: fallback.structuredBrief.clientTargetBudget ?? clientTargetBudget,
  };
}

export function validateOrchestrationOutput({ ctx, qe, rawLlm, fallback, provider }) {
  if (!rawLlm) {
    const safeMemory = mergePreservedMemory(ctx.previousMemory, qe.updatedMemory);
    return {
      responseType: qe.responseType,
      assistantReply: fallback.assistantReply,
      activeQuestionKey: qe.nextQuestionSlot?.key ?? null,
      suggestedQuestions: sanitizeSuggestedQuestions(
        fallback.suggestedQuestions,
        safeMemory.platforms,
        DEFAULT_PROJECT_IDEA_QUICK_REPLIES,
        qe.responseType,
      ),
      projectMemory: safeMemory,
      structuredBrief: resolveFallbackBrief(ctx, fallback, safeMemory),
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
      suggestedQuestions: sanitizeSuggestedQuestions(
        fallback.suggestedQuestions,
        safeMemory.platforms,
        DEFAULT_PROJECT_IDEA_QUICK_REPLIES,
        qe.responseType,
      ),
      projectMemory: safeMemory,
      structuredBrief: resolveFallbackBrief(ctx, fallback, safeMemory),
      provider: 'verifylog-scoper',
    };
  }

  const effectiveIntent = resolveEffectiveIntent(qe, parsed.data.intent);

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
    effectiveIntent,
  );

  const activeQuestionKey = safeMemory.lastQuestionKey ?? null;
  const responseType = activeQuestionKey ? 'NEXT_QUESTION' : 'PROJECT_BRIEF';

  const suggestedQuestions = sanitizeSuggestedQuestions(
    parsed.data.suggestedQuestions,
    safeMemory.platforms,
    fallback.suggestedQuestions,
    responseType,
  );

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
