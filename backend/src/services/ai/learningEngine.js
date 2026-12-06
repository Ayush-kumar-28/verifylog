import { prisma } from '../../lib/prisma.js';
import { matchesFeatureTarget } from './intentClassifier.js';

const PRIORITY_SIGNALS = [
  { key: 'speed-to-launch', pattern: /\b(asap|fast|quick|urgent|mvp|\b[1-5]\s*weeks?\b)\b/i },
  {
    key: 'digital-automation',
    pattern: /\b(digital|receipt|invoice|pdf|whatsapp|sms|alert|notification|auto|email)\b/i,
  },
  { key: 'mobile-first', pattern: /\b(mobile|ios|android|phone|app)\b/i },
  { key: 'online-payments', pattern: /\b(upi|card|stripe|razorpay|payment|checkout|pay)\b/i },
  { key: 'store-operations', pattern: /\b(inventory|admin|stock|size|color|catalog|order)\b/i },
];

/**
 * Loads cross-session patterns from this client's previous VerifyLog sessions in PostgreSQL.
 */
export async function loadClientLearningProfile({
  clientUserId,
  domain,
  currentSessionId = null,
}) {
  if (!clientUserId) {
    return {
      pastSessionsCount: 0,
      preferredBudget: null,
      preferredTimeline: null,
      commonPlatforms: [],
      recurringFeatures: [],
    };
  }

  try {
    const pastSessions = await prisma.ideaSession.findMany({
      where: {
        clientUserId,
        ...(currentSessionId ? { id: { not: currentSessionId } } : {}),
        status: { not: 'ARCHIVED' },
      },
      orderBy: { updatedAt: 'desc' },
      take: 8,
      select: {
        projectMemory: true,
        structuredBrief: true,
        status: true,
      },
    });

    const platformCounts = new Map();
    const featureCounts = new Map();
    let preferredBudget = null;
    let preferredTimeline = null;

    for (const s of pastSessions) {
      const mem = s.projectMemory;
      if (!mem || typeof mem !== 'object') continue;

      if (Array.isArray(mem.platforms)) {
        for (const p of mem.platforms) {
          platformCounts.set(p, (platformCounts.get(p) ?? 0) + 1);
        }
      }
      if (mem.confirmedFacts && typeof mem.confirmedFacts === 'object') {
        if (!preferredBudget && typeof mem.confirmedFacts.budget === 'string') {
          preferredBudget = mem.confirmedFacts.budget;
        }
        if (!preferredTimeline && typeof mem.confirmedFacts.timeline === 'string') {
          preferredTimeline = mem.confirmedFacts.timeline;
        }
      }
      if (mem.domain === domain && Array.isArray(mem.additionalRequirements)) {
        for (const req of mem.additionalRequirements) {
          if (typeof req === 'string' && req.trim()) {
            featureCounts.set(req.trim(), (featureCounts.get(req.trim()) ?? 0) + 1);
          }
        }
      }
    }

    const commonPlatforms = Array.from(platformCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);

    const recurringFeatures = Array.from(featureCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k]) => k);

    return {
      pastSessionsCount: pastSessions.length,
      preferredBudget,
      preferredTimeline,
      commonPlatforms,
      recurringFeatures,
    };
  } catch (err) {
    console.warn('[LearningEngine] Could not load past client sessions:', err);
    return {
      pastSessionsCount: 0,
      preferredBudget: null,
      preferredTimeline: null,
      commonPlatforms: [],
      recurringFeatures: [],
    };
  }
}

/**
 * Dynamically weights conversation history (exponential recency decay) and builds adaptive learning state.
 */
export function computeDynamicLearningState({
  history,
  latestUserMessage,
  memory,
  clientLearningProfile,
}) {
  const userTurns = [
    ...history.filter((m) => m.role === 'USER').map((m) => m.content),
    latestUserMessage,
  ].filter(Boolean);

  const totalTurns = userTurns.length;
  const weightedTurns = userTurns.map((text, idx) => {
    const stepsBack = totalTurns - 1 - idx;
    const weight = Number((1 / (1 + stepsBack * 0.35)).toFixed(2));
    return { turn: idx + 1, weight, text };
  });

  // Weighted average words/turn to adapt to concise vs detailed English
  let weightedWordSum = 0;
  let weightSum = 0;
  const priorityScores = new Map();

  for (const item of weightedTurns) {
    const words = item.text.trim().split(/\s+/).filter(Boolean).length;
    weightedWordSum += words * item.weight;
    weightSum += item.weight;

    for (const sig of PRIORITY_SIGNALS) {
      if (sig.pattern.test(item.text)) {
        priorityScores.set(sig.key, (priorityScores.get(sig.key) ?? 0) + item.weight);
      }
    }
  }

  const avgWords = weightSum > 0 ? weightedWordSum / weightSum : 12;
  const communicationStyle =
    avgWords <= 10 ? 'concise' : avgWords <= 26 ? 'balanced' : 'detailed';

  const inferredPriorities = Array.from(priorityScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([key]) => key);

  const confirmedCount = Object.keys(memory.confirmedFacts ?? {}).length;
  const addedCount = (memory.additionalRequirements ?? []).length;
  const pastCount = clientLearningProfile?.pastSessionsCount ?? 0;

  const intelligenceScore = Math.min(
    99,
    40 + totalTurns * 7 + confirmedCount * 5 + addedCount * 4 + Math.min(12, pastCount * 3),
  );

  // Build smart proactive recommendations not yet present in current features
  const existingBlob = [
    ...Object.values(memory.confirmedFacts ?? {}),
    ...(memory.additionalRequirements ?? []),
  ]
    .join(' ')
    .toLowerCase();

  const suggestions = [];
  if (memory.domain === 'ecommerce') {
    if (!/\b(receipt|invoice|bill|pdf|digital)\b/.test(existingBlob)) {
      suggestions.push('Send automatic digital receipt & PDF invoice after online payment');
    }
    if (!/\b(whatsapp|sms|alert|notification|track)\b/.test(existingBlob)) {
      suggestions.push('Automated order tracking & WhatsApp/email status alerts');
    }
    if (!/\b(return|exchange|refund|wishlist)\b/.test(existingBlob)) {
      suggestions.push('Customer wishlist & self-serve return/exchange request flow');
    }
  } else {
    if (!/\b(notification|alert|email|whatsapp)\b/.test(existingBlob)) {
      suggestions.push('Automated email/in-app status notifications for key milestones');
    }
    if (!/\b(analytics|report|export|csv|pdf)\b/.test(existingBlob)) {
      suggestions.push('Exportable summary reports & admin activity dashboard');
    }
  }

  if (memory.platforms.includes('mobile_app') && !/\b(sync|offline|push)\b/.test(existingBlob)) {
    suggestions.push('Real-time cart & account sync between website and mobile app');
  }

  for (const pastFeature of clientLearningProfile?.recurringFeatures ?? []) {
    if (!existingBlob.includes(pastFeature.toLowerCase().slice(0, 18))) {
      suggestions.push(pastFeature);
    }
  }

  const excludedFeatures = Array.isArray(memory.excludedFeatures) ? memory.excludedFeatures : [];
  const filteredSuggestions = suggestions.filter(
    (s) => !excludedFeatures.some((ex) => matchesFeatureTarget(s, ex)),
  );

  return {
    turnCount: totalTurns,
    intelligenceScore,
    communicationStyle,
    inferredPriorities,
    proactiveRecommendations: Array.from(new Set(filteredSuggestions)).slice(0, 3),
    weightedTurns,
    pastSessionsLearned: pastCount,
  };
}

/**
 * Tailors the next question using confirmed memory and communication style so each turn feels sharper.
 */
export function buildAdaptiveQuestionText({ slot, memory, learningState }) {
  if (!slot) return null;
  const facts = memory.confirmedFacts ?? {};
  const isConcise = learningState?.communicationStyle === 'concise';

  if (slot.key === 'paymentMethods' && facts.purchaseFlow) {
    return isConcise
      ? 'For direct checkout, which payments do you want — UPI, cards, cash on delivery, or both UPI & cards?'
      : 'Since customers will buy directly from your store, which payment methods would you like to support — UPI, cards, cash on delivery, or a combination?';
  }

  if (slot.key === 'catalogScope' && facts.paymentMethods) {
    return isConcise
      ? `With ${facts.paymentMethods} enabled, do you also need size/color options, stock tracking, and an admin panel?`
      : `With ${facts.paymentMethods} set up for payments, do you also need size/color variants, inventory tracking, and an admin dashboard to manage products and orders?`;
  }

  if (slot.key === 'mobilePlatforms' && memory.platforms.includes('website')) {
    return isConcise
      ? 'For the mobile app, do you need Android, iOS, or both — sharing the same website catalog & cart?'
      : 'For the mobile app, do you want iOS, Android, or both — and should it share the same backend, user accounts, and catalog/cart as your website?';
  }

  if (slot.key === 'timeline' && learningState?.inferredPriorities?.includes('mobile-first')) {
    return 'Since this includes both web and mobile, what is your target launch timeline for the first working version (MVP)?';
  }

  return slot.question;
}
