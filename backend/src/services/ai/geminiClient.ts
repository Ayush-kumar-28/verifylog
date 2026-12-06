import { env } from '../../config/env.js';
import type { QuestionEngineOutput } from './questionEngine.js';
import type {
  IdeaMilestoneDraft,
  OrchestrationContext,
  ProjectMemory,
  StructuredIdeaBrief,
} from './types.js';

export interface LlmProposal {
  assistantReply: string;
  suggestedQuestions: string[];
  structuredBrief: StructuredIdeaBrief;
  extractedFacts: Record<string, string>;
  detectedPlatforms: string[];
  provider: string;
}

const GEMINI_SYSTEM_PROMPT = `You are VerifyLog AI Idea Explainer — a calm, structured product scoping assistant.

You work inside a stateful orchestration loop:
- You receive Context (conversation history, client profile, knowledge templates) and Project Memory (confirmedFacts, platforms, answeredKeys, missingKeys).
- Clients may write in simple, informal, or shorthand English (e.g., "after payment customer receive digital", "need sms alert", "change budget 5000", "direct buy"). Always understand the underlying intent accurately without requiring formal grammar.
- NEVER re-ask a question whose key is already in confirmedFacts.
- If the client adds a new feature or platform at ANY stage — including after the brief, budget, and timeline are finalized — classify it properly: place new features in coreFeatures (NOT in budget/timeline), update budget/timeline ONLY when they actually mention budget/timeline, and RETAIN all prior confirmedFacts.
- When responseType is "NEXT_QUESTION", acknowledge the client's previous answer concisely in 1 sentence, then ask ONLY the single targetQuestion provided by the Question Engine.
- When responseType is "PROJECT_BRIEF", summarize the complete scoped plan and invite the client to review, correct, or approve the brief.

Respond ONLY with valid JSON matching this schema:
{
  "assistantReply": "Conversational response acknowledging saved details and asking the single next question (or presenting the brief).",
  "suggestedQuestions": ["Short quick-reply option 1", "Short quick-reply option 2"],
  "extractedFacts": { "optionalSlotKey": "concise fact extracted from latest message" },
  "detectedPlatforms": ["website", "mobile_app"],
  "structuredBrief": {
    "projectTitle": "Project title",
    "summary": "2-3 sentence summary reflecting all confirmed platforms & facts",
    "problemStatement": "Clear problem statement",
    "platforms": ["website"],
    "targetUsers": ["Persona 1", "Persona 2"],
    "coreFeatures": ["Feature 1", "Feature 2"],
    "recommendedSkills": ["Skill 1", "Skill 2"],
    "suggestedMilestones": [
      {
        "title": "Milestone 1: ...",
        "deliverables": ["Deliverable 1"],
        "acceptanceCriteria": ["Verifiable check 1"],
        "estimatedDuration": "1 - 2 weeks"
      }
    ],
    "estimatedBudgetRange": "$X - $Y",
    "estimatedTimeline": "X - Y weeks",
    "openQuestions": ["Remaining missing question"],
    "clarityScore": 75
  }
}`;

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  try {
    return JSON.parse(candidate.slice(first, last + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function buildDeterministicBrief(
  ctx: OrchestrationContext,
  memory: ProjectMemory,
): StructuredIdeaBrief {
  const facts = memory.confirmedFacts;
  const hasWeb = memory.platforms.includes('website');
  const hasMobile = memory.platforms.includes('mobile_app');
  const domain = memory.domain;

  const features = new Set<string>();
  if (domain === 'ecommerce') {
    features.add('Storefront product catalog with search, categories, and product details');
    if (facts.purchaseFlow?.toLowerCase().includes('browse')) {
      features.add('Store inquiry & product interest contact workflow');
    } else {
      features.add('Shopping cart, direct online checkout, and order confirmation');
    }
    if (facts.paymentMethods) {
      features.add(`Integrated payments: ${facts.paymentMethods}`);
    }
    if (facts.catalogScope) {
      features.add(`Catalog & operations: ${facts.catalogScope}`);
    }
  } else {
    for (const tpl of ctx.templates) {
      for (const f of tpl.recommendedFeatures) features.add(f);
    }
    if (facts.coreWorkflow) features.add(`Primary workflow: ${facts.coreWorkflow}`);
    if (facts.monetization) features.add(`Payments / monetization: ${facts.monetization}`);
  }

  if (hasWeb) {
    features.add('Responsive web application with role-based access');
  }
  if (hasMobile) {
    features.add(
      facts.mobilePlatforms
        ? `Mobile app (${facts.mobilePlatforms}) synced with shared API & user accounts`
        : 'Mobile application synced with shared backend API and catalog',
    );
    if (facts.mobileFeatures) {
      features.add(`Mobile capabilities: ${facts.mobileFeatures}`);
    }
  }
  for (const extraReq of memory.additionalRequirements) {
    features.add(extraReq);
  }

  const skills = new Set<string>(['TypeScript', 'React', 'Node.js', 'PostgreSQL']);
  for (const tpl of ctx.templates) {
    for (const s of tpl.recommendedSkills) skills.add(s);
  }
  if (hasMobile) {
    skills.add('React Native / Flutter');
    skills.add('Mobile UI/UX');
  }
  if (facts.paymentMethods || facts.monetization) {
    skills.add('Payment Gateway & Webhooks');
  }

  const targetUsers: string[] = [];
  if (facts.targetUsers) {
    targetUsers.push(facts.targetUsers);
  } else if (domain === 'ecommerce') {
    targetUsers.push('Online Customers / Shoppers', 'Store Owner & Operations Admin');
  } else {
    targetUsers.push('End Users / Customers', 'Platform Admin');
  }

  const milestones: IdeaMilestoneDraft[] = [
    {
      title: 'Milestone 1: UX Flows, Database Schema & Authentication',
      deliverables: [
        'Clickable wireframes & database schema for core entities',
        'Authentication, user roles, and admin access foundation',
      ],
      acceptanceCriteria: [
        'Client signs off on UI wireframes for all scoped platforms',
        'Auth & role permissions pass automated integration tests',
      ],
      estimatedDuration: '1 - 2 weeks',
    },
    {
      title: hasWeb
        ? 'Milestone 2: Core Website Workflows & Payment Integration'
        : 'Milestone 2: Core Product Engine & Workflows',
      deliverables: Array.from(features).slice(0, 4),
      acceptanceCriteria: [
        facts.paymentMethods
          ? `Sandbox transactions verified for ${facts.paymentMethods}`
          : 'Core end-to-end user journey verified in staging',
        'Admin CRUD & data persistence verified with zero critical defects',
      ],
      estimatedDuration: '2 - 3 weeks',
    },
  ];

  if (hasMobile) {
    milestones.push({
      title: 'Milestone 3: Mobile App Client & Shared Backend Sync',
      deliverables: [
        facts.mobilePlatforms
          ? `${facts.mobilePlatforms} app connected to shared API`
          : 'Cross-platform mobile app connected to shared API',
        facts.mobileFeatures || 'Push notifications & mobile order/activity sync',
      ],
      acceptanceCriteria: [
        'Cart, user session, and catalog stay synced in real time between web and mobile',
        'TestFlight / Android APK build verified on physical or emulated devices',
      ],
      estimatedDuration: '2 - 3 weeks',
    });
  }

  milestones.push({
    title: `Milestone ${milestones.length + 1}: QA Verification, Audit Logs & Launch`,
    deliverables: [
      'End-to-end verification suite & security checks',
      'Production deployment & handover documentation',
    ],
    acceptanceCriteria: [
      'All milestone acceptance tests pass cleanly',
      'Client approves live staging walkthrough prior to release',
    ],
    estimatedDuration: '1 week',
  });

  const totalSlots = Math.max(1, memory.answeredKeys.length + memory.missingKeys.length);
  const clarityScore = Math.min(
    98,
    Math.max(28, Math.round(25 + (memory.answeredKeys.length / totalSlots) * 70)),
  );

  const platformSummary = memory.platforms
    .map((p) => (p === 'mobile_app' ? 'Mobile App' : 'Website'))
    .join(' + ');

  const confirmedSummaryParts = Object.values(facts).slice(0, 4);
  const summary = `${ctx.title} (${platformSummary}) — ${ctx.rawIdea.slice(0, 160)}${ctx.rawIdea.length > 160 ? '...' : ''}${
    confirmedSummaryParts.length > 0
      ? ` Confirmed scope includes: ${confirmedSummaryParts.join('; ')}.`
      : ''
  }`;

  const openQuestions =
    memory.missingKeys.length > 0
      ? memory.missingKeys.map((k) => `Pending clarification: ${k}`)
      : [];

  return {
    projectTitle: ctx.previousBrief?.projectTitle || ctx.title,
    summary,
    problemStatement:
      ctx.previousBrief?.problemStatement ||
      `Build a reliable ${platformSummary.toLowerCase()} solution for: ${ctx.rawIdea.trim().slice(0, 200)}`,
    platforms: memory.platforms,
    targetUsers,
    coreFeatures: Array.from(features).slice(0, 10),
    recommendedSkills: Array.from(skills).slice(0, 7),
    suggestedMilestones: milestones,
    estimatedBudgetRange:
      facts.budget ||
      ctx.budgetHint ||
      ctx.client.preferredBudgetRange ||
      (hasMobile ? '$5,000 - $12,000' : '$3,000 - $7,500'),
    estimatedTimeline:
      facts.timeline || ctx.timelineHint || (hasMobile ? '7 - 10 weeks' : '5 - 7 weeks'),
    openQuestions,
    clarityScore,
  };
}

function buildLocalConversationalReply(
  ctx: OrchestrationContext,
  qe: QuestionEngineOutput,
): LlmProposal {
  const brief = buildDeterministicBrief(ctx, qe.updatedMemory);
  const isInitialTurn = ctx.history.length === 0;

  let acknowledgment = '';
  if (isInitialTurn) {
    acknowledgment = 'Great! I can help you plan that.';
  } else if (qe.newlyAddedPlatforms.length > 0) {
    const addedLabels = qe.newlyAddedPlatforms
      .map((p) => (p === 'mobile_app' ? 'mobile app' : 'website'))
      .join(' and ');
    const retainedCount = Object.keys(ctx.previousMemory?.confirmedFacts ?? {}).length;
    acknowledgment = `Got it — I've added the ${addedLabels} to your scope while keeping all ${retainedCount} existing requirement${retainedCount === 1 ? '' : 's'} intact.`;
  } else if (qe.intent === 'BUDGET_UPDATE' && qe.newlyCapturedFacts.length > 0) {
    const latestFact = qe.newlyCapturedFacts[qe.newlyCapturedFacts.length - 1];
    acknowledgment = `Got it — I've updated your estimated budget to "${latestFact.value}" while keeping all features and platforms intact.`;
  } else if (qe.intent === 'TIMELINE_UPDATE' && qe.newlyCapturedFacts.length > 0) {
    const latestFact = qe.newlyCapturedFacts[qe.newlyCapturedFacts.length - 1];
    acknowledgment = `Got it — I've updated your target timeline to "${latestFact.value}" while keeping all features and platforms intact.`;
  } else if (qe.newlyAddedFeatures.length > 0) {
    const latestFeature = qe.newlyAddedFeatures[qe.newlyAddedFeatures.length - 1];
    acknowledgment = `Got it — I've added "${latestFeature}" to your Core Features (without changing your finalized budget or timeline).`;
  } else if (qe.newlyCapturedFacts.length > 0) {
    const latestFact = qe.newlyCapturedFacts[qe.newlyCapturedFacts.length - 1];
    acknowledgment = `Understood — I've saved "${latestFact.value}".`;
  } else {
    acknowledgment = 'Got it, I have noted that.';
  }

  let assistantReply = acknowledgment;
  let suggestedQuestions: string[] = [];

  if (qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot) {
    assistantReply = `${acknowledgment} ${qe.nextQuestionSlot.question}`;
    suggestedQuestions = qe.nextQuestionSlot.quickReplies;
  } else {
    assistantReply = [
      `${acknowledgment} Your **Project Brief** is now ready on the right (${brief.clarityScore}% clarity).`,
      `It covers ${qe.updatedMemory.platforms.map((p) => (p === 'mobile_app' ? 'Mobile App' : 'Website')).join(' + ')}, ${brief.suggestedMilestones.length} verifiable milestones, and an estimated ${brief.estimatedTimeline} timeline.`,
      `You can **Approve Brief** when you're happy with it, or tell me any changes or new features (like adding a mobile app or extra integrations) anytime.`,
    ].join('\n\n');
    suggestedQuestions = [
      'Also add a mobile app.',
      'Adjust the timeline or budget estimate.',
    ];
  }

  return {
    assistantReply,
    suggestedQuestions,
    structuredBrief: brief,
    extractedFacts: {},
    detectedPlatforms: qe.updatedMemory.platforms,
    provider: 'verifylog-scoper',
  };
}

async function callGeminiApi(promptPayload: string): Promise<Record<string, unknown> | null> {
  if (!env.geminiApiKey) return null;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: promptPayload }] }],
      generationConfig: {
        temperature: 0.35,
        responseMimeType: 'application/json',
      },
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    throw new Error(`Gemini API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return extractJsonObject(data.candidates?.[0]?.content?.parts?.[0]?.text ?? '');
}

async function callOpenAiApi(promptPayload: string): Promise<Record<string, unknown> | null> {
  if (!env.openaiApiKey) return null;
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: env.openaiModel,
      temperature: 0.35,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: GEMINI_SYSTEM_PROMPT },
        { role: 'user', content: promptPayload },
      ],
    }),
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    throw new Error(`OpenAI API HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return extractJsonObject(data.choices?.[0]?.message?.content ?? '');
}

export async function invokeGeminiScoper(
  ctx: OrchestrationContext,
  qe: QuestionEngineOutput,
): Promise<{ rawLlm: Record<string, unknown> | null; fallback: LlmProposal; provider: string }> {
  const fallback = buildLocalConversationalReply(ctx, qe);

  if (!env.geminiApiKey && !env.openaiApiKey) {
    return { rawLlm: null, fallback, provider: 'verifylog-scoper' };
  }

  const promptPayload = JSON.stringify(
    {
      clientContext: ctx.client,
      ideaTitle: ctx.title,
      initialIdea: ctx.rawIdea,
      responseType: qe.responseType,
      targetQuestion: qe.nextQuestionSlot
        ? {
            key: qe.nextQuestionSlot.key,
            label: qe.nextQuestionSlot.label,
            question: qe.nextQuestionSlot.question,
            quickReplies: qe.nextQuestionSlot.quickReplies,
          }
        : null,
      projectMemory: qe.updatedMemory,
      newlyCapturedFacts: qe.newlyCapturedFacts,
      newlyAddedPlatforms: qe.newlyAddedPlatforms,
      knowledgeTemplates: ctx.templates,
      conversationHistory: ctx.history.slice(-14),
      latestClientMessage: ctx.latestUserMessage,
    },
    null,
    2,
  );

  try {
    if (env.geminiApiKey) {
      const rawLlm = await callGeminiApi(promptPayload);
      if (rawLlm) {
        return { rawLlm, fallback, provider: `gemini:${env.geminiModel}` };
      }
    }
    if (env.openaiApiKey) {
      const rawLlm = await callOpenAiApi(promptPayload);
      if (rawLlm) {
        return { rawLlm, fallback, provider: `openai:${env.openaiModel}` };
      }
    }
  } catch (err) {
    console.warn('[GeminiClient] External LLM failed, falling back to verifylog-scoper:', err);
  }

  return { rawLlm: null, fallback, provider: 'verifylog-scoper' };
}
