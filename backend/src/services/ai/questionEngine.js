import { detectDomain } from './contextBuilder.js';
import {
  classifyClientTurn,
  detectPlatformsInText,
  extractProactiveFacts,
  looksLikeBudgetText,
  looksLikeTimelineText,
  matchesFeatureTarget,
} from './intentClassifier.js';
import {
  buildAdaptiveQuestionText,
  computeDynamicLearningState,
} from './learningEngine.js';

const ECOMMERCE_SLOTS = [
  {
    key: 'purchaseFlow',
    label: 'Purchase Flow',
    priority: 10,
    question:
      'Will customers be able to purchase products directly from the website, or will they only browse products and contact your store?',
    quickReplies: [
      'They should purchase directly.',
      'Only browse products and contact the store.',
    ],
  },
  {
    key: 'paymentMethods',
    label: 'Payment Methods',
    priority: 20,
    question:
      'Which payment methods would you like to support — UPI, cards, cash on delivery, or a combination?',
    quickReplies: [
      'UPI and cards.',
      'UPI, cards, and cash on delivery.',
      'Cards and net banking only.',
    ],
  },
  {
    key: 'catalogScope',
    label: 'Catalog & Inventory',
    priority: 30,
    question:
      'Do you need size/color variants, inventory tracking, and an admin dashboard to manage products and orders?',
    quickReplies: [
      'Yes, sizes/colors, inventory, and an admin panel.',
      'Just a simple product catalog and order list.',
    ],
  },
];

const GENERAL_PRODUCT_SLOTS = [
  {
    key: 'targetUsers',
    label: 'Target Users & Roles',
    priority: 15,
    question:
      'Who are the main user roles for this product (for example: customers, staff, vendors, or admins), and what should each role be able to do?',
    quickReplies: [
      'Customers and an admin team.',
      'Buyers, sellers/providers, and an admin.',
    ],
  },
  {
    key: 'coreWorkflow',
    label: 'Core Workflow',
    priority: 25,
    question:
      'What is the single most important end-to-end action a user must complete in v1 (from landing on the app to finishing their goal)?',
    quickReplies: [
      'Sign up, browse/search, and complete a transaction.',
      'Submit a request, track progress, and approve completion.',
    ],
  },
  {
    key: 'monetization',
    label: 'Payments / Monetization',
    priority: 35,
    question:
      'Will v1 include payments, subscriptions, or invoicing — and if so, which payment methods or providers do you prefer?',
    quickReplies: [
      'Yes, UPI and card payments.',
      'Monthly subscriptions via Stripe/cards.',
      'No online payments needed in v1.',
    ],
  },
];

const MOBILE_ADDON_SLOTS = [
  {
    key: 'mobilePlatforms',
    label: 'Mobile App Platforms & Sync',
    priority: 12,
    question:
      'For the mobile app, do you want iOS, Android, or both — and should it share the same backend, user accounts, and catalog/cart as your website?',
    quickReplies: [
      'Both iOS and Android sharing the same backend and catalog.',
      'Android first, sharing the same backend.',
      'iOS first, sharing the same backend.',
    ],
  },
  {
    key: 'mobileFeatures',
    label: 'Mobile-Specific Features',
    priority: 22,
    question:
      'Are there any mobile-specific capabilities you want in the app, such as push notifications for order updates, saved wishlists, or biometric login?',
    quickReplies: [
      'Push notifications for order updates and saved wishlists.',
      'Just the core mobile shopping/app experience.',
    ],
  },
];

const DELIVERY_SLOTS = [
  {
    key: 'timeline',
    label: 'Target Timeline',
    priority: 40,
    question: 'What is your target launch timeline for the first working version (MVP)?',
    quickReplies: ['4 to 6 weeks.', '6 to 8 weeks.', '2 to 3 months.'],
  },
  {
    key: 'budget',
    label: 'Client Target Budget',
    priority: 50,
    question:
      'What target budget range do you have in mind for v1? I will save it for freelancer matching while showing the independent market estimate in your brief.',
    quickReplies: ['$2,000 - $5,000', '$5,000 - $10,000', '$10,000+'],
  },
];

function getSlotCatalog(domain, platforms) {
  const slots = [];

  if (domain === 'ecommerce') {
    slots.push(...ECOMMERCE_SLOTS);
    slots.push(GENERAL_PRODUCT_SLOTS[0]);
  } else {
    slots.push(...GENERAL_PRODUCT_SLOTS);
  }

  if (platforms.includes('mobile_app')) {
    slots.push(...MOBILE_ADDON_SLOTS);
  }

  slots.push(...DELIVERY_SLOTS);
  return slots.sort((a, b) => a.priority - b.priority);
}

export function runQuestionEngine(
  ctx,
  llmExtractedFacts = {},
  llmDetectedPlatforms = [],
) {
  const prev = ctx.previousMemory;
  const domain =
    prev?.domain ?? detectDomain(`${ctx.rawIdea}\n${ctx.latestUserMessage}`, ctx.category);

  const platformSet = new Set(prev?.platforms ?? []);
  if (platformSet.size === 0) {
    for (const p of detectPlatformsInText(ctx.rawIdea)) platformSet.add(p);
  }
  const newlyAddedPlatforms = [];
  for (const p of [
    ...detectPlatformsInText(ctx.latestUserMessage),
    ...llmDetectedPlatforms,
  ]) {
    if (!platformSet.has(p)) {
      platformSet.add(p);
      if (prev !== null) {
        newlyAddedPlatforms.push(p);
      }
    }
  }
  if (platformSet.size === 0) {
    platformSet.add('website');
  }

  const platforms = Array.from(platformSet);
  const confirmedFacts = { ...(prev?.confirmedFacts ?? {}) };
  let additionalRequirements = [...(prev?.additionalRequirements ?? [])];
  let excludedFeatures = [...(prev?.excludedFeatures ?? [])];

  // Clear matching platform exclusions if the client explicitly re-adds a previously removed platform
  for (const p of newlyAddedPlatforms) {
    const label = p === 'mobile_app' ? 'mobile app' : 'website';
    excludedFeatures = excludedFeatures.filter(
      (ex) => !matchesFeatureTarget(label, ex) && !matchesFeatureTarget(ex, label),
    );
  }
  const newlyCapturedFacts = [];
  const newlyAddedFeatures = [];
  const newlyRemovedFeatures = [];
  const newlyExcludedFeatures = [];
  const newlyRemovedPlatforms = [];

  const recordFact = (key, value, allowUpdate = false) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (allowUpdate || !confirmedFacts[key]) {
      if (confirmedFacts[key] !== trimmed) {
        confirmedFacts[key] = trimmed;
        newlyCapturedFacts.push({ key, value: trimmed });
      }
    }
  };

  if (ctx.budgetHint?.trim() && !confirmedFacts.budget && looksLikeBudgetText(ctx.budgetHint)) {
    recordFact('budget', ctx.budgetHint.trim());
  }
  if (ctx.timelineHint?.trim() && !confirmedFacts.timeline && looksLikeTimelineText(ctx.timelineHint)) {
    recordFact('timeline', ctx.timelineHint.trim());
  }

  const isInitialTurn = ctx.history.length === 0;
  const latestTrimmed = ctx.latestUserMessage.trim();
  const classification = classifyClientTurn({
    text: latestTrimmed,
    lastQuestionKey: ctx.lastQuestionKey,
    isInitialTurn,
    domain,
    existingFacts: confirmedFacts,
    newlyAddedPlatforms,
  });

  if (classification.intent === 'BUDGET_UPDATE' && classification.extractedBudget) {
    recordFact('budget', classification.extractedBudget, true);
  } else if (classification.intent === 'TIMELINE_UPDATE' && classification.extractedTimeline) {
    recordFact('timeline', classification.extractedTimeline, true);
  } else if (classification.intent === 'PLATFORM_REMOVAL') {
    for (const rp of classification.removedPlatforms) {
      if (platformSet.has(rp)) {
        platformSet.delete(rp);
        newlyRemovedPlatforms.push(rp);
        if (rp === 'mobile_app') {
          delete confirmedFacts.mobilePlatforms;
          delete confirmedFacts.mobileFeatures;
        }
      }
      const label = rp === 'mobile_app' ? 'mobile app' : 'website';
      if (!excludedFeatures.some((ex) => matchesFeatureTarget(ex, label))) {
        excludedFeatures.push(label);
        newlyExcludedFeatures.push(label);
      }
    }
    if (platformSet.size === 0) {
      platformSet.add('website');
    }
  } else if (classification.intent === 'FEATURE_REJECTION') {
    const target = classification.rejectedTarget || latestTrimmed;
    const kept = [];
    for (const req of additionalRequirements) {
      if (matchesFeatureTarget(req, target)) {
        newlyRemovedFeatures.push(req);
      } else {
        kept.push(req);
      }
    }
    additionalRequirements = kept;
    if (target && !excludedFeatures.some((ex) => matchesFeatureTarget(ex, target))) {
      excludedFeatures.push(target);
      newlyExcludedFeatures.push(target);
    }
  } else if (classification.intent === 'FEATURE_ADDITION' && classification.cleanedFeature) {
    excludedFeatures = excludedFeatures.filter(
      (ex) => !matchesFeatureTarget(classification.cleanedFeature, ex),
    );
    if (!additionalRequirements.includes(classification.cleanedFeature)) {
      additionalRequirements.push(classification.cleanedFeature);
      newlyAddedFeatures.push(classification.cleanedFeature);
    }
  } else if (
    classification.intent === 'SLOT_ANSWER' &&
    ctx.lastQuestionKey &&
    latestTrimmed.length >= 2
  ) {
    const value = classification.proactiveFacts[ctx.lastQuestionKey] ?? latestTrimmed;
    recordFact(ctx.lastQuestionKey, value, true);
  }

  for (const [k, v] of Object.entries(classification.proactiveFacts)) {
    if (k === 'budget' && !looksLikeBudgetText(v)) continue;
    if (k === 'timeline' && !looksLikeTimelineText(v)) continue;
    recordFact(k, v, false);
  }
  for (const [k, v] of Object.entries(llmExtractedFacts)) {
    if (typeof v !== 'string' || !v.trim()) continue;
    if (k === 'budget' && !looksLikeBudgetText(v)) continue;
    if (k === 'timeline' && !looksLikeTimelineText(v)) continue;
    recordFact(k, v, false);
  }

  if (domain === 'ecommerce' && !confirmedFacts.targetUsers && /\b(customers?|shoppers?|store)\b/i.test(ctx.rawIdea)) {
    confirmedFacts.targetUsers = 'Online shoppers & store admin';
  }

  const finalPlatforms = Array.from(platformSet);
  const slots = getSlotCatalog(domain, finalPlatforms);
  const answeredKeys = slots.filter((s) => Boolean(confirmedFacts[s.key])).map((s) => s.key);
  const missingSlots = slots.filter((s) => !confirmedFacts[s.key]);

  const scopeAdditions = [...(prev?.scopeAdditions ?? [])];
  for (const p of newlyAddedPlatforms) {
    const label = p === 'mobile_app' ? 'Mobile App' : 'Website';
    const note = `Added ${label} scope (retained prior ${Object.keys(prev?.confirmedFacts ?? {}).length} confirmed requirements)`;
    if (!scopeAdditions.includes(note)) {
      scopeAdditions.push(note);
    }
  }
  for (const feat of newlyAddedFeatures) {
    const note = `Added feature: ${feat}`;
    if (!scopeAdditions.includes(note)) {
      scopeAdditions.push(note);
    }
  }
  for (const ex of newlyExcludedFeatures) {
    const note = `Excluded: ${ex}`;
    if (!scopeAdditions.includes(note)) {
      scopeAdditions.push(note);
    }
  }

  const clientRequestedBrief = classification.intent === 'BRIEF_REQUEST';
  const rawNextSlot =
    clientRequestedBrief || missingSlots.length === 0 ? null : missingSlots[0];

  const baseMemory = {
    domain,
    platforms: finalPlatforms,
    confirmedFacts,
    additionalRequirements,
    excludedFeatures,
    answeredKeys,
    missingKeys: missingSlots.map((s) => s.key),
    scopeAdditions,
    lastQuestionKey: rawNextSlot?.key ?? null,
  };

  const fullLearning = computeDynamicLearningState({
    history: ctx.history,
    latestUserMessage: ctx.latestUserMessage,
    memory: baseMemory,
    clientLearningProfile: ctx.clientLearningProfile,
  });

  const compactLearningState = {
    turnCount: fullLearning.turnCount,
    intelligenceScore: fullLearning.intelligenceScore,
    communicationStyle: fullLearning.communicationStyle,
    inferredPriorities: fullLearning.inferredPriorities,
    proactiveRecommendations: fullLearning.proactiveRecommendations,
    pastSessionsLearned: fullLearning.pastSessionsLearned,
  };

  const nextQuestionSlot = rawNextSlot
    ? {
        ...rawNextSlot,
        question: buildAdaptiveQuestionText({
          slot: rawNextSlot,
          memory: baseMemory,
          learningState: compactLearningState,
        }),
      }
    : null;
  const responseType = nextQuestionSlot ? 'NEXT_QUESTION' : 'PROJECT_BRIEF';

  const updatedMemory = {
    ...baseMemory,
    learningState: compactLearningState,
  };

  return {
    updatedMemory,
    responseType,
    nextQuestionSlot,
    intent: classification.intent,
    isOffScopeBriefAction: Boolean(classification.isOffScopeBriefAction),
    newlyCapturedFacts,
    newlyAddedPlatforms,
    newlyRemovedPlatforms,
    newlyAddedFeatures,
    newlyRemovedFeatures,
    newlyExcludedFeatures,
    clientRequestedBrief,
    weightedTurns: fullLearning.weightedTurns,
  };
}

export const NON_FEATURE_EXPANDING_INTENTS = new Set([
  'FEATURE_SUGGESTION',
  'IDEA_REFINEMENT',
  'FEATURE_REMOVAL',
  'FEATURE_REJECTION',
  'PLATFORM_REMOVAL',
  'QUESTION_OR_CLARIFICATION',
  'ACKNOWLEDGMENT_ONLY',
  'BUDGET_UPDATE',
  'TIMELINE_UPDATE',
  'BRIEF_REQUEST',
]);

const LOCKED_DETERMINISTIC_INTENTS = new Set([
  'INITIAL_IDEA',
  'PLATFORM_ADDITION',
  ...NON_FEATURE_EXPANDING_INTENTS,
]);

export function resolveEffectiveIntent(qe, rawLlmIntent) {
  const llmIntent =
    typeof rawLlmIntent === 'string' && rawLlmIntent.trim() ? rawLlmIntent.trim() : null;
  if (qe.isOffScopeBriefAction) {
    return 'QUESTION_OR_CLARIFICATION';
  }
  if (qe.intent && LOCKED_DETERMINISTIC_INTENTS.has(qe.intent)) {
    return qe.intent;
  }
  if (qe.intent === 'SLOT_ANSWER') {
    if (llmIntent && NON_FEATURE_EXPANDING_INTENTS.has(llmIntent)) {
      return llmIntent;
    }
    return 'SLOT_ANSWER';
  }
  if (llmIntent && NON_FEATURE_EXPANDING_INTENTS.has(llmIntent)) {
    return llmIntent;
  }
  return llmIntent ?? qe.intent ?? null;
}

/**
 * Reconciles deterministic slot state with semantic decisions from the LLM so AI understanding
 * overrides accidental regex guesses (e.g. rejections, removals, or questions).
 */
export function reconcileMemoryWithLlm({ ctx, qe, llmData }) {
  const prev = ctx.previousMemory;
  const base = qe.updatedMemory;
  if (!llmData || typeof llmData !== 'object') {
    return base;
  }

  const effectiveIntent = resolveEffectiveIntent(qe, llmData.intent);

  const confirmedFacts = { ...base.confirmedFacts };
  if (llmData.extractedFacts && typeof llmData.extractedFacts === 'object') {
    const allowedLlmFactKeys = new Set();
    if (ctx.lastQuestionKey && effectiveIntent === 'SLOT_ANSWER') {
      allowedLlmFactKeys.add(ctx.lastQuestionKey);
    }
    if (effectiveIntent === 'BUDGET_UPDATE') allowedLlmFactKeys.add('budget');
    if (effectiveIntent === 'TIMELINE_UPDATE') allowedLlmFactKeys.add('timeline');

    for (const [k, v] of Object.entries(llmData.extractedFacts)) {
      if (!allowedLlmFactKeys.has(k)) continue;
      if (typeof v !== 'string' || !v.trim()) continue;
      const val = v.trim();
      if (k === 'budget' && !looksLikeBudgetText(val)) continue;
      if (k === 'timeline' && !looksLikeTimelineText(val)) continue;
      if (k === 'paymentMethods') {
        const normalizedPayment = extractProactiveFacts(val, base.domain, {}).paymentMethods;
        confirmedFacts[k] = normalizedPayment ?? val;
        continue;
      }
      confirmedFacts[k] = val;
    }
  }

  const platformSet = new Set(base.platforms);
  const removedPlatformSet = new Set(
    Array.isArray(llmData.removedPlatforms) ? llmData.removedPlatforms : [],
  );
  const readdedPlatforms = [];
  if (Array.isArray(llmData.detectedPlatforms)) {
    for (const p of llmData.detectedPlatforms) {
      if ((p === 'website' || p === 'mobile_app') && !removedPlatformSet.has(p)) {
        if (!platformSet.has(p)) {
          readdedPlatforms.push(p);
        }
        platformSet.add(p);
      }
    }
  }
  if (Array.isArray(llmData.removedPlatforms)) {
    for (const rp of llmData.removedPlatforms) {
      platformSet.delete(rp);
      if (rp === 'mobile_app') {
        delete confirmedFacts.mobilePlatforms;
        delete confirmedFacts.mobileFeatures;
      }
    }
  }
  if (platformSet.size === 0) {
    platformSet.add('website');
  }
  const platforms = Array.from(platformSet);

  const llmAddedFeatures = Array.isArray(llmData.addedFeatures)
    ? llmData.addedFeatures
        .filter((f) => typeof f === 'string' && f.trim().length > 0)
        .map((f) => f.trim())
    : [];

  let additionalRequirements;
  if (effectiveIntent === 'FEATURE_ADDITION') {
    additionalRequirements =
      llmAddedFeatures.length > 0
        ? [...(prev?.additionalRequirements ?? [])]
        : [...base.additionalRequirements];
  } else {
    additionalRequirements = [...(prev?.additionalRequirements ?? [])];
  }

  let excludedFeatures = [...(base.excludedFeatures ?? [])];

  for (const p of readdedPlatforms) {
    const label = p === 'mobile_app' ? 'mobile app' : 'website';
    excludedFeatures = excludedFeatures.filter(
      (ex) => !matchesFeatureTarget(label, ex) && !matchesFeatureTarget(ex, label),
    );
  }

  if (Array.isArray(llmData.removedFeatures)) {
    for (const rawRem of llmData.removedFeatures) {
      if (typeof rawRem !== 'string' || !rawRem.trim()) continue;
      const rem = rawRem.trim();
      additionalRequirements = additionalRequirements.filter(
        (req) => !matchesFeatureTarget(req, rem),
      );
      if (!excludedFeatures.some((ex) => matchesFeatureTarget(ex, rem))) {
        excludedFeatures.push(rem);
      }
    }
  }

  if (effectiveIntent === 'FEATURE_ADDITION' && llmAddedFeatures.length > 0) {
    for (const feat of llmAddedFeatures) {
      excludedFeatures = excludedFeatures.filter((ex) => !matchesFeatureTarget(feat, ex));
      const alreadyCovered = additionalRequirements.some((req) => matchesFeatureTarget(req, feat));
      if (!alreadyCovered) {
        additionalRequirements.push(feat);
      }
    }
  }

  const slots = getSlotCatalog(base.domain, platforms);
  const answeredKeys = slots.filter((s) => Boolean(confirmedFacts[s.key])).map((s) => s.key);
  const missingSlots = slots.filter((s) => !confirmedFacts[s.key]);
  const nextKey =
    qe.clientRequestedBrief || effectiveIntent === 'BRIEF_REQUEST' || missingSlots.length === 0
      ? null
      : missingSlots[0].key;

  const updatedBase = {
    ...base,
    platforms,
    confirmedFacts,
    additionalRequirements,
    excludedFeatures,
    answeredKeys,
    missingKeys: missingSlots.map((s) => s.key),
    lastQuestionKey: nextKey,
  };

  const fullLearning = computeDynamicLearningState({
    history: ctx.history,
    latestUserMessage: ctx.latestUserMessage,
    memory: updatedBase,
    clientLearningProfile: ctx.clientLearningProfile,
  });

  return {
    ...updatedBase,
    learningState: {
      turnCount: fullLearning.turnCount,
      intelligenceScore: fullLearning.intelligenceScore,
      communicationStyle: fullLearning.communicationStyle,
      inferredPriorities: fullLearning.inferredPriorities,
      proactiveRecommendations: fullLearning.proactiveRecommendations,
      pastSessionsLearned: fullLearning.pastSessionsLearned,
    },
  };
}
