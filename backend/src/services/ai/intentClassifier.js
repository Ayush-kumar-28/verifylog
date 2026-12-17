const GREETING_OR_ACK_REGEX =
  /^(?:hi|hello|hey|ok|okay|k|kk|thanks|thank\s*you|thx|cool|great|good|nice|awesome|perfect|yes|yep|yeah|no|nope|done|fine|alright|sure|got\s+it|understood|noted|makes\s+sense|sounds\s+good|looks\s+good)[.!?\s]*$/i;

const PURE_GREETING_OR_THANKS_REGEX =
  /^(?:hi|hello|hey|thanks|thank\s*you|thx|looks\s+good|sounds\s+good)[.!?\s]*$/i;

const REJECTION_OR_REMOVAL_REGEX =
  /\b(don'?t\s+(?:need|want|include|add)|do\s+not\s+(?:need|want|include|add)|dont\s+(?:need|want|include|add)|no\s+need(?:\s+for)?|not\s+(?:needed|required|necessary|wanted)|no\s+thanks|skip(?:\s+(?:this|that|it))?|exclude|remove|drop|delete|without|leave\s+out|omit|cancel)\b/i;

const EXPLICIT_REMOVAL_VERB_REGEX = /\b(remove|exclude|drop|delete|leave\s+out|omit)\b/i;

const LEADING_NO_TARGET_REGEX = /^(?:no|nah|nope)\b[\s,.-]+(.+)$/i;

const QUESTION_START_REGEX =
  /^(?:(?:please\s+)?(?:explain|tell\s+me|clarify|help\s+me\s+understand)|what|why|how|when|where|who|which|can|could|would|should|is|are|do|does|will)\b/i;

const DIRECT_QUESTION_TO_AI_REGEX =
  /^(?:(?:please\s+)?(?:explain|tell\s+me|clarify|help\s+me\s+understand)|what|why|how|when|where|who|which|can\s+you|could\s+you|would\s+you|should\s+i|should\s+we)\b/i;

const EXPLICIT_ADD_CONFIRMATION_PREFIX_REGEX =
  /^(?:(?:yes|yeah|yep|ok|okay|sure|please)[,.\s]+)?(?:add:|(?:add|include|enable|integrate)\s+(?:the\s+)?(?:suggested|recommended|above|first|second|third|all|these|those|this|that)\b)/i;

const SUGGESTION_REQUEST_REGEX =
  /\b(suggest(?:ions?)?|recommend(?:ations?)?|propose|brainstorm|any\s+(?:more\s+)?(?:suggestions?|recommendations?|ideas?|extra\s+features?|other\s+features?)|what\s+(?:else|other|more|additional)\s+(?:features?|options?|things?|capabilities?)|which\s+(?:other\s+)?features?|what\s+(?:can|could|should|would)\s+(?:we|i|you)\s+(?:add|include|suggest|recommend|build\s+next)|give\s+(?:me\s+)?(?:some\s+)?(?:feature\s+)?(?:suggestions?|recommendations?|ideas?)|show\s+(?:me\s+)?(?:some\s+)?(?:feature\s+)?(?:suggestions?|recommendations?|ideas?)|ideas?\s+(?:for|to\s+add)|(?:want|need|looking\s+for|add|include|share|list|tell\s+me)\s+(?:some\s+|a\s+few\s+)?(?:other|more|extra|additional|popular|common|standard|similar)\s+features?|add\s+(?:some|a\s+few)\s+features?|features?\s+(?:which\s+are\s+|that\s+are\s+)?(?:provided|available|offered|common|popular|used)\s+(?:on|in)\s+other\s+(?:platforms?|sites?|websites?|apps?)|other\s+(?:platforms?|sites?|websites?|apps?)\s+(?:provide|offer|have|support))\b/i;

const OFF_SCOPE_BRIEF_ACTION_REGEX =
  /\b(?:(?:export|download|print|save(?:\s+as)?|email|send|share|generate)\s+(?:the\s+|this\s+|my\s+)?(?:project\s+)?(?:brief|blueprint|summary|plan)(?:\s+(?:as\s+)?(?:a\s+)?(?:pdf|doc|docx|word|markdown|file))?|(?:export|download|print|generate|save)\s+(?:a\s+|the\s+)?pdf(?:\s+(?:of|for)\s+(?:the\s+)?brief)?|(?:post|publish|submit)\s+(?:this\s+)?(?:project|job)|(?:find|hire|match|invite)\s+(?:a\s+|the\s+)?freelancers?|(?:create|generate|draft)\s+(?:a\s+|the\s+)?contract)\b/i;

const IDEA_REFINEMENT_REGEX =
  /\b(?:(?:refine|polish|sharpen|strengthen|improve|review|critique|tighten|clarify)\s+(?:my\s+|this\s+|the\s+)?(?:idea|project|brief|scope|concept|summary|problem\s+statement|plan)|make\s+(?:my\s+|this\s+|the\s+)?(?:idea|project|brief|scope)\s+(?:better|clearer|stronger|sharper)|what(?:'s|\s+is)\s+missing\s+(?:in|from)\s+(?:my\s+|this\s+|the\s+)?(?:idea|project|brief|scope))\b/i;

const FEATURE_DOMAIN_NOUN_REGEX =
  /(?:sms|email|whatsapp|otp|pdf|digital(?:\s+(?:receipt|invoice|bill|download))?|receipt|invoice|push\s+notification|notification|alert|coupon|discount|promo\s*code|wishlist|review|rating|tracking|refund|return|chat|analytics|dashboard|report|export|booking|calendar|subscription|loyalty|dark\s+mode|search|filter|login|auth)/i;

const FEATURE_START_OR_CUE_REGEX = new RegExp(
  [
    '^(?:(?:yes|yeah|yep|ok|okay|sure|please)[,.\\s]+)?add:\\s*\\S+',
    '\\b(?:one\\s+more(?:\\s+thing)?|(?:want|would\\s+like)\\s+(?:to\\s+)?(?:add|include|enable)|also\\s+(?:add|need|want|include|enable)|please\\s+(?:add|include|enable)|another\\s+(?:thing|feature|option)|new\\s+feature|additionally)\\b',
    '\\b(?:add|include|enable|integrate)\\s+(?:a\\s+|an\\s+|the\\s+|new\\s+|more\\s+|support\\s+for\\s+)?(?!(?:me|you|us|it|this|that|them|there|here|details?|info(?:rmation)?|context|clarification|explanation|notes?|(?:some|more|other|extra|additional|a\\s+few|new)?\\s*features?|suggestions?|recommendations?|ideas?|options?)\\b)[a-z0-9][a-z0-9\\s&-]{2,}',
    `\\b(?:i\\s+|we\\s+)?need\\s+(?:to\\s+(?:add|include|enable|support|send|generate|track)\\b|(?:a\\s+|an\\s+|support\\s+for\\s+)?${FEATURE_DOMAIN_NOUN_REGEX.source})`,
    '\\bafter\\s+(?:online\\s+)?pay(?:ment)?\\s+(?:customer|user|buyer|client)s?\\s+(?:get|gets|receive|receives|can|should)\\b',
    `\\b(?:customer|user|buyer|shopper)s?\\s+(?:get|gets|receive|receives|can|should)\\s+(?:also\\s+)?(?:get|receive|track|download|apply|send)\\s+(?:a\\s+|an\\s+|the\\s+|their\\s+)?${FEATURE_DOMAIN_NOUN_REGEX.source}`,
    '\\bsend\\s+(?:sms|email|whatsapp|otp|bill|receipt|invoice|notification|alert)s?\\b',
  ].join('|'),
  'i',
);

const WEBSITE_REGEX = /\b(web|website|web\s*app|portal|browser|online\s+shop|online\s+store|saas)\b/;
const MOBILE_REGEX = /\b(mobile\s*app|ios|android|phone\s*app|apk|play\s*store|app\s*store|react\s*native|flutter|app\s+too)\b/;

const NEGATED_WEBSITE_REGEX =
  /\b(?:no|not|without|don'?t\s+(?:need|want)|do\s+not\s+(?:need|want)|dont\s+(?:need|want)|remove|drop|exclude|skip)\s+(?:a\s+|an\s+|the\s+)?(?:web|website|web\s*app|portal)\b/i;
const NEGATED_MOBILE_REGEX =
  /\b(?:no|not|without|don'?t\s+(?:need|want)|do\s+not\s+(?:need|want)|dont\s+(?:need|want)|remove|drop|exclude|skip)\s+(?:a\s+|an\s+|the\s+)?(?:mobile\s*app|ios|android|phone\s*app|app)\b/i;

const MATCH_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'your',
  'our',
  'have',
  'need',
  'want',
  'dont',
  'not',
  'support',
  'feature',
  'features',
  'option',
  'options',
  'system',
  'workflow',
  'module',
  'tool',
  'app',
  'web',
  'website',
  'user',
  'users',
  'admin',
]);

export function extractMeaningfulTokens(text) {
  if (typeof text !== 'string') return [];
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !MATCH_STOPWORDS.has(t)),
    ),
  );
}

export function matchesFeatureTarget(candidateText, targetText) {
  if (typeof candidateText !== 'string' || typeof targetText !== 'string') return false;
  const candidateNorm = candidateText.toLowerCase().trim();
  const targetNorm = targetText.toLowerCase().trim();
  if (!candidateNorm || !targetNorm) return false;
  if (candidateNorm.includes(targetNorm) || targetNorm.includes(candidateNorm)) {
    return true;
  }

  const targetTokens = extractMeaningfulTokens(targetNorm);
  if (targetTokens.length === 0) return false;
  const candidateTokens = new Set(extractMeaningfulTokens(candidateNorm));
  const overlapCount = targetTokens.filter((t) => candidateTokens.has(t)).length;

  if (targetTokens.length === 1) {
    return overlapCount === 1;
  }
  return overlapCount >= 1 && (/\b(and|or|&|\/)\b/.test(targetNorm) || overlapCount >= 2);
}

export function detectPlatformsInText(text) {
  const lower = text.toLowerCase();
  const detected = [];
  if (WEBSITE_REGEX.test(lower) && !NEGATED_WEBSITE_REGEX.test(lower)) {
    detected.push('website');
  }
  if (MOBILE_REGEX.test(lower) && !NEGATED_MOBILE_REGEX.test(lower)) {
    detected.push('mobile_app');
  }
  return detected;
}

export function detectRemovedPlatformsInText(text) {
  const lower = text.toLowerCase();
  const removed = [];
  if (NEGATED_WEBSITE_REGEX.test(lower)) {
    removed.push('website');
  }
  if (NEGATED_MOBILE_REGEX.test(lower)) {
    removed.push('mobile_app');
  }
  return removed;
}

export function isRejectionOrRemoval(text, lastQuestionKey = null) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (EXPLICIT_REMOVAL_VERB_REGEX.test(trimmed)) return true;
  if (detectRemovedPlatformsInText(trimmed).length > 0) return true;

  // Preserve valid negative slot answers like "No online payments needed in v1."
  if (lastQuestionKey && !['budget', 'timeline'].includes(lastQuestionKey)) {
    return false;
  }

  if (REJECTION_OR_REMOVAL_REGEX.test(trimmed)) return true;
  if (lastQuestionKey === null && LEADING_NO_TARGET_REGEX.test(trimmed)) return true;
  return false;
}

export function cleanRejectedTarget(text) {
  const stripped = text
    .trim()
    .replace(/^(?:no|nah|nope|actually|sorry|hey)[,.\s]+/i, '')
    .replace(/^(?:i|we)\s+/i, '')
    .replace(
      /^(?:don'?t|do\s+not|dont)\s+(?:need|want|include|add)\s+(?:any\s+|the\s+|a\s+|an\s+|that\s+|this\s+)?/i,
      '',
    )
    .replace(
      /^(?:no\s+need(?:\s+for)?|not\s+(?:needed|required|necessary|wanted)|skip|exclude|remove|drop|delete|without|leave\s+out|omit|cancel)\s+(?:any\s+|the\s+|a\s+|an\s+|that\s+|this\s+)?/i,
      '',
    )
    .replace(/^(?:the|a|an|any)\s+/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
  return stripped.length >= 2 ? stripped : text.trim();
}

export function isOffScopeBriefAction(text) {
  if (typeof text !== 'string') return false;
  return OFF_SCOPE_BRIEF_ACTION_REGEX.test(text.trim());
}

export function isFeatureSuggestionRequest(text) {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (isRejectionOrRemoval(trimmed, null)) return false;
  if (EXPLICIT_ADD_CONFIRMATION_PREFIX_REGEX.test(trimmed)) return false;
  return SUGGESTION_REQUEST_REGEX.test(trimmed);
}

export function isIdeaRefinementRequest(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed || isRejectionOrRemoval(trimmed, null) || isOffScopeBriefAction(trimmed)) {
    return false;
  }
  return IDEA_REFINEMENT_REGEX.test(trimmed);
}

export function isExplicitFeatureAddition(text) {
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) return false;
  if (isRejectionOrRemoval(trimmed, null)) return false;
  if (isFeatureSuggestionRequest(trimmed)) return false;
  if (isOffScopeBriefAction(trimmed)) return false;
  if (isIdeaRefinementRequest(trimmed)) return false;
  if (
    (trimmed.endsWith('?') || QUESTION_START_REGEX.test(trimmed)) &&
    !EXPLICIT_ADD_CONFIRMATION_PREFIX_REGEX.test(trimmed)
  ) {
    return false;
  }
  return FEATURE_START_OR_CUE_REGEX.test(trimmed.toLowerCase());
}

export function looksLikeBudgetText(text) {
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

export function looksLikeTimelineText(text) {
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

export function cleanFeatureSentence(text) {
  const stripped = text
    .replace(/^(?:okay|ok|alright|and|also|plus|btw|by the way|listen|sir|please)[,\s]+/i, '')
    .replace(
      /^(?:one\s+more\s+thing(?:\s+(?:i|we)\s+(?:want|would\s+like)\s+to\s+add)?|(?:i|we)\s+(?:want|would\s+like)\s+(?:to\s+)?(?:add|include|enable)|also\s+(?:add|need|want|include|enable)|please\s+(?:add|include|enable)|another\s+(?:thing|feature|requirement)(?:\s+is)?|additionally|add:|(?:i|we)\s+need|need|add|include|enable)[,:\s-]*/i,
      '',
    )
    .trim();
  const finalText = stripped.length >= 4 ? stripped : text.trim();
  return finalText.charAt(0).toUpperCase() + finalText.slice(1);
}

export function extractProactiveFacts(text, domain, existingFacts) {
  const lower = text.toLowerCase();
  const discovered = {};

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
    const methods = [];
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

  const featureAddition = isExplicitFeatureAddition(text);
  const explicitTimelineCue = /\b(timeline|deadline|launch|deliver(?:y|ed)?\s+in)\b/i.test(lower);
  const timelineMatch = text.match(
    /\b(\d+\s*(?:to|-)?\s*\d*\s*(?:week|weeks|month|months|day|days))\b/i,
  );
  if (
    timelineMatch &&
    (!featureAddition || explicitTimelineCue) &&
    (!existingFacts.timeline || /\b(change|update|make|timeline|deadline)\b/i.test(lower))
  ) {
    discovered.timeline = timelineMatch[1].trim();
  }

  const explicitBudgetCue = /\b(budget|cost|price|usd|inr|eur|rs|rupees?|dollars?)\b|[$₹€£]/i.test(lower);
  const budgetMatch = text.match(
    /([$₹€£]\s*[\d,]+(?:\s*(?:-|to)\s*[$₹€£]?\s*[\d,]+)?|\b\d+\s*(?:k|lakh|lakhs)\b(?:\s*(?:-|to)\s*\d+\s*(?:k|lakh|lakhs))?|\b\d{3,6}\s*(?:usd|inr|eur|rs|rupees?|dollars?)\b)/i,
  );
  const bareBudgetRangeMatch =
    !budgetMatch && /\bbudget\b/i.test(lower)
      ? text.match(/\b(\d[\d,]*(?:\s*(?:-|to)\s*\d[\d,]*)?)\b/)
      : null;

  if (
    (budgetMatch || bareBudgetRangeMatch) &&
    (!featureAddition || explicitBudgetCue) &&
    (budgetMatch ? !/^\d+\s*k\b/i.test(budgetMatch[1].trim()) || explicitBudgetCue : true) &&
    (!existingFacts.budget || /\b(change|update|make|set|revise|budget)\b/i.test(lower))
  ) {
    if (budgetMatch) {
      discovered.budget = budgetMatch[1].trim();
    } else if (bareBudgetRangeMatch) {
      const rawNum = bareBudgetRangeMatch[1].trim();
      discovered.budget = /^\d[\d,]*$/.test(rawNum)
        ? `$${Number(rawNum.replace(/,/g, '')).toLocaleString('en-US')}`
        : rawNum;
    }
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

export function classifyClientTurn({
  text,
  lastQuestionKey,
  isInitialTurn,
  domain,
  existingFacts,
  newlyAddedPlatforms,
}) {
  const trimmed = text.trim();
  const lower = trimmed.toLowerCase();
  const proactiveFacts = extractProactiveFacts(trimmed, domain, existingFacts);
  const removedPlatforms = detectRemovedPlatformsInText(trimmed);

  const baseResult = {
    detectedPlatforms: newlyAddedPlatforms,
    removedPlatforms,
    proactiveFacts,
    cleanedFeature: null,
    rejectedTarget: null,
    extractedBudget: null,
    extractedTimeline: null,
  };

  if (isInitialTurn) {
    return {
      ...baseResult,
      intent: 'INITIAL_IDEA',
      extractedBudget: proactiveFacts.budget ?? null,
      extractedTimeline: proactiveFacts.timeline ?? null,
    };
  }

  if (
    /\b(generate\s+brief|show\s+brief|finalize\s+brief|ready\s+for\s+brief|create\s+brief|make\s+brief)\b/i.test(
      lower,
    )
  ) {
    return {
      ...baseResult,
      intent: 'BRIEF_REQUEST',
    };
  }

  const isPurePlatformAddition =
    newlyAddedPlatforms.length > 0 &&
    !isRejectionOrRemoval(trimmed, lastQuestionKey) &&
    trimmed.split(/\s+/).length <= 12 &&
    /\b(add|also|plus|want|include|need)\b/i.test(lower);

  if (isPurePlatformAddition) {
    return {
      ...baseResult,
      intent: 'PLATFORM_ADDITION',
    };
  }

  const explicitBudgetChange =
    /\b(change|update|make|set|revise)\b.*\bbudget\b|\bbudget\b.*\b(is|to|around|under)\b/i.test(
      lower,
    );
  if (
    (explicitBudgetChange && looksLikeBudgetText(trimmed)) ||
    (lastQuestionKey === 'budget' && looksLikeBudgetText(trimmed))
  ) {
    const fallbackBudget =
      trimmed
        .replace(/^(?:change|update|make|set|revise)\s+(?:the\s+|my\s+)?budget\s*(?:to|as|around)?\s*/i, '')
        .trim() || trimmed;
    return {
      ...baseResult,
      intent: 'BUDGET_UPDATE',
      extractedBudget: proactiveFacts.budget ?? fallbackBudget,
    };
  }

  const explicitTimelineChange =
    /\b(change|update|make|set|revise)\b.*\b(timeline|deadline|time)\b|\b(timeline|launch)\b.*\b(\d+|week|month|asap)\b/i.test(
      lower,
    );
  if (
    (explicitTimelineChange && looksLikeTimelineText(trimmed)) ||
    (lastQuestionKey === 'timeline' && looksLikeTimelineText(trimmed))
  ) {
    const fallbackTimeline = /\basap\b/i.test(lower)
      ? 'ASAP'
      : trimmed
          .replace(/^(?:change|update|make|set|revise)\s+(?:the\s+)?(?:timeline|deadline|time)\s+(?:to|as)?\s*/i, '')
          .trim() || trimmed;
    return {
      ...baseResult,
      intent: 'TIMELINE_UPDATE',
      extractedTimeline: proactiveFacts.timeline ?? fallbackTimeline,
    };
  }

  if (
    PURE_GREETING_OR_THANKS_REGEX.test(trimmed) ||
    (GREETING_OR_ACK_REGEX.test(trimmed) && !lastQuestionKey)
  ) {
    return {
      ...baseResult,
      intent: 'ACKNOWLEDGMENT_ONLY',
    };
  }

  if (removedPlatforms.length > 0 && isRejectionOrRemoval(trimmed, lastQuestionKey)) {
    return {
      ...baseResult,
      intent: 'PLATFORM_REMOVAL',
      rejectedTarget: cleanRejectedTarget(trimmed),
    };
  }

  if (isRejectionOrRemoval(trimmed, lastQuestionKey)) {
    return {
      ...baseResult,
      intent: 'FEATURE_REJECTION',
      rejectedTarget: cleanRejectedTarget(trimmed),
    };
  }

  if (isOffScopeBriefAction(trimmed)) {
    return {
      ...baseResult,
      intent: 'QUESTION_OR_CLARIFICATION',
      isOffScopeBriefAction: true,
    };
  }

  if (isFeatureSuggestionRequest(trimmed)) {
    return {
      ...baseResult,
      intent: 'FEATURE_SUGGESTION',
    };
  }

  if (isIdeaRefinementRequest(trimmed)) {
    return {
      ...baseResult,
      intent: 'IDEA_REFINEMENT',
    };
  }

  if (
    !EXPLICIT_ADD_CONFIRMATION_PREFIX_REGEX.test(trimmed) &&
    (DIRECT_QUESTION_TO_AI_REGEX.test(trimmed) ||
      ((trimmed.endsWith('?') || QUESTION_START_REGEX.test(trimmed)) &&
        !(lastQuestionKey === 'budget' && looksLikeBudgetText(trimmed)) &&
        !(lastQuestionKey === 'timeline' && looksLikeTimelineText(trimmed))))
  ) {
    return {
      ...baseResult,
      intent: 'QUESTION_OR_CLARIFICATION',
    };
  }

  const invalidForActiveDeliverySlot =
    (lastQuestionKey === 'budget' && !looksLikeBudgetText(trimmed)) ||
    (lastQuestionKey === 'timeline' && !looksLikeTimelineText(trimmed));

  if (isExplicitFeatureAddition(trimmed)) {
    return {
      ...baseResult,
      intent: 'FEATURE_ADDITION',
      cleanedFeature: cleanFeatureSentence(trimmed),
    };
  }

  if (lastQuestionKey === null || invalidForActiveDeliverySlot) {
    return {
      ...baseResult,
      intent: 'QUESTION_OR_CLARIFICATION',
    };
  }

  return {
    ...baseResult,
    intent: 'SLOT_ANSWER',
    extractedBudget: proactiveFacts.budget ?? null,
    extractedTimeline: proactiveFacts.timeline ?? null,
  };
}
