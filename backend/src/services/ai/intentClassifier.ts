import type { ProjectDomain } from './types.js';

export type ClientTurnIntent =
  | 'INITIAL_IDEA'
  | 'BRIEF_REQUEST'
  | 'PLATFORM_ADDITION'
  | 'BUDGET_UPDATE'
  | 'TIMELINE_UPDATE'
  | 'FEATURE_ADDITION'
  | 'SLOT_ANSWER'
  | 'ACKNOWLEDGMENT_ONLY';

export interface ClassifiedClientTurn {
  intent: ClientTurnIntent;
  detectedPlatforms: string[];
  proactiveFacts: Record<string, string>;
  cleanedFeature: string | null;
  extractedBudget: string | null;
  extractedTimeline: string | null;
}

const GREETING_OR_ACK_REGEX =
  /^(?:ok|okay|k|kk|thanks|thank\s*you|thx|cool|great|good|nice|awesome|perfect|yes|yep|yeah|no|nope|done|fine|alright)[.!?\s]*$/i;

const FEATURE_START_OR_CUE_REGEX =
  /\b(one\s+more(\s+thing)?|want\s+(to\s+)?add|would\s+like\s+(to\s+)?add|also\s+add|also\s+need|also\s+want|i\s+need|need\s+(one|a|an|to)|add\s+(a|an|new|more|this)?|another\s+(thing|feature|option)|new\s+feature|additionally|after\s+(online\s+)?pay(ment)?|customer\s+(get|gets|receive|receives|can|should)|user\s+(get|gets|receive|receives|can|should)|send\s+(sms|email|whatsapp|otp|bill|receipt|invoice)|pdf|receipt|invoice|digital|whatsapp|sms|otp|notification|alert|coupon|discount|wishlist|review|rating|tracking|refund|return)\b/i;

export function detectPlatformsInText(text: string): string[] {
  const lower = text.toLowerCase();
  const detected: string[] = [];
  if (/\b(web|website|web\s*app|portal|browser|online\s+shop|online\s+store|saas)\b/.test(lower)) {
    detected.push('website');
  }
  if (/\b(mobile\s*app|ios|android|phone\s*app|apk|play\s*store|app\s*store|react\s*native|flutter|app\s+too)\b/.test(lower)) {
    detected.push('mobile_app');
  }
  return detected;
}

export function isExplicitFeatureAddition(text: string): boolean {
  return FEATURE_START_OR_CUE_REGEX.test(text.toLowerCase());
}

export function looksLikeBudgetText(text: string): boolean {
  const lower = text.toLowerCase();
  const hasMoneyOrNumber =
    /[$₹€£]|\b\d+\s*(k|lakh|lakhs|cr|crore|usd|inr|eur|rs|rupees?|dollars?)?\b/i.test(lower);
  const hasBudgetDeferral =
    /\b(budget\s*(is|around|under|flexible|open|low|small|medium|high)|flexible|not\s+sure|tbd|no\s+fixed|undecided|depends|free)\b/i.test(
      lower,
    );

  if (
    isExplicitFeatureAddition(text) &&
    !/[$₹€£]|\b(budget|cost|price)\b|\b\d+\s*(k|lakh|usd|inr|eur|rs|dollars?|rupees?)\b/i.test(lower)
  ) {
    return false;
  }
  return hasMoneyOrNumber || hasBudgetDeferral;
}

export function looksLikeTimelineText(text: string): boolean {
  const lower = text.toLowerCase();
  const hasDuration =
    /\b(\d+\s*(?:to|-)?\s*\d*\s*(?:week|weeks|month|months|day|days|year|years)|asap|urgent|soon|immediately|flexible|not\s+sure|tbd|no\s+rush|open)\b/i.test(
      lower,
    );
  if (
    isExplicitFeatureAddition(text) &&
    !/\b\d+\s*(week|weeks|month|months|day|days)\b|\btimeline|deadline|launch\b/i.test(lower)
  ) {
    return false;
  }
  return hasDuration;
}

export function cleanFeatureSentence(text: string): string {
  const stripped = text
    .replace(/^(?:okay|ok|alright|and|also|plus|btw|by the way|listen|sir)[,\s]+/i, '')
    .replace(
      /^(?:one\s+more\s+thing(?:\s+i\s+(?:want|would\s+like)\s+to\s+add)?|i\s+(?:want|would\s+like)\s+(?:to\s+)?add|also\s+(?:add|need|want)|another\s+(?:thing|feature|requirement)(?:\s+is)?|additionally|i\s+need|need)[,:\s-]*/i,
      '',
    )
    .trim();
  const finalText = stripped.length >= 4 ? stripped : text.trim();
  return finalText.charAt(0).toUpperCase() + finalText.slice(1);
}

export function extractProactiveFacts(
  text: string,
  domain: ProjectDomain,
  existingFacts: Record<string, string>,
): Record<string, string> {
  const lower = text.toLowerCase();
  const discovered: Record<string, string> = {};

  if (!existingFacts.purchaseFlow && domain === 'ecommerce') {
    if (
      /\b(purchase\s+directly|buy\s+directly|direct\s+buy|buy\s+online|customer\s+buy|checkout|cart|add\s+to\s+cart|direct\s+purchase|online\s+pay)\b/.test(
        lower,
      )
    ) {
      discovered.purchaseFlow = 'Customers purchase products directly online';
    } else if (
      /\b(browse\s+only|only\s+browse|only\s+see|just\s+see|just\s+look|contact\s+(the\s+)?store|inquiry\s+only|catalog\s+only|no\s+buy)\b/.test(
        lower,
      )
    ) {
      discovered.purchaseFlow = 'Browse-only catalog with store contact inquiry';
    }
  }

  if (
    !existingFacts.paymentMethods &&
    /\b(upi|gpay|google\s*pay|phonepe|paytm|card|cards|credit\s*card|debit\s*card|cod|cash\s+on\s+delivery|cash\s+delivery|cash|stripe|razorpay|paypal)\b/.test(
      lower,
    )
  ) {
    const methods: string[] = [];
    if (/\b(upi|gpay|google\s*pay|phonepe|paytm)\b/.test(lower)) methods.push('UPI');
    if (/\bcards?|credit|debit\b/.test(lower)) methods.push('Cards');
    if (/\bcod|cash\s+on\s+delivery|cash\s+delivery|\bcash\b/.test(lower)) {
      methods.push('Cash on Delivery');
    }
    if (/\bstripe\b/.test(lower)) methods.push('Stripe');
    if (/\brazorpay\b/.test(lower)) methods.push('Razorpay');
    if (/\bpaypal\b/.test(lower)) methods.push('PayPal');
    if (methods.length > 0) {
      discovered.paymentMethods = methods.join(', ');
    }
  }

  const timelineMatch = text.match(
    /\b(\d+\s*(?:to|-)?\s*\d*\s*(?:week|weeks|month|months|day|days))\b/i,
  );
  if (timelineMatch && (!existingFacts.timeline || /\b(change|update|make|timeline|deadline)\b/i.test(lower))) {
    discovered.timeline = timelineMatch[1].trim();
  }

  const budgetMatch = text.match(
    /([$₹€£]\s*[\d,]+(?:\s*(?:-|to)\s*[$₹€£]?\s*[\d,]+)?|\b\d+\s*(?:k|lakh|lakhs)\b(?:\s*(?:-|to)\s*\d+\s*(?:k|lakh|lakhs))?|\b\d{3,6}\s*(?:usd|inr|eur|rs|rupees?|dollars?)\b)/i,
  );
  if (budgetMatch && (!existingFacts.budget || /\b(change|update|make|budget)\b/i.test(lower))) {
    discovered.budget = budgetMatch[1].trim();
  }

  if (!existingFacts.mobilePlatforms && /\b(ios|android|iphone|both)\b/i.test(lower)) {
    const hasIos = /\b(ios|iphone)\b/i.test(lower);
    const hasAndroid = /\bandroid\b/i.test(lower);
    if ((hasIos && hasAndroid) || /\bboth\b/i.test(lower)) {
      discovered.mobilePlatforms = 'Both iOS and Android';
    } else if (hasIos) {
      discovered.mobilePlatforms = 'iOS';
    } else if (hasAndroid) {
      discovered.mobilePlatforms = 'Android';
    }
  }

  return discovered;
}

export function classifyClientTurn(params: {
  text: string;
  lastQuestionKey: string | null;
  isInitialTurn: boolean;
  domain: ProjectDomain;
  existingFacts: Record<string, string>;
  newlyAddedPlatforms: string[];
}): ClassifiedClientTurn {
  const trimmed = params.text.trim();
  const lower = trimmed.toLowerCase();
  const proactiveFacts = extractProactiveFacts(trimmed, params.domain, params.existingFacts);

  if (params.isInitialTurn) {
    return {
      intent: 'INITIAL_IDEA',
      detectedPlatforms: params.newlyAddedPlatforms,
      proactiveFacts,
      cleanedFeature: null,
      extractedBudget: proactiveFacts.budget ?? null,
      extractedTimeline: proactiveFacts.timeline ?? null,
    };
  }

  if (/\b(generate\s+brief|show\s+brief|finalize\s+brief|ready\s+for\s+brief|create\s+brief|make\s+brief)\b/i.test(lower)) {
    return {
      intent: 'BRIEF_REQUEST',
      detectedPlatforms: params.newlyAddedPlatforms,
      proactiveFacts,
      cleanedFeature: null,
      extractedBudget: null,
      extractedTimeline: null,
    };
  }

  const isPurePlatformAddition =
    params.newlyAddedPlatforms.length > 0 &&
    trimmed.split(/\s+/).length <= 12 &&
    /\b(add|also|plus|want|include|need)\b/i.test(lower);

  if (isPurePlatformAddition) {
    return {
      intent: 'PLATFORM_ADDITION',
      detectedPlatforms: params.newlyAddedPlatforms,
      proactiveFacts,
      cleanedFeature: null,
      extractedBudget: null,
      extractedTimeline: null,
    };
  }

  // Explicit post-finalization or mid-chat budget / timeline updates
  const explicitBudgetChange =
    /\b(change|update|make|set|revise)\b.*\bbudget\b|\bbudget\b.*\b(is|to|around|under)\b/i.test(lower);
  if (
    (explicitBudgetChange && looksLikeBudgetText(trimmed)) ||
    (params.lastQuestionKey === 'budget' && looksLikeBudgetText(trimmed))
  ) {
    return {
      intent: 'BUDGET_UPDATE',
      detectedPlatforms: params.newlyAddedPlatforms,
      proactiveFacts,
      cleanedFeature: null,
      extractedBudget: proactiveFacts.budget ?? trimmed,
      extractedTimeline: null,
    };
  }

  const explicitTimelineChange =
    /\b(change|update|make|set|revise)\b.*\b(timeline|deadline|time)\b|\b(timeline|launch)\b.*\b(\d+|week|month|asap)\b/i.test(
      lower,
    );
  if (
    (explicitTimelineChange && looksLikeTimelineText(trimmed)) ||
    (params.lastQuestionKey === 'timeline' && looksLikeTimelineText(trimmed))
  ) {
    return {
      intent: 'TIMELINE_UPDATE',
      detectedPlatforms: params.newlyAddedPlatforms,
      proactiveFacts,
      cleanedFeature: null,
      extractedBudget: null,
      extractedTimeline: proactiveFacts.timeline ?? trimmed,
    };
  }

  if (GREETING_OR_ACK_REGEX.test(trimmed) && !params.lastQuestionKey) {
    return {
      intent: 'ACKNOWLEDGMENT_ONLY',
      detectedPlatforms: params.newlyAddedPlatforms,
      proactiveFacts,
      cleanedFeature: null,
      extractedBudget: null,
      extractedTimeline: null,
    };
  }

  // Feature addition check:
  // 1) Explicit or informal feature-addition cue ("one more thing", "need sms", "customer receive digital", etc.)
  // 2) Active slot is budget/timeline and message wasn't a valid budget/timeline answer
  // 3) Brief is already finalized (lastQuestionKey === null) and message is a substantive request
  const invalidForActiveDeliverySlot =
    (params.lastQuestionKey === 'budget' && !looksLikeBudgetText(trimmed)) ||
    (params.lastQuestionKey === 'timeline' && !looksLikeTimelineText(trimmed));

  const postBriefSubstantiveMessage =
    params.lastQuestionKey === null && trimmed.length >= 4 && !GREETING_OR_ACK_REGEX.test(trimmed);

  if (
    isExplicitFeatureAddition(trimmed) ||
    invalidForActiveDeliverySlot ||
    postBriefSubstantiveMessage
  ) {
    return {
      intent: 'FEATURE_ADDITION',
      detectedPlatforms: params.newlyAddedPlatforms,
      proactiveFacts,
      cleanedFeature: cleanFeatureSentence(trimmed),
      extractedBudget: null,
      extractedTimeline: null,
    };
  }

  return {
    intent: 'SLOT_ANSWER',
    detectedPlatforms: params.newlyAddedPlatforms,
    proactiveFacts,
    cleanedFeature: null,
    extractedBudget: proactiveFacts.budget ?? null,
    extractedTimeline: proactiveFacts.timeline ?? null,
  };
}
