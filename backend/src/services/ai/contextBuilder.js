import { looksLikeBudgetText, looksLikeTimelineText } from './intentClassifier.js';
import { loadClientLearningProfile } from './learningEngine.js';

const DOMAIN_TEMPLATES = [
  {
    id: 'tpl-ecommerce-v1',
    domain: 'ecommerce',
    title: 'Direct-to-Consumer Online Storefront',
    recommendedFeatures: [
      'Product catalog with categories, variants (size/color), and search',
      'Shopping cart, checkout flow, and order confirmation',
      'Payment gateway integration and order status tracking',
      'Admin panel for inventory, pricing, and fulfillment management',
    ],
    recommendedSkills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'Payment Integration'],
  },
  {
    id: 'tpl-saas-v1',
    domain: 'saas',
    title: 'Multi-Tenant SaaS Web Application',
    recommendedFeatures: [
      'Role-based authentication and workspace onboarding',
      'Core workflow dashboard and reporting views',
      'Subscription billing and team management',
      'Audit logs and exportable analytics',
    ],
    recommendedSkills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'REST API Design'],
  },
  {
    id: 'tpl-ai-v1',
    domain: 'ai',
    title: 'AI-Assisted Workflow & Automation Product',
    recommendedFeatures: [
      'Interactive AI assistant with structured output validation',
      'Persistent conversation history and state memory',
      'Human-in-the-loop review & approval workflow',
    ],
    recommendedSkills: ['TypeScript', 'Node.js', 'LLM Integration', 'Prompt Engineering', 'PostgreSQL'],
  },
  {
    id: 'tpl-marketplace-v1',
    domain: 'marketplace',
    title: 'Two-Sided Verified Marketplace',
    recommendedFeatures: [
      'Separate buyer and provider onboarding & profiles',
      'Search, filtering, and matching workflow',
      'Booking/order flow with milestone escrow and notifications',
    ],
    recommendedSkills: ['React', 'Node.js', 'PostgreSQL', 'Stripe / Escrow', 'UI/UX Design'],
  },
];

export function detectDomain(text, category) {
  const combined = `${category ?? ''} ${text}`.toLowerCase();
  if (
    /\b(shop|shopping|store|ecommerce|e-commerce|clothing|apparel|fashion|retail|cart|checkout|products?|catalog)\b/.test(
      combined,
    )
  ) {
    return 'ecommerce';
  }
  if (/\b(marketplace|two-sided|buyers?|sellers?|vendors?|freelancers?|bookings?)\b/.test(combined)) {
    return 'marketplace';
  }
  if (/\b(ai|llm|chatbot|gpt|gemini|automation|triage|agent)\b/.test(combined)) {
    return 'ai';
  }
  if (/\b(internal|warehouse|inventory|erp|ops|backoffice)\b/.test(combined)) {
    return 'internal_tool';
  }
  if (/\b(saas|portal|platform|dashboard|crm|subscription)\b/.test(combined)) {
    return 'saas';
  }
  return 'general';
}

/**
 * Retrieval hook designed for future pgvector semantic search over project templates and scoping knowledge.
 */
export async function retrieveKnowledgeTemplates(queryText, domain) {
  const exact = DOMAIN_TEMPLATES.filter((t) => t.domain === domain);
  if (exact.length > 0) return exact;

  const lower = queryText.toLowerCase();
  const keywordMatch = DOMAIN_TEMPLATES.find((t) =>
    t.recommendedFeatures.some((f) => lower.includes(f.split(' ')[0].toLowerCase())),
  );
  return keywordMatch ? [keywordMatch] : [DOMAIN_TEMPLATES[1]];
}

function normalizeMemory(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const toArr = (v) =>
    Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim().length > 0) : [];

  const additionalRequirements = toArr(raw.additionalRequirements);
  const excludedFeatures = toArr(raw.excludedFeatures);
  const confirmedFacts = {};
  if (raw.confirmedFacts && typeof raw.confirmedFacts === 'object') {
    for (const [k, v] of Object.entries(raw.confirmedFacts)) {
      if (typeof v === 'string' && v.trim()) {
        const val = v.trim();
        if (k === 'budget' && !looksLikeBudgetText(val)) {
          if (!additionalRequirements.includes(val)) additionalRequirements.push(val);
          continue;
        }
        if (k === 'timeline' && !looksLikeTimelineText(val)) {
          if (!additionalRequirements.includes(val)) additionalRequirements.push(val);
          continue;
        }
        confirmedFacts[k] = val;
      }
    }
  }

  return {
    domain: typeof raw.domain === 'string' ? raw.domain : 'general',
    platforms: toArr(raw.platforms),
    confirmedFacts,
    additionalRequirements,
    excludedFeatures,
    answeredKeys: toArr(raw.answeredKeys).filter((k) => Boolean(confirmedFacts[k])),
    missingKeys: toArr(raw.missingKeys),
    scopeAdditions: toArr(raw.scopeAdditions),
    lastQuestionKey: typeof raw.lastQuestionKey === 'string' ? raw.lastQuestionKey : null,
    learningState:
      raw.learningState && typeof raw.learningState === 'object' ? raw.learningState : null,
  };
}

export async function buildOrchestrationContext({
  sessionId = null,
  clientUserId = null,
  sessionStatus = null,
  title,
  rawIdea,
  category,
  budgetHint,
  timelineHint,
  client,
  history,
  latestUserMessage,
  previousMemoryRaw,
  previousBriefRaw,
  lastQuestionKey,
}) {
  const previousMemory = normalizeMemory(previousMemoryRaw);
  const allText = [
    rawIdea,
    ...history.map((h) => h.content),
    latestUserMessage,
  ].join('\n');
  const domain = previousMemory?.domain ?? detectDomain(allText, category);
  const [templates, clientLearningProfile] = await Promise.all([
    retrieveKnowledgeTemplates(allText, domain),
    loadClientLearningProfile({
      clientUserId,
      domain,
      currentSessionId: sessionId,
    }),
  ]);

  return {
    sessionStatus,
    title,
    rawIdea,
    category: category ?? null,
    budgetHint: budgetHint ?? null,
    timelineHint: timelineHint ?? null,
    client,
    history,
    latestUserMessage,
    previousMemory,
    previousBrief: previousBriefRaw ?? null,
    lastQuestionKey: lastQuestionKey ?? previousMemory?.lastQuestionKey ?? null,
    templates,
    clientLearningProfile,
  };
}
