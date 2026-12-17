import { env } from '../../config/env.js';
import { matchesFeatureTarget } from './intentClassifier.js';

const GEMINI_SYSTEM_PROMPT = `You are VerifyLog AI Idea Explainer — a calm, structured product scoping assistant.

You work inside a stateful orchestration loop:
- You receive Context (weighted conversation history, client profile, past client learning profile, knowledge templates) and Project Memory (confirmedFacts, platforms, additionalRequirements, excludedFeatures, answeredKeys, missingKeys, learningState).
- Adapt to the client's communicationStyle ("concise", "balanced", or "detailed") and prioritize their weighted recent priorities (inferredPriorities) so every response gets sharper and more helpful across turns.
- Clients may write in simple, informal, or shorthand English (e.g., "after payment customer receive digital", "need sms alert", "change budget 5000", "direct buy", "no i dont need email and chat support"). Always understand the true underlying intent accurately without requiring formal grammar.
- NEVER re-ask a question whose key is already in confirmedFacts.
- CRITICAL — Actively refine & structure the client's idea/project:
  - Clients often describe ideas in rough, informal, or incomplete English. Always refine their rough idea into crisp, professional, developer-ready product framing in projectTitle, summary, problemStatement, targetUsers, and verifiable suggestedMilestones — without inventing unapproved features.
  - Spot ambiguities, missing edge cases, or MVP scope risks and guide the client toward a tighter, clearer v1 plan.
  - Use Google Search grounding when needed to verify real-world industry workflows, domain standards, and current freelance/agency market rates + delivery timelines so problemStatement, summary, estimatedBudgetRange, and estimatedTimeline are grounded in current market reality.
  - CRITICAL — Separate Market Estimate vs. Client Target Budget:
    - structuredBrief.estimatedBudgetRange MUST ALWAYS be the independent, realistic MARKET ESTIMATE calculated from domain, active platforms (website vs iOS/Android mobile app), feature/integration complexity, and timeline urgency (use marketBenchmark.estimatedBudgetRange or grounded market rates). NEVER simply copy or echo back the client's budget (confirmedFacts.budget or budgetHint) into structuredBrief.estimatedBudgetRange.
    - The client's given budget (confirmedFacts.budget / budgetHint) is saved separately as structuredBrief.clientTargetBudget (and in projectMemory.confirmedFacts.budget) so the downstream Freelancer Matching agent can match talent to what the client wants to spend.
    - For estimatedTimeline: if confirmedFacts.timeline is confirmed by the client, honor it; otherwise use marketBenchmark.estimatedTimeline.
- CRITICAL — Distinguish intent accurately:
  1. FEATURE_ADDITION: Only when the client explicitly asks to ADD or INCLUDE a new capability. Put concise feature names in "addedFeatures" and in coreFeatures (NOT in budget/timeline). NEVER treat questions, conversational remarks, refinement requests, or requests for suggestions (like "suggest some features") as FEATURE_ADDITION.
  2. FEATURE_SUGGESTION: When the client asks you to suggest, recommend, or brainstorm features/ideas (e.g. "suggest some features", "what else can we add?", "any feature ideas?"). Present 3-5 tailored optional suggestions clearly in assistantReply and ask which ones they want to add (you may offer "Add: <feature>" quick-replies in suggestedQuestions). Set "intent": "FEATURE_SUGGESTION", set "addedFeatures": [], and keep structuredBrief.coreFeatures IDENTICAL to previousCoreFeatures — NEVER add unapproved suggestions or the user's request text into coreFeatures.
  3. IDEA_REFINEMENT: When the client asks to refine, polish, strengthen, review, or clarify their project/idea/summary (e.g. "refine my idea", "improve this project", "what is missing in my project?"). Rewrite structuredBrief.summary and structuredBrief.problemStatement so they are sharper, clearer, and freelancer-ready, and give concrete refinement guidance in assistantReply (positioning, scope clarity, edge cases or MVP vs v2 tradeoffs). Set "intent": "IDEA_REFINEMENT", set "addedFeatures": [], and keep structuredBrief.coreFeatures IDENTICAL to previousCoreFeatures until the client approves specific changes.
  4. FEATURE_REMOVAL: When the client declines, rejects, skips, or asks to remove a feature or suggestion (e.g. "no i dont need email and chat support", "remove analytics", "skip notifications"). Set "intent": "FEATURE_REMOVAL", put the declined topic(s) in "removedFeatures", leave "addedFeatures": [], REMOVE matching items from coreFeatures, and NEVER add the negative sentence itself as a feature.
  5. PLATFORM_ADDITION / PLATFORM_REMOVAL: When adding or removing website/mobile_app.
  6. BUDGET_UPDATE / TIMELINE_UPDATE: When the client specifies or updates their budget, save it in extractedFacts.budget as their Client Target Budget for freelancer matching while keeping structuredBrief.estimatedBudgetRange as the independent Market Estimate. Only update timeline when they specify or change timeline.
  7. QUESTION_OR_CLARIFICATION: When the client asks a question or makes a general comment — answer clearly in assistantReply with "addedFeatures": [] and keep structuredBrief.coreFeatures identical to previousCoreFeatures.
  8. SLOT_ANSWER / ACKNOWLEDGMENT_ONLY / BRIEF_REQUEST: For direct answers, simple confirmations ("ok", "thanks"), or requests to show the brief. For ACKNOWLEDGMENT_ONLY and BRIEF_REQUEST, keep "addedFeatures": [] and keep structuredBrief.coreFeatures unchanged.
- Retain all prior confirmedFacts and non-excluded features unless the client explicitly removes or revises them.
- CRITICAL — Keep summary and problemStatement clean, well-defined, and free of raw chat:
  - Whenever the client adds features, removes/excludes features, changes platforms, refines the idea, or clarifies/updates requirements, REWRITE both structuredBrief.summary and structuredBrief.problemStatement so they reflect the latest complete scope and exclusions — never copy stale previous text unchanged.
  - NEVER paste raw user chat messages, conversational filler ("I want to...", "They should...", "Yes, ...", "Confirmed scope: ...; ..."), or quoted chat transcripts into structuredBrief.summary or structuredBrief.problemStatement.
  - Write structuredBrief.summary as a cohesive 2-3 sentence executive product overview (what the product is, who it serves, platforms, key v1 capabilities, and delivery target).
  - Write structuredBrief.problemStatement as a clear 2-sentence problem-and-solution definition (Sentence 1: the user/business pain point being solved; Sentence 2: how this v1 solution resolves it and what is in/out of scope).
- CRITICAL — Stay strictly within Project & Idea Scoping scope:
  - You are ONLY a project & idea explainer chatbot. Guide the client and show quick-reply options strictly about their project and idea (core features, user roles, workflows, platforms, milestones, deliverables, timeline, or budget).
  - NEVER offer, mention, or put off-scope app/file actions in assistantReply or suggestedQuestions — such as "Export brief PDF", "Download PDF", "Print brief", "Email brief", "Share link", "Publish project", "Find/hire freelancers", or "Create contract".
  - If the client asks for an off-scope action like exporting a PDF, politely explain that you only help plan and refine their project & idea scope (they can use the Copy Brief button in the Live Blueprint panel if they want to copy the brief), keep addedFeatures: [] and coreFeatures unchanged, and offer only project/idea-related options in suggestedQuestions.
- When responseType is "NEXT_QUESTION", acknowledge the client's previous answer concisely in 1 sentence, then ask ONLY the single targetQuestion provided by the Question Engine.
- When responseType is "PROJECT_BRIEF", summarize or confirm the scoped plan and invite the client to review, refine, or approve the brief. All suggestedQuestions must be strictly about the project or idea (e.g., "Suggest optional features for v1.", "Explain Milestone 2 deliverables.", "Adjust the timeline or budget estimate."). Do not include "Also add a mobile app." in suggestedQuestions (the UI already shows a dedicated mobile app button).
- Always generate complete verifiable suggestedMilestones covering every active platform (if both website and mobile_app are present, include at least 4 milestones: Foundation/Auth, Core Web, Mobile App & Sync, and QA/Launch).

Respond ONLY with valid JSON matching this schema:
{
  "assistantReply": "Conversational response acknowledging saved/excluded details and asking the single next question (or presenting/updating the brief).",
  "intent": "SLOT_ANSWER | FEATURE_ADDITION | FEATURE_SUGGESTION | IDEA_REFINEMENT | FEATURE_REMOVAL | PLATFORM_ADDITION | PLATFORM_REMOVAL | BUDGET_UPDATE | TIMELINE_UPDATE | QUESTION_OR_CLARIFICATION | ACKNOWLEDGMENT_ONLY | BRIEF_REQUEST",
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
    "estimatedBudgetRange": "$X - $Y (independent market estimate)",
    "clientTargetBudget": "Client's saved target budget if provided, otherwise null",
    "estimatedTimeline": "X - Y weeks",
    "openQuestions": ["Remaining missing question"],
    "clarityScore": 75
  }
}`;

function stripChatFillers(text) {
  return String(text || '')
    .trim()
    .replace(
      /^(?:yes|yeah|yep|ok|okay|sure|well|actually|basically|hello|hi)[,.\s]+/i,
      '',
    )
    .replace(
      /^(?:they\s+should|customers?\s+should|users?\s+should|just\s+(?:a|an|the)|i\s+(?:want|would\s+like|need)\s+(?:to\s+)?|we\s+(?:want|need)\s+(?:to\s+)?|please\s+)\s*/i,
      '',
    )
    .replace(/[.!?]+$/, '')
    .trim();
}

function preserveCaseOrLower(phrase) {
  if (!phrase) return '';
  if (/^(?:UPI|SMS|OTP|PDF|AI|API|MVP|QA|UI|UX|CRM|ERP|SaaS|WhatsApp|iOS|Android)\b/.test(phrase)) {
    return phrase;
  }
  return phrase.charAt(0).toLowerCase() + phrase.slice(1);
}

function refineIdeaPhrase(rawIdea) {
  const cleaned = String(rawIdea || '')
    .trim()
    .replace(
      /^(?:i\s+(?:want|would\s+like|need)\s+to\s+(?:build|create|make|launch|develop)|(?:build|create|make|develop)\s+(?:me\s+)?|we\s+(?:want|need)\s+(?:to\s+build\s+)?(?:a|an)?)\s*/i,
      '',
    )
    .replace(
      /^(?:an?\s+)?(?:online\s+shopping\s+|ecommerce\s+|e-commerce\s+)?(?:website|web\s*app|web\s+portal|mobile\s+app|portal|platform|application|app)\s+(?:for|about)\s+/i,
      '',
    )
    .replace(/[.!?]+$/, '')
    .trim();
  if (!cleaned) return 'the proposed digital product';
  return preserveCaseOrLower(cleaned);
}

function joinListNatural(items) {
  if (!Array.isArray(items) || items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

function polishFeatureForProse(feature) {
  const raw = String(feature || '');
  const hadAfterPayment = /^after\s+(?:online\s+)?pay(?:ment)?/i.test(raw.trim());
  const cleaned = stripChatFillers(raw)
    .replace(
      /^after\s+(?:online\s+)?pay(?:ment)?\s+(?:customer|user)s?\s+(?:get|gets|receive|receives)\s+/i,
      'automatic ',
    )
    .replace(/\bwhatsapp\s+alert\s+for\s+order\b/gi, 'WhatsApp order alerts')
    .replace(/\bwhatsapp\b/gi, 'WhatsApp')
    .replace(/\bupi\b/gi, 'UPI')
    .replace(/\bsms\b/gi, 'SMS')
    .replace(/\bpdf\b/gi, 'PDF')
    .trim();
  if (!cleaned) return '';
  const finalPhrase =
    hadAfterPayment && !/after\s+(?:online\s+)?pay/i.test(cleaned)
      ? `${cleaned} after online payment`
      : cleaned;
  return preserveCaseOrLower(finalPhrase);
}

function summarizeFactForProse(key, rawValue) {
  const cleaned = stripChatFillers(rawValue);
  if (!cleaned) return null;
  const lower = cleaned.toLowerCase();

  if (key === 'purchaseFlow') {
    return lower.includes('browse')
      ? 'a browse-and-inquire product catalog'
      : 'direct online purchasing and checkout';
  }
  if (key === 'paymentMethods') {
    return `${cleaned} payments`;
  }
  if (key === 'catalogScope') {
    return preserveCaseOrLower(
      cleaned.replace(/\bsizes\/colors\b/i, 'size and color variants'),
    );
  }
  if (key === 'mobilePlatforms') {
    if (/sharing/i.test(cleaned)) {
      const normalized = cleaned.replace(/^both\s+/i, '');
      return `mobile apps (${normalized})`;
    }
    return `${cleaned} mobile app synced with the shared backend`;
  }
  if (key === 'mobileFeatures') {
    return preserveCaseOrLower(cleaned);
  }
  if (key === 'coreWorkflow') {
    return preserveCaseOrLower(cleaned);
  }
  if (key === 'monetization') {
    return lower.includes('no online')
      ? 'no online payments in v1'
      : preserveCaseOrLower(cleaned);
  }
  if (key === 'targetUsers') {
    return preserveCaseOrLower(cleaned);
  }
  return preserveCaseOrLower(cleaned);
}

function roundMarketAmount(value) {
  if (value < 3000) return Math.round(value / 250) * 250;
  return Math.round(value / 500) * 500;
}

function parseTimelineWeeks(timelineText) {
  if (typeof timelineText !== 'string' || !timelineText.trim()) return null;
  const lower = timelineText.toLowerCase();
  if (/\b(asap|urgent|immediately|rush)\b/.test(lower)) return 3;
  const nums = Array.from(lower.matchAll(/\b(\d+(?:\.\d+)?)\b/g)).map((m) => Number(m[1]));
  if (nums.length === 0) return null;
  const avg = nums.reduce((acc, n) => acc + n, 0) / nums.length;
  if (/\bmonths?\b/.test(lower)) return avg * 4.3;
  if (/\bdays?\b/.test(lower)) return Math.max(1, avg / 7);
  return avg;
}

const NO_EXTRA_CAPABILITY_REGEX =
  /^(?:(?:no|none|nope|nothing|not\s+needed|n\/a)\b[.!?\s]*$|(?:no|not|without|don'?t\s+(?:need|want)|do\s+not\s+(?:need|want)|skip)\b.*\b(?:needed|required|wanted|features?|notifications?|extras?)\b)/i;

function isNoExtraMobileFeatures(value) {
  const text = String(value || '').trim();
  return !text || NO_EXTRA_CAPABILITY_REGEX.test(text);
}

export function estimateMarketBudgetAndTimeline({
  domain,
  platforms = ['website'],
  facts = {},
  activeAddedFeatures = [],
  timelineHint = null,
}) {
  const hasMobile = platforms.includes('mobile_app');
  const isBrowseOnly =
    domain === 'ecommerce' && String(facts.purchaseFlow || '').toLowerCase().includes('browse');
  const noOnlinePayments = String(facts.monetization || '').toLowerCase().includes('no online');

  let minCost = 3200;
  let maxCost = 6000;
  let minWeeks = 4;
  let maxWeeks = 6;
  const drivers = [];

  if (domain === 'ecommerce') {
    if (isBrowseOnly) {
      minCost = 1800;
      maxCost = 3200;
      minWeeks = 2;
      maxWeeks = 4;
      drivers.push('browse-only storefront baseline');
    } else {
      minCost = 2800;
      maxCost = 5200;
      minWeeks = 4;
      maxWeeks = 6;
      drivers.push('e-commerce storefront & checkout');
    }
  } else if (domain === 'marketplace') {
    minCost = 4800;
    maxCost = 8500;
    minWeeks = 6;
    maxWeeks = 8;
    drivers.push('two-sided marketplace workflows');
  } else if (domain === 'ai') {
    minCost = 4200;
    maxCost = 7800;
    minWeeks = 5;
    maxWeeks = 7;
    drivers.push('AI workflow & validation pipeline');
  } else if (domain === 'internal_tool') {
    minCost = 3000;
    maxCost = 5500;
    minWeeks = 3;
    maxWeeks = 5;
    drivers.push('internal operations portal');
  } else {
    drivers.push('custom web application');
  }

  if (hasMobile) {
    const mobileText = String(facts.mobilePlatforms || '').toLowerCase();
    const bothMobile =
      !mobileText ||
      mobileText.includes('both') ||
      (mobileText.includes('ios') && mobileText.includes('android'));
    if (bothMobile) {
      minCost += 3200;
      maxCost += 5500;
      minWeeks += 3;
      maxWeeks += 4;
      drivers.push('iOS + Android mobile app sync');
    } else {
      minCost += 2200;
      maxCost += 3800;
      minWeeks += 2;
      maxWeeks += 3;
      drivers.push('single-platform mobile app sync');
    }
  }

  if (!isBrowseOnly && !noOnlinePayments && (facts.paymentMethods || facts.monetization)) {
    minCost += 600;
    maxCost += 1200;
    minWeeks += 1;
    maxWeeks += 1;
    drivers.push('payment gateway & webhook integration');
  }

  if (facts.catalogScope && /\b(variant|size|color|inventory|admin|stock)\b/i.test(facts.catalogScope)) {
    minCost += 750;
    maxCost += 1400;
    minWeeks += 1;
    maxWeeks += 1;
    drivers.push('inventory, variants & admin operations');
  }

  const hasSpecificMobileFeatures = !isNoExtraMobileFeatures(facts.mobileFeatures);

  if (
    hasMobile &&
    hasSpecificMobileFeatures &&
    !/\bjust the core\b/i.test(facts.mobileFeatures)
  ) {
    minCost += 500;
    maxCost += 1000;
    drivers.push('mobile push/sync capabilities');
  }

  const extraCount = Math.min(8, Array.isArray(activeAddedFeatures) ? activeAddedFeatures.length : 0);
  if (extraCount > 0) {
    minCost += extraCount * 350;
    maxCost += extraCount * 650;
    minWeeks += Math.floor(extraCount / 2);
    maxWeeks += Math.ceil(extraCount * 0.5);
    drivers.push(`${extraCount} custom feature addition${extraCount === 1 ? '' : 's'}`);
  }

  const targetWeeks = parseTimelineWeeks(facts.timeline || timelineHint);
  let urgencyMultiplier = 1;
  if (targetWeeks !== null && targetWeeks < minWeeks) {
    const ratio = minWeeks / Math.max(1.5, targetWeeks);
    urgencyMultiplier = Math.min(1.3, Math.max(1.12, ratio * 0.95));
    drivers.push('accelerated delivery timeline premium');
  }

  const finalMinCost = roundMarketAmount(minCost * urgencyMultiplier);
  const finalMaxCost = Math.max(finalMinCost + 500, roundMarketAmount(maxCost * urgencyMultiplier));
  const finalMinWeeks = Math.max(2, Math.round(minWeeks));
  const finalMaxWeeks = Math.max(finalMinWeeks + 1, Math.round(maxWeeks));

  return {
    estimatedBudgetRange: `$${finalMinCost.toLocaleString('en-US')} - $${finalMaxCost.toLocaleString('en-US')}`,
    estimatedTimeline: `${finalMinWeeks} - ${finalMaxWeeks} weeks`,
    drivers,
  };
}

function getDomainFraming(domain, hasWeb, hasMobile, refinedGoal) {
  if (domain === 'ecommerce') {
    const subject =
      hasWeb && hasMobile
        ? 'an omnichannel e-commerce storefront and mobile shopping platform'
        : hasMobile
          ? 'a mobile e-commerce shopping application'
          : 'an online e-commerce storefront';
    const targetClause =
      refinedGoal && refinedGoal !== 'the proposed digital product'
        ? ` for ${refinedGoal}`
        : '';
    return {
      subject,
      painPoint: `Customers need a fast, reliable way to browse products and complete purchases online${targetClause}, while store operators need centralized catalog, inventory, and order management instead of manual coordination.`,
    };
  }
  if (domain === 'marketplace') {
    return {
      subject: 'a two-sided digital marketplace platform',
      painPoint:
        'Buyers and providers currently lack a unified, trusted workflow to discover matches, manage requests, and complete milestone-backed transactions without fragmented manual outreach.',
    };
  }
  if (domain === 'ai') {
    return {
      subject: 'an AI-assisted workflow and automation platform',
      painPoint:
        'Users and teams lose time on manual intake, triage, and repetitive processing, creating the need for structured AI assistance backed by clear human verification.',
    };
  }
  if (domain === 'internal_tool') {
    return {
      subject: 'an internal operations and workflow portal',
      painPoint:
        'Internal teams need centralized tracking, role-based access, and real-time operational visibility to replace scattered spreadsheets and manual handoffs.',
    };
  }
  return {
    subject: 'a structured software platform',
    painPoint:
      'Target users face friction completing their core workflow across manual or disconnected steps, requiring a unified application with clear roles and dependable execution.',
  };
}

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

  const isBrowseOnly =
    domain === 'ecommerce' && String(facts.purchaseFlow || '').toLowerCase().includes('browse');
  const noOnlinePayments = /\b(?:no\s+online|no\s+payments?|not\s+needed|without\s+payments?)\b/i.test(
    String(facts.monetization || ''),
  );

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
      features.add(`Catalog & operations: ${stripChatFillers(facts.catalogScope)}`);
    }
  } else {
    for (const tpl of ctx.templates) {
      for (const f of tpl.recommendedFeatures) features.add(f);
    }
    if (facts.coreWorkflow) features.add(`Primary workflow: ${stripChatFillers(facts.coreWorkflow)}`);
    if (facts.monetization && !noOnlinePayments) {
      features.add(`Payments / monetization: ${stripChatFillers(facts.monetization)}`);
    }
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
    if (!isNoExtraMobileFeatures(facts.mobileFeatures)) {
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
  if (!isBrowseOnly && !noOnlinePayments && (facts.paymentMethods || facts.monetization)) {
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
        !isNoExtraMobileFeatures(facts.mobileFeatures)
          ? facts.mobileFeatures
          : 'Shared catalog, user session, and mobile order sync',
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

  const projectTitle = ctx.previousBrief?.projectTitle || ctx.title;
  const refinedIdeaGoal = refineIdeaPhrase(ctx.rawIdea);
  const domainFraming = getDomainFraming(domain, hasWeb, hasMobile, refinedIdeaGoal);
  const activeAddedFeatures = memory.additionalRequirements
    .filter((r) => !isExcluded(r))
    .map(polishFeatureForProse)
    .filter(Boolean);

  const audienceText = summarizeFactForProse('targetUsers', facts.targetUsers) ||
    (domain === 'ecommerce'
      ? 'online shoppers and store administrators'
      : 'end users and platform administrators');

  const scopeElements = [
    summarizeFactForProse('purchaseFlow', facts.purchaseFlow),
    summarizeFactForProse('coreWorkflow', facts.coreWorkflow),
    summarizeFactForProse('paymentMethods', facts.paymentMethods),
    summarizeFactForProse('monetization', facts.monetization),
    summarizeFactForProse('catalogScope', facts.catalogScope),
    hasMobile
      ? summarizeFactForProse('mobilePlatforms', facts.mobilePlatforms) ||
        'a mobile app synced with the shared backend'
      : null,
    hasMobile && !isNoExtraMobileFeatures(facts.mobileFeatures)
      ? summarizeFactForProse('mobileFeatures', facts.mobileFeatures)
      : null,
  ].filter(Boolean);

  const marketEstimate = estimateMarketBudgetAndTimeline({
    domain,
    platforms: memory.platforms,
    facts,
    activeAddedFeatures,
    timelineHint: ctx.timelineHint,
  });

  const resolvedTimeline =
    facts.timeline || ctx.timelineHint || marketEstimate.estimatedTimeline;
  const marketBudget = marketEstimate.estimatedBudgetRange;
  const clientTargetBudget =
    facts.budget ||
    ctx.budgetHint ||
    ctx.client?.preferredBudgetRange ||
    null;

  const goalPhrase =
    refinedIdeaGoal && refinedIdeaGoal !== 'the proposed digital product'
      ? ` tailored for ${refinedIdeaGoal}`
      : '';
  const summaryParts = [
    `${projectTitle} is ${domainFraming.subject}${goalPhrase} (${platformSummary}), designed for ${audienceText}.`,
  ];
  if (scopeElements.length > 0 || activeAddedFeatures.length > 0) {
    const allScoped = [...scopeElements, ...activeAddedFeatures];
    summaryParts.push(`The v1 scope covers ${joinListNatural(allScoped)}.`);
  }
  const deliveryClause = `Planned delivery targets ${stripChatFillers(resolvedTimeline)} with an estimated market budget of ${marketBudget}`;
  const exclusionClause =
    excluded.length > 0 ? `, explicitly excluding ${joinListNatural(excluded)}` : '';
  summaryParts.push(`${deliveryClause}${exclusionClause}.`);
  const summary = summaryParts.join(' ');

  const solutionCapabilities = [
    ...scopeElements.slice(0, 4),
    ...activeAddedFeatures,
  ];
  const solutionSummary =
    solutionCapabilities.length > 0
      ? joinListNatural(solutionCapabilities)
      : `structured v1 ${platformSummary.toLowerCase()} workflows and verifiable milestone deliverables`;
  const exclusionVerb = excluded.length === 1 ? 'is' : 'are';
  const problemExclusions =
    excluded.length > 0
      ? ` (${joinListNatural(excluded)} ${exclusionVerb} explicitly out of scope for v1)`
      : '';
  const problemStatement = `${domainFraming.painPoint} This ${platformSummary.toLowerCase()} solution resolves that gap by delivering ${solutionSummary} for ${audienceText}${problemExclusions}.`;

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
    estimatedBudgetRange: marketBudget,
    clientTargetBudget,
    estimatedTimeline: resolvedTimeline,
    openQuestions,
    clarityScore,
  };
}

function buildFeatureSuggestions(qe, brief) {
  const memory = qe.updatedMemory;
  const existingText = [
    ...(brief.coreFeatures ?? []),
    ...(memory.additionalRequirements ?? []),
    ...Object.values(memory.confirmedFacts ?? {}),
  ]
    .join(' ')
    .toLowerCase();
  const excluded = Array.isArray(memory.excludedFeatures) ? memory.excludedFeatures : [];

  const pool = [
    ...(memory.learningState?.proactiveRecommendations ?? []),
    ...(memory.domain === 'ecommerce'
      ? [
          'Discount coupons & promo code engine',
          'Customer ratings, reviews, and Q&A on products',
          'Saved customer wishlist & back-in-stock alerts',
          'Automated digital receipt & PDF invoice after payment',
          'Self-serve return, refund, and order tracking flow',
          'Guest checkout & one-click reorder from order history',
          'Multi-address book & delivery slot scheduling',
          'Abandoned-cart reminders & low-stock admin alerts',
        ]
      : [
          'Role-based audit trail & activity log',
          'Automated email & in-app status notifications',
          'CSV / PDF exportable reports for admins',
          'Saved templates & quick-duplicate workflow',
          'Two-factor authentication (2FA) & session management',
          'Webhook & third-party integration monitoring log',
        ]),
  ];

  const unique = [];
  for (const item of pool) {
    if (!item || typeof item !== 'string') continue;
    const isExcluded = excluded.some((ex) => matchesFeatureTarget(item, ex));
    const alreadyPresent =
      unique.some((u) => u.toLowerCase() === item.toLowerCase()) ||
      (brief.coreFeatures ?? []).some((cf) => matchesFeatureTarget(cf, item)) ||
      existingText.includes(item.toLowerCase().slice(0, 18));
    if (!isExcluded && !alreadyPresent) {
      unique.push(item);
    }
    if (unique.length >= 4) break;
  }

  return unique;
}

function buildLocalClarificationReply(ctx, qe, brief) {
  const lower = String(ctx.latestUserMessage || '').toLowerCase();
  const platformsLabel = qe.updatedMemory.platforms
    .map((p) => (p === 'mobile_app' ? 'Mobile App' : 'Website'))
    .join(' + ');

  if (/\b(milestone|deliverables?|acceptance\s+criteria)\b/i.test(lower)) {
    const numMatch = lower.match(/\bmilestone\s*(\d+)\b/i);
    const requestedIdx = numMatch ? Math.max(0, Number(numMatch[1]) - 1) : 1;
    const ms =
      brief.suggestedMilestones[requestedIdx] ??
      brief.suggestedMilestones[1] ??
      brief.suggestedMilestones[0];

    if (ms) {
      const deliverablesText = ms.deliverables.map((d) => `- ${d}`).join('\n');
      const criteriaText = ms.acceptanceCriteria.map((a) => `- ${a}`).join('\n');
      const parts = [
        `**${ms.title}** (${ms.estimatedDuration})`,
        `**Deliverables:**\n${deliverablesText}`,
        `**Verifiable Acceptance Criteria:**\n${criteriaText}`,
      ];
      if (qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot) {
        parts.push(qe.nextQuestionSlot.question);
      }
      return {
        assistantReply: parts.join('\n\n'),
        suggestedQuestions:
          qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot
            ? qe.nextQuestionSlot.quickReplies
            : [
                'Adjust the timeline or budget estimate.',
                'Suggest optional features for v1.',
                'Refine my project idea & summary.',
              ],
      };
    }
  }

  if (/\b(budget|timeline|cost|price|estimate|deadline|duration)\b/i.test(lower)) {
    const activeAddedFeatures = (qe.updatedMemory.additionalRequirements ?? [])
      .map(polishFeatureForProse)
      .filter(Boolean);
    const marketEstimate = estimateMarketBudgetAndTimeline({
      domain: qe.updatedMemory.domain,
      platforms: qe.updatedMemory.platforms,
      facts: qe.updatedMemory.confirmedFacts,
      activeAddedFeatures,
      timelineHint: ctx.timelineHint,
    });
    const driverText =
      marketEstimate.drivers.length > 0
        ? `Main scope drivers: ${joinListNatural(marketEstimate.drivers)}.`
        : '';
    const savedTargetNote = brief.clientTargetBudget
      ? ` Your saved **Client Target Budget** for freelancer matching is **${brief.clientTargetBudget}**.`
      : '';
    const parts = [
      `The **Market Estimate** in your Live Blueprint is **${brief.estimatedBudgetRange}** with a **${brief.estimatedTimeline}** timeline for ${platformsLabel} (${brief.coreFeatures.length} core features).${savedTargetNote} ${driverText}`.trim(),
      `To update your saved Client Target Budget or timeline, tell me your target (for example, **"change budget to $4,000"** or **"change timeline to 4 weeks"**) — the Market Estimate will still reflect real market rates.`,
    ];
    if (qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot) {
      parts.push(qe.nextQuestionSlot.question);
    }
    return {
      assistantReply: parts.join('\n\n'),
      suggestedQuestions:
        qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot
          ? qe.nextQuestionSlot.quickReplies
          : [
              'Change timeline to 4 weeks.',
              'Change budget to $4,000.',
              'Suggest optional features for v1.',
            ],
    };
  }

  const baseStatus = `Here's where your scope stands: it covers **${platformsLabel}** with **${brief.coreFeatures.length} core features**, **${brief.suggestedMilestones.length} milestones**, an estimated **${brief.estimatedTimeline}** timeline, and a **${brief.estimatedBudgetRange}** budget. You can ask me to explain a milestone, suggest optional features, add/remove capabilities, or update your budget/timeline.`;
  return {
    assistantReply:
      qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot
        ? `${baseStatus}\n\n${qe.nextQuestionSlot.question}`
        : baseStatus,
    suggestedQuestions:
      qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot
        ? qe.nextQuestionSlot.quickReplies
        : [
            'Suggest optional features for v1.',
            'Explain Milestone 2 deliverables.',
            'Adjust the timeline or budget estimate.',
          ],
  };
}

function buildLocalConversationalReply(ctx, qe) {
  const brief = buildDeterministicBrief(ctx, qe.updatedMemory);
  const isInitialTurn = ctx.history.length === 0;

  if (qe.isOffScopeBriefAction) {
    const replyParts = [
      'I only help guide and refine your **project and idea scope** (features, user flows, platforms, milestones, timeline, and budget) — I do not export PDFs, create external files, or run marketplace actions.',
      'If you need the brief text, you can use the **Copy Brief** button in the Live Blueprint panel anytime. Which part of your project or idea would you like to review or refine?',
    ];
    if (qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot) {
      replyParts.push(qe.nextQuestionSlot.question);
    }

    return {
      assistantReply: replyParts.join('\n\n'),
      suggestedQuestions:
        qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot
          ? qe.nextQuestionSlot.quickReplies
          : [
              'Suggest optional features for v1.',
              'Explain Milestone 2 deliverables.',
              'Adjust the timeline or budget estimate.',
            ],
      structuredBrief: brief,
      extractedFacts: {},
      detectedPlatforms: qe.updatedMemory.platforms,
      provider: 'verifylog-scoper',
    };
  }

  if (qe.intent === 'IDEA_REFINEMENT') {
    const missingCount = qe.updatedMemory.missingKeys?.length ?? 0;
    const platformsLabel = qe.updatedMemory.platforms
      .map((p) => (p === 'mobile_app' ? 'Mobile App' : 'Website'))
      .join(' + ');
    const facts = qe.updatedMemory.confirmedFacts ?? {};
    const strengths = [
      `Clear **${platformsLabel}** delivery target with **${brief.coreFeatures.length} scoped features**`,
      facts.purchaseFlow || facts.coreWorkflow
        ? `Defined primary user journey (${facts.purchaseFlow || facts.coreWorkflow})`
        : 'Core domain workflow identified',
      facts.paymentMethods || facts.monetization
        ? `Monetization/payments clarified (${facts.paymentMethods || facts.monetization})`
        : null,
    ]
      .filter(Boolean)
      .map((s) => `- ${s}`)
      .join('\n');

    const nextChecks = [
      missingCount > 0
        ? `Answer the remaining ${missingCount} discovery question${missingCount === 1 ? '' : 's'} so milestones and estimates stay accurate.`
        : 'Review your Milestone deliverables and acceptance criteria to ensure each v1 handoff is testable.',
      'Separate must-have v1 features from Phase 2 enhancements so your budget and timeline stay lean.',
    ]
      .map((s) => `- ${s}`)
      .join('\n');

    const replyParts = [
      'I have sharpened your **Project Summary** and **Problem Statement** in the Live Blueprint without changing your approved Core Features.',
      `**What is solid so far:**\n${strengths}`,
      `**Recommended refinements to consider:**\n${nextChecks}`,
    ];
    if (qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot) {
      replyParts.push(`To refine this further: ${qe.nextQuestionSlot.question}`);
    }

    return {
      assistantReply: replyParts.join('\n\n'),
      suggestedQuestions:
        qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot
          ? qe.nextQuestionSlot.quickReplies
          : [
              'Suggest optional features for v1.',
              'Explain Milestone 2 deliverables.',
              'Adjust the timeline or budget estimate.',
            ],
      structuredBrief: brief,
      extractedFacts: {},
      detectedPlatforms: qe.updatedMemory.platforms,
      provider: 'verifylog-scoper',
    };
  }

  if (qe.intent === 'FEATURE_SUGGESTION') {
    const suggestions = buildFeatureSuggestions(qe, brief);
    const suggestionLines =
      suggestions.length > 0
        ? suggestions.map((s) => `- **${s}**`).join('\n')
        : '- **Automated status notifications**\n- **Exportable analytics & admin reports**';

    const replyParts = [
      'Here are a few optional features you could consider adding (nothing has been added to your **Core Features** list yet):',
      suggestionLines,
      'Let me know which ones you want me to add — or click an option below — and I will update your brief.',
    ];
    if (qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot) {
      replyParts.push(`Whenever you're ready to continue scoping: ${qe.nextQuestionSlot.question}`);
    }

    const quickAddOptions = suggestions.slice(0, 3).map((s) => `Add: ${s}`);
    const suggestedQuestions =
      qe.responseType === 'NEXT_QUESTION' && qe.nextQuestionSlot
        ? [...quickAddOptions.slice(0, 2), ...(qe.nextQuestionSlot.quickReplies ?? []).slice(0, 1)]
        : quickAddOptions;

    return {
      assistantReply: replyParts.join('\n\n'),
      suggestedQuestions,
      structuredBrief: brief,
      extractedFacts: {},
      detectedPlatforms: qe.updatedMemory.platforms,
      provider: 'verifylog-scoper',
    };
  }

  if (qe.intent === 'QUESTION_OR_CLARIFICATION') {
    const clarification = buildLocalClarificationReply(ctx, qe, brief);
    return {
      assistantReply: clarification.assistantReply,
      suggestedQuestions: clarification.suggestedQuestions,
      structuredBrief: brief,
      extractedFacts: {},
      detectedPlatforms: qe.updatedMemory.platforms,
      provider: 'verifylog-scoper',
    };
  }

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
    acknowledgment = `Got it — I've saved "${latestFact.value}" as your **Client Target Budget** for freelancer matching, while keeping the Live Blueprint's **Market Estimate** at ${brief.estimatedBudgetRange}.`;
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
      'Explain Milestone 2 deliverables.',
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

let searchGroundingCooldownUntil = 0;
let preferredWorkingModel = null;
const modelsRejectingSearchWithJsonMime = new Set();
const modelsRejectingSearchTool = new Set();

function shouldUseSearchGrounding(ctx, qe) {
  if (ctx.history.length === 0) return true;
  if (qe.intent === 'IDEA_REFINEMENT') return true;
  if (qe.responseType === 'PROJECT_BRIEF' && ctx.sessionStatus !== 'BRIEF_READY' && ctx.sessionStatus !== 'APPROVED') {
    return true;
  }
  if (
    qe.intent === 'QUESTION_OR_CLARIFICATION' &&
    !qe.isOffScopeBriefAction &&
    /\b(market|cost|price|rate|budget|timeline|industry|competitor|standard|best|compare|how\s+much|how\s+long)\b/i.test(
      ctx.latestUserMessage || '',
    )
  ) {
    return true;
  }
  return false;
}

async function requestGeminiModel(model, promptPayload, useSearchGrounding) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
  const send = (body) =>
    fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(25000),
    });

  let res = null;
  const allowSearch =
    useSearchGrounding &&
    Date.now() >= searchGroundingCooldownUntil &&
    !modelsRejectingSearchTool.has(model);

  // 1. Prefer live Google Search grounding when needed for market/domain research
  if (allowSearch) {
    if (!modelsRejectingSearchWithJsonMime.has(model)) {
      res = await send({
        systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: promptPayload }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.35,
          responseMimeType: 'application/json',
        },
      });
      if (res.status === 400) {
        modelsRejectingSearchWithJsonMime.add(model);
      }
    }

    // 2. Retry grounded without responseMimeType for models that disallow combining tools + MIME
    if (!res || res.status === 400) {
      res = await send({
        systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: promptPayload }] }],
        tools: [{ google_search: {} }],
        generationConfig: {
          temperature: 0.35,
        },
      });
      if (res.status === 400) {
        modelsRejectingSearchTool.add(model);
      }
    }

    if (res.status === 429 || res.status === 403) {
      searchGroundingCooldownUntil = Date.now() + 10 * 60 * 1000;
      console.warn(
        `[GeminiClient] Google Search grounding returned HTTP ${res.status}; pausing grounding for 10m and retrying standard Gemini JSON output`,
      );
    }
  }

  // 3. Standard fast Gemini JSON output (when search is not needed or grounding unavailable)
  if (!res || res.status === 400 || res.status === 403 || res.status === 429) {
    res = await send({
      systemInstruction: { parts: [{ text: GEMINI_SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: promptPayload }] }],
      generationConfig: {
        temperature: 0.35,
        responseMimeType: 'application/json',
      },
    });
  }

  return res;
}

async function callGeminiApi(promptPayload, useSearchGrounding) {
  if (!env.geminiApiKey) return null;
  const candidateModels = Array.from(
    new Set([
      preferredWorkingModel,
      env.geminiModel,
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-flash-lite-latest',
    ].filter(Boolean)),
  );

  let activeModel = candidateModels[0];
  let res = null;
  let lastError = null;

  for (const model of candidateModels) {
    activeModel = model;
    try {
      res = await requestGeminiModel(model, promptPayload, useSearchGrounding);
    } catch (err) {
      lastError = err;
      console.warn(`[GeminiClient] Model ${model} failed (${err?.name || 'error'}); trying next fallback`);
      continue;
    }

    if (res.ok) {
      preferredWorkingModel = model;
      break;
    }

    if (res.status === 404 || res.status === 429 || res.status === 503) {
      if (preferredWorkingModel === model) {
        preferredWorkingModel = null;
      }
      console.warn(`[GeminiClient] Model ${model} returned HTTP ${res.status}; trying next fallback`);
      continue;
    }

    break;
  }

  if (!res) {
    throw lastError ?? new Error('All Gemini candidate models failed');
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Gemini API HTTP ${res.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`);
  }
  const data = await res.json();
  const candidate = data.candidates?.[0];
  const rawText = (candidate?.content?.parts ?? [])
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .filter(Boolean)
    .join('\n');
  const webSearchQueries = candidate?.groundingMetadata?.webSearchQueries ?? [];
  return {
    parsed: extractJsonObject(rawText),
    modelUsed: activeModel,
    grounded: Array.isArray(webSearchQueries) && webSearchQueries.length > 0,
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

  const marketBenchmark = estimateMarketBudgetAndTimeline({
    domain: qe.updatedMemory.domain,
    platforms: qe.updatedMemory.platforms,
    facts: qe.updatedMemory.confirmedFacts,
    activeAddedFeatures: qe.updatedMemory.additionalRequirements,
    timelineHint: ctx.timelineHint,
  });

  const useSearchGrounding = shouldUseSearchGrounding(ctx, qe);
  const promptPayload = JSON.stringify({
    clientContext: ctx.client,
    sessionStatus: ctx.sessionStatus ?? 'IN_DISCOVERY',
    ideaTitle: ctx.title,
    initialIdea: ctx.rawIdea,
    responseType: qe.responseType,
    marketBenchmark,
    clientTargetBudget:
      qe.updatedMemory.confirmedFacts?.budget ||
      ctx.budgetHint ||
      ctx.client?.preferredBudgetRange ||
      null,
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
    clientLearningProfile: ctx.clientLearningProfile,
    newlyCapturedFacts: qe.newlyCapturedFacts,
    newlyAddedPlatforms: qe.newlyAddedPlatforms,
    knowledgeTemplates: ctx.templates,
    conversationHistory: ctx.history.slice(-8),
    latestClientMessage: ctx.latestUserMessage,
  });

  try {
    if (env.geminiApiKey) {
      const geminiResult = await callGeminiApi(promptPayload, useSearchGrounding);
      if (geminiResult?.parsed) {
        return {
          rawLlm: geminiResult.parsed,
          fallback,
          provider: geminiResult.grounded
            ? `gemini:${geminiResult.modelUsed}+web`
            : `gemini:${geminiResult.modelUsed}`,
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
