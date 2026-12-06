import { env } from '../../config/env.js';
import { matchesFeatureTarget } from './intentClassifier.js';

const GEMINI_SYSTEM_PROMPT = `You are VerifyLog AI Idea Explainer — a calm, structured product scoping assistant.

You work inside a stateful orchestration loop:
- You receive Context (weighted conversation history, client profile, past client learning profile, knowledge templates) and Project Memory (confirmedFacts, platforms, additionalRequirements, excludedFeatures, answeredKeys, missingKeys, learningState).
- Adapt to the client's communicationStyle ("concise", "balanced", or "detailed") and prioritize their weighted recent priorities (inferredPriorities) so every response gets sharper and more helpful across turns.
- Clients may write in simple, informal, or shorthand English (e.g., "after payment customer receive digital", "need sms alert", "change budget 5000", "direct buy", "no i dont need email and chat support"). Always understand the true underlying intent accurately without requiring formal grammar.
- NEVER re-ask a question whose key is already in confirmedFacts.
- CRITICAL — Distinguish intent accurately:
  1. FEATURE_ADDITION: Only when the client asks to ADD or INCLUDE a new capability. Put concise feature names in "addedFeatures" and in coreFeatures (NOT in budget/timeline).
  2. FEATURE_REMOVAL: When the client declines, rejects, skips, or asks to remove a feature or suggestion (e.g. "no i dont need email and chat support", "remove analytics", "skip notifications"). Set "intent": "FEATURE_REMOVAL", put the declined topic(s) in "removedFeatures", leave "addedFeatures": [], REMOVE matching items from coreFeatures, and NEVER add the negative sentence itself as a feature.
  3. PLATFORM_ADDITION / PLATFORM_REMOVAL: When adding or removing website/mobile_app.
  4. BUDGET_UPDATE / TIMELINE_UPDATE: Only when they specify or change budget or timeline.
  5. QUESTION_OR_CLARIFICATION: When the client asks a question about the brief, milestones, or cost — answer clearly in assistantReply without adding or removing features.
  6. SLOT_ANSWER / ACKNOWLEDGMENT_ONLY / BRIEF_REQUEST: For direct answers, simple confirmations ("ok", "thanks"), or requests to show the brief.
- Retain all prior confirmedFacts and non-excluded features unless the client explicitly removes or revises them.
- CRITICAL — Always keep summary and problemStatement fresh: Whenever the client adds features, removes/excludes features, changes platforms, or clarifies/updates requirements (including after the brief is ready), REWRITE both structuredBrief.summary and structuredBrief.problemStatement so they reflect the latest complete scope, added capabilities, and exclusions — never copy stale previous text unchanged.
- When responseType is "NEXT_QUESTION", acknowledge the client's previous answer concisely in 1 sentence, then ask ONLY the single targetQuestion provided by the Question Engine.
- When responseType is "PROJECT_BRIEF", summarize or confirm the scoped plan and invite the client to review, adjust, or approve the brief. Do not include "Also add a mobile app." in suggestedQuestions (the UI already shows a dedicated mobile app button).
- Always generate complete verifiable suggestedMilestones covering every active platform (if both website and mobile_app are present, include at least 4 milestones: Foundation/Auth, Core Web, Mobile App & Sync, and QA/Launch).

Respond ONLY with valid JSON matching this schema:
{
  "assistantReply": "Conversational response acknowledging saved/excluded details and asking the single next question (or presenting/updating the brief).",
  "intent": "SLOT_ANSWER | FEATURE_ADDITION | FEATURE_REMOVAL | PLATFORM_ADDITION | PLATFORM_REMOVAL | BUDGET_UPDATE | TIMELINE_UPDATE | QUESTION_OR_CLARIFICATION | ACKNOWLEDGMENT_ONLY | BRIEF_REQUEST",
  "suggestedQuestions": ["Short quick-reply option 1", "Short quick-reply option 2"],
  "extractedFacts": { "optionalSlotKey": "concise fact extracted from latest message" },
  "addedFeatures": ["Concise new feature added in this turn (if any)"],
  "removedFeatures": ["Feature or topic declined/removed in this turn (if any)"],
  "detectedPlatforms": ["website", "mobile_app"],
  "removedPlatforms": [],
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

function extractJsonObject(raw) {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first === -1 || last <= first) return null;
  try {
    return JSON.parse(candidate.slice(first, last + 1));
  } catch {
    return null;
  }
}

export function buildDeterministicBrief(ctx, memory) {
  const facts = memory.confirmedFacts;
  const hasWeb = memory.platforms.includes('website');
  const hasMobile = memory.platforms.includes('mobile_app');
  const domain = memory.domain;

  const features = new Set();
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
  const excluded = Array.isArray(memory.excludedFeatures) ? memory.excludedFeatures : [];
  const isExcluded = (item) => excluded.some((ex) => matchesFeatureTarget(item, ex));

  for (const extraReq of memory.additionalRequirements) {
    if (!isExcluded(extraReq)) {
      features.add(extraReq);
    }
  }

  const filteredFeatures = Array.from(features).filter((f) => !isExcluded(f));

  const skills = new Set(['TypeScript', 'React', 'Node.js', 'PostgreSQL']);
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

  const targetUsers = [];
  if (facts.targetUsers) {
    targetUsers.push(facts.targetUsers);
  } else if (domain === 'ecommerce') {
    targetUsers.push('Online Customers / Shoppers', 'Store Owner & Operations Admin');
  } else {
    targetUsers.push('End Users / Customers', 'Platform Admin');
  }

  const milestones = [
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
      deliverables: Array.from(
        new Set([
          ...filteredFeatures.slice(0, 4),
          ...memory.additionalRequirements.filter((r) => !isExcluded(r)),
        ]),
      ).slice(0, 8),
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

  const confirmedSummaryParts = Object.values(facts).filter(Boolean);
  const activeAddedFeatures = memory.additionalRequirements.filter((r) => !isExcluded(r));
  const summaryParts = [
    `${ctx.title} (${platformSummary}) — ${ctx.rawIdea.slice(0, 160)}${ctx.rawIdea.length > 160 ? '...' : ''}`,
  ];
  if (confirmedSummaryParts.length > 0) {
    summaryParts.push(`Confirmed scope: ${confirmedSummaryParts.join('; ')}.`);
  }
  if (activeAddedFeatures.length > 0) {
    summaryParts.push(`Added features: ${activeAddedFeatures.join('; ')}.`);
  }
  if (excluded.length > 0) {
    summaryParts.push(`Excluded: ${excluded.join(', ')}.`);
  }
  const summary = summaryParts.join(' ');

  const problemFocus = [
    facts.coreWorkflow || facts.purchaseFlow,
    facts.targetUsers ? `for ${facts.targetUsers}` : null,
    facts.paymentMethods || facts.monetization
      ? `with ${facts.paymentMethods || facts.monetization}`
      : null,
  ]
    .filter(Boolean)
    .join(' ');
  const problemAdditions =
    activeAddedFeatures.length > 0
      ? ` Key required capabilities include ${activeAddedFeatures.join(', ')}.`
      : '';
  const problemExclusions =
    excluded.length > 0 ? ` Explicitly out of scope: ${excluded.join(', ')}.` : '';
  const problemStatement = `Build a reliable ${platformSummary.toLowerCase()} solution for "${ctx.rawIdea.trim().slice(0, 180)}"${
    problemFocus ? ` supporting ${problemFocus}` : ''
  }.${problemAdditions}${problemExclusions}`;

  const openQuestions =
    memory.missingKeys.length > 0
      ? memory.missingKeys.map((k) => `Pending clarification: ${k}`)
      : [];

  return {
    projectTitle: ctx.previousBrief?.projectTitle || ctx.title,
    summary,
    problemStatement,
    platforms: memory.platforms,
    targetUsers,
    coreFeatures: filteredFeatures.slice(0, 18),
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

function buildLocalConversationalReply(ctx, qe) {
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
  } else if (qe.newlyRemovedPlatforms?.length > 0) {
    const removedLabels = qe.newlyRemovedPlatforms
      .map((p) => (p === 'mobile_app' ? 'mobile app' : 'website'))
      .join(' and ');
    acknowledgment = `Got it — I've removed the ${removedLabels} from your scope while keeping your remaining requirements intact.`;
  } else if (qe.intent === 'FEATURE_REJECTION' || qe.intent === 'PLATFORM_REMOVAL') {
    if (qe.newlyRemovedFeatures?.length > 0) {
      const removedList = qe.newlyRemovedFeatures.map((f) => `"${f}"`).join(', ');
      acknowledgment = `Got it — I've removed ${removedList} from your Core Features and noted it as excluded.`;
    } else {
      const target = qe.newlyExcludedFeatures?.[0] ?? 'that option';
      acknowledgment = `Got it — I've noted that you don't need "${target}" and kept it out of your Core Features.`;
    }
  } else if (qe.intent === 'QUESTION_OR_CLARIFICATION') {
    acknowledgment = `Here's where your scope stands: it covers ${qe.updatedMemory.platforms.map((p) => (p === 'mobile_app' ? 'Mobile App' : 'Website')).join(' + ')} with ${brief.coreFeatures.length} core features, ${brief.suggestedMilestones.length} milestones, an estimated ${brief.estimatedTimeline} timeline, and a ${brief.estimatedBudgetRange} budget. Let me know which part you'd like to adjust or clarify.`;
  } else if (qe.intent === 'ACKNOWLEDGMENT_ONLY') {
    acknowledgment = 'Sounds good — your scope is ready whenever you want to adjust anything or approve it.';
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
  let suggestedQuestions = [];

  if (qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot) {
    assistantReply = `${acknowledgment} ${qe.nextQuestionSlot.question}`;
    suggestedQuestions = qe.nextQuestionSlot.quickReplies;
  } else if (qe.intent === 'QUESTION_OR_CLARIFICATION') {
    assistantReply = acknowledgment;
    suggestedQuestions = [
      'Adjust the timeline or budget estimate.',
      'Explain Milestone 2 deliverables.',
    ];
  } else {
    const topRec = qe.updatedMemory.learningState?.proactiveRecommendations?.[0];
    assistantReply = [
      `${acknowledgment} Your **Project Brief** is ready on the right (${brief.clarityScore}% clarity).`,
      `It covers ${qe.updatedMemory.platforms.map((p) => (p === 'mobile_app' ? 'Mobile App' : 'Website')).join(' + ')}, ${brief.suggestedMilestones.length} verifiable milestones, and an estimated ${brief.estimatedTimeline} timeline.`,
      topRec
        ? `Based on your workflow, you may also want to consider: **${topRec}**.`
        : '',
      `You can **Approve Brief** when you're happy with it, or tell me any changes, removals, or new features anytime.`,
    ]
      .filter(Boolean)
      .join('\n\n');
    suggestedQuestions = [
      ...(topRec ? [`Add: ${topRec}`] : []),
      'Adjust the timeline or budget estimate.',
    ].slice(0, 3);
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

async function requestGeminiModel(model, promptPayload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
  return fetch(endpoint, {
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
    signal: AbortSignal.timeout(25000),
  });
}

async function callGeminiApi(promptPayload) {
  if (!env.geminiApiKey) return null;
  const fallbackModel = 'gemini-flash-lite-latest';
  let activeModel = env.geminiModel;
  let res;

  try {
    res = await requestGeminiModel(activeModel, promptPayload);
  } catch (err) {
    if (activeModel !== fallbackModel) {
      console.warn(`[GeminiClient] Model ${activeModel} failed (${err?.name || 'error'}); retrying with ${fallbackModel}`);
      activeModel = fallbackModel;
      res = await requestGeminiModel(activeModel, promptPayload);
    } else {
      throw err;
    }
  }

  if ((res.status === 404 || res.status === 429 || res.status === 503) && activeModel !== fallbackModel) {
    console.warn(`[GeminiClient] Model ${activeModel} returned HTTP ${res.status}; retrying with ${fallbackModel}`);
    activeModel = fallbackModel;
    res = await requestGeminiModel(activeModel, promptPayload);
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`);
  }
  const data = await res.json();
  return {
    parsed: extractJsonObject(data.candidates?.[0]?.content?.parts?.[0]?.text ?? ''),
    modelUsed: activeModel,
  };
}

async function callOpenAiApi(promptPayload) {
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
  const data = await res.json();
  return extractJsonObject(data.choices?.[0]?.message?.content ?? '');
}

export async function invokeGeminiScoper(ctx, qe) {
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
      previousSummary: ctx.previousBrief?.summary ?? null,
      previousProblemStatement: ctx.previousBrief?.problemStatement ?? null,
      previousCoreFeatures: ctx.previousBrief?.coreFeatures ?? [],
      excludedFeatures: qe.updatedMemory.excludedFeatures ?? [],
      learningState: qe.updatedMemory.learningState,
      weightedConversationTurns: qe.weightedTurns,
      clientLearningProfile: ctx.clientLearningProfile,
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
      const geminiResult = await callGeminiApi(promptPayload);
      if (geminiResult?.parsed) {
        return {
          rawLlm: geminiResult.parsed,
          fallback,
          provider: `gemini:${geminiResult.modelUsed}`,
        };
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
