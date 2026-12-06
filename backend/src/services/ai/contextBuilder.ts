import type {
  ClientContext,
  IdeaChatTurn,
  KnowledgeTemplate,
  OrchestrationContext,
  ProjectDomain,
  ProjectMemory,
  StructuredIdeaBrief,
} from './types.js';
import { looksLikeBudgetText, looksLikeTimelineText } from './intentClassifier.js';

const DOMAIN_TEMPLATES: KnowledgeTemplate[] = [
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

export function detectDomain(text: string, category?: string | null): ProjectDomain {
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
export async function retrieveKnowledgeTemplates(
  queryText: string,
  domain: ProjectDomain,
): Promise<KnowledgeTemplate[]> {
  const exact = DOMAIN_TEMPLATES.filter((t) => t.domain === domain);
  if (exact.length > 0) return exact;

  const lower = queryText.toLowerCase();
  const keywordMatch = DOMAIN_TEMPLATES.find((t) =>
    t.recommendedFeatures.some((f) => lower.includes(f.split(' ')[0].toLowerCase())),
  );
  return keywordMatch ? [keywordMatch] : [DOMAIN_TEMPLATES[1]];
}

function normalizeMemory(raw: unknown): ProjectMemory | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const toArr = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim().length > 0) : [];

  const additionalRequirements = toArr(obj.additionalRequirements);
  const confirmedFacts: Record<string, string> = {};
  if (obj.confirmedFacts && typeof obj.confirmedFacts === 'object') {
    for (const [k, v] of Object.entries(obj.confirmedFacts as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        const val = v.trim();
        // Repair previously misclassified feature additions stored in budget/timeline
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
    domain: (typeof obj.domain === 'string' ? obj.domain : 'general') as ProjectDomain,
    platforms: toArr(obj.platforms),
    confirmedFacts,
    additionalRequirements,
    answeredKeys: toArr(obj.answeredKeys).filter((k) => Boolean(confirmedFacts[k])),
    missingKeys: toArr(obj.missingKeys),
    scopeAdditions: toArr(obj.scopeAdditions),
    lastQuestionKey: typeof obj.lastQuestionKey === 'string' ? obj.lastQuestionKey : null,
  };
}

export async function buildOrchestrationContext(params: {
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
}): Promise<OrchestrationContext> {
  const previousMemory = normalizeMemory(params.previousMemoryRaw);
  const allText = [
    params.rawIdea,
    ...params.history.map((h) => h.content),
    params.latestUserMessage,
  ].join('\n');
  const domain = previousMemory?.domain ?? detectDomain(allText, params.category);
  const templates = await retrieveKnowledgeTemplates(allText, domain);

  return {
    title: params.title,
    rawIdea: params.rawIdea,
    category: params.category ?? null,
    budgetHint: params.budgetHint ?? null,
    timelineHint: params.timelineHint ?? null,
    client: params.client,
    history: params.history,
    latestUserMessage: params.latestUserMessage,
    previousMemory,
    previousBrief: (params.previousBriefRaw as StructuredIdeaBrief | null) ?? null,
    lastQuestionKey: params.lastQuestionKey ?? previousMemory?.lastQuestionKey ?? null,
    templates,
  };
}
