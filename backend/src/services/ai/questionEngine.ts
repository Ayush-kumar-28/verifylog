import type {
  IdeaResponseMode,
  OrchestrationContext,
  ProjectDomain,
  ProjectMemory,
  RequirementSlot,
} from './types.js';
import { detectDomain } from './contextBuilder.js';
import {
  classifyClientTurn,
  detectPlatformsInText,
  looksLikeBudgetText,
  looksLikeTimelineText,
  type ClientTurnIntent,
} from './intentClassifier.js';

const ECOMMERCE_SLOTS: RequirementSlot[] = [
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

const GENERAL_PRODUCT_SLOTS: RequirementSlot[] = [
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

const MOBILE_ADDON_SLOTS: RequirementSlot[] = [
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

const DELIVERY_SLOTS: RequirementSlot[] = [
  {
    key: 'timeline',
    label: 'Target Timeline',
    priority: 40,
    question: 'What is your target launch timeline for the first working version (MVP)?',
    quickReplies: ['4 to 6 weeks.', '6 to 8 weeks.', '2 to 3 months.'],
  },
  {
    key: 'budget',
    label: 'Estimated Budget',
    priority: 50,
    question: 'What budget range are you targeting for v1 so I can size the milestones realistically?',
    quickReplies: ['$2,000 - $5,000', '$5,000 - $10,000', '$10,000+'],
  },
];

function getSlotCatalog(domain: ProjectDomain, platforms: string[]): RequirementSlot[] {
  const slots: RequirementSlot[] = [];

  if (domain === 'ecommerce') {
    slots.push(...ECOMMERCE_SLOTS);
    slots.push(GENERAL_PRODUCT_SLOTS[0]); // targetUsers if not yet known
  } else {
    slots.push(...GENERAL_PRODUCT_SLOTS);
  }

  if (platforms.includes('mobile_app')) {
    slots.push(...MOBILE_ADDON_SLOTS);
  }

  slots.push(...DELIVERY_SLOTS);
  return slots.sort((a, b) => a.priority - b.priority);
}

export interface QuestionEngineOutput {
  updatedMemory: ProjectMemory;
  responseType: IdeaResponseMode;
  nextQuestionSlot: RequirementSlot | null;
  intent: ClientTurnIntent;
  newlyCapturedFacts: Array<{ key: string; value: string }>;
  newlyAddedPlatforms: string[];
  newlyAddedFeatures: string[];
  clientRequestedBrief: boolean;
}

export function runQuestionEngine(
  ctx: OrchestrationContext,
  llmExtractedFacts: Record<string, string> = {},
  llmDetectedPlatforms: string[] = [],
): QuestionEngineOutput {
  const prev = ctx.previousMemory;
  const domain: ProjectDomain =
    prev?.domain ?? detectDomain(`${ctx.rawIdea}\n${ctx.latestUserMessage}`, ctx.category);

  // Preserve all existing platforms and add any newly requested ones (e.g. website + mobile_app)
  const platformSet = new Set<string>(prev?.platforms ?? []);
  if (platformSet.size === 0) {
    for (const p of detectPlatformsInText(ctx.rawIdea)) platformSet.add(p);
  }
  const newlyAddedPlatforms: string[] = [];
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
  const confirmedFacts: Record<string, string> = { ...(prev?.confirmedFacts ?? {}) };
  const additionalRequirements: string[] = [...(prev?.additionalRequirements ?? [])];
  const newlyCapturedFacts: Array<{ key: string; value: string }> = [];
  const newlyAddedFeatures: string[] = [];

  const recordFact = (key: string, value: string, allowUpdate = false) => {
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
  } else if (classification.intent === 'FEATURE_ADDITION' && classification.cleanedFeature) {
    if (!additionalRequirements.includes(classification.cleanedFeature)) {
      additionalRequirements.push(classification.cleanedFeature);
      newlyAddedFeatures.push(classification.cleanedFeature);
    }
  } else if (
    classification.intent === 'SLOT_ANSWER' &&
    ctx.lastQuestionKey &&
    latestTrimmed.length >= 2
  ) {
    const value =
      classification.proactiveFacts[ctx.lastQuestionKey] ?? latestTrimmed;
    recordFact(ctx.lastQuestionKey, value, true);
  }

  // Merge any proactive extractions & LLM-extracted facts without overwriting confirmed keys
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

  // For ecommerce initial turn, default targetUsers implicitly if store customers are obvious,
  // but still ask purchaseFlow first!
  if (domain === 'ecommerce' && !confirmedFacts.targetUsers && /\b(customers?|shoppers?|store)\b/i.test(ctx.rawIdea)) {
    confirmedFacts.targetUsers = 'Online shoppers & store admin';
  }

  const slots = getSlotCatalog(domain, platforms);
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

  const clientRequestedBrief = classification.intent === 'BRIEF_REQUEST';
  const nextQuestionSlot =
    clientRequestedBrief || missingSlots.length === 0 ? null : missingSlots[0];
  const responseType: IdeaResponseMode = nextQuestionSlot ? 'NEXT_QUESTION' : 'PROJECT_BRIEF';

  const updatedMemory: ProjectMemory = {
    domain,
    platforms,
    confirmedFacts,
    additionalRequirements,
    answeredKeys,
    missingKeys: missingSlots.map((s) => s.key),
    scopeAdditions,
    lastQuestionKey: nextQuestionSlot?.key ?? null,
  };

  return {
    updatedMemory,
    responseType,
    nextQuestionSlot,
    intent: classification.intent,
    newlyCapturedFacts,
    newlyAddedPlatforms,
    newlyAddedFeatures,
    clientRequestedBrief,
  };
}

export function getSlotLabel(key: string): string {
  const all = [...ECOMMERCE_SLOTS, ...GENERAL_PRODUCT_SLOTS, ...MOBILE_ADDON_SLOTS, ...DELIVERY_SLOTS];
  return all.find((s) => s.key === key)?.label ?? key;
}
