import { env } from '../../config/env.js';
import { parseBudgetRange } from './freelancerMatcher.js';

const TEAM_PLANNER_SYSTEM_PROMPT = `You are the VerifyLog AI Project Staffing & Team Architect.

Given an approved project brief, budget target, timeline, detected project tracks, and requested hiring mode ("SINGLE" or "TEAM"), produce a lean, strictly scoped staffing plan.

Strict Rules:
- If hiringMode is "SINGLE", return exactly 1 cohesive lead role matched to the project domain (e.g., "Full-Stack Developer", "Mobile App Developer", "Frontend Developer", or "Backend & AI Engineer") with budgetSharePct: 100.
- If hiringMode is "TEAM", return ONLY the specialist roles genuinely required to deliver the project's explicit platforms, core features, and required skills (typically 2 to 3 roles; up to 5 ONLY if the brief explicitly spans that many distinct tracks).
- NEVER add extra, padding, or speculative roles:
  * Do NOT add "UI/UX Designer" unless Figma, UI/UX design, wireframes, prototypes, or design systems are actually in scope.
  * Do NOT add "QA & DevOps Engineer" unless Docker, AWS/cloud infra, CI/CD, security hardening, or dedicated QA automation is actually in scope.
  * Do NOT add "Mobile App Developer" unless iOS/Android/React Native/Flutter native mobile apps are in scope (responsive web is NOT a mobile app).
  * Do NOT add "Backend Developer" for a static frontend/marketing site with no API, database, auth, or payments.
  * Do NOT add "Frontend Developer" for a pure backend API, CLI, or AI-only service with no web UI.
  * NEVER add management/non-build filler roles like "Project Manager", "Scrum Master", "Product Manager", or "Business Analyst".
- Each role must have distinct, non-overlapping responsibilities, 3-6 concrete requiredSkills drawn from the brief, and budgetSharePct (all roles MUST sum to 100).
- Respond ONLY with valid JSON:
{
  "planRationale": "1-2 sentence explanation referencing only the needed tracks, scope, and budget.",
  "roles": [
    {
      "title": "Frontend Developer",
      "responsibilities": "Build responsive web UI, state management, and API integration.",
      "requiredSkills": ["React", "TypeScript", "Tailwind CSS"],
      "budgetSharePct": 50,
      "estimatedDuration": "3 weeks"
    }
  ]
}`;

const FRONTEND_SKILLS = ['react', 'next', 'typescript', 'javascript', 'tailwind', 'css', 'html', 'vue', 'angular', 'svelte', 'ui'];
const BACKEND_SKILLS = ['node', 'express', 'nest', 'postgresql', 'postgres', 'prisma', 'sql', 'mysql', 'mongodb', 'python', 'django', 'fastapi', 'api', 'auth', 'stripe', 'razorpay', 'payment', 'redis'];
const MOBILE_SKILLS = ['react native', 'flutter', 'ios', 'android', 'swift', 'kotlin', 'expo', 'mobile'];
const DESIGN_SKILLS = ['figma', 'ui/ux', 'ux', 'design system', 'wireframe', 'prototype', 'sketch', 'adobe xd'];
const AI_ML_SKILLS = ['ai', 'llm', 'openai', 'gemini', 'claude', 'langchain', 'rag', 'vector', 'pgvector', 'machine learning', 'nlp', 'python', 'pytorch', 'tensorflow'];
const QA_DEVOPS_SKILLS = ['docker', 'aws', 'gcp', 'azure', 'ci/cd', 'kubernetes', 'terraform', 'testing', 'playwright', 'cypress', 'jest', 'qa', 'devops'];

function slugifyRoleKey(title) {
  return (
    String(title || 'specialist')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'specialist'
  );
}

export function resolveBudgetNumeric(budgetText) {
  const parsed = parseBudgetRange(budgetText);
  if (!parsed) return null;
  if (typeof parsed.exact === 'number' && Number.isFinite(parsed.exact) && parsed.exact > 0) {
    return Math.round(parsed.exact);
  }
  if (typeof parsed.max === 'number' && typeof parsed.min === 'number') {
    return Math.round((parsed.min + parsed.max) / 2);
  }
  return Math.round(parsed.min || parsed.max || 0) || null;
}

function filterSkillsByKeywords(skills, keywords, fallback) {
  const matched = skills.filter((skill) => {
    const lower = String(skill).toLowerCase();
    return keywords.some((kw) => lower.includes(kw));
  });
  if (matched.length >= 2) return matched.slice(0, 6);
  const merged = Array.from(new Set([...matched, ...fallback]));
  return merged.slice(0, 6);
}

/**
 * Normalizes role budgetSharePct to total 100 and computes integer allocatedBudget amounts.
 */
export function normalizeTeamRoles(rawRoles, totalBudget = null, fallbackDuration = '4 weeks') {
  const cleaned = (Array.isArray(rawRoles) ? rawRoles : [])
    .filter((r) => r && typeof r.title === 'string' && r.title.trim())
    .map((r, idx) => ({
      roleKey: slugifyRoleKey(r.roleKey || r.title),
      title: r.title.trim().slice(0, 80),
      responsibilities:
        typeof r.responsibilities === 'string' && r.responsibilities.trim()
          ? r.responsibilities.trim().slice(0, 600)
          : `Deliver ${r.title.trim()} milestones and integration checks.`,
      requiredSkills: Array.isArray(r.requiredSkills)
        ? Array.from(
            new Set(
              r.requiredSkills
                .map((s) => (typeof s === 'string' ? s.trim() : ''))
                .filter(Boolean),
            ),
          ).slice(0, 8)
        : [],
      rawWeight: Math.max(1, Number(r.budgetSharePct) || 1),
      estimatedDuration:
        typeof r.estimatedDuration === 'string' && r.estimatedDuration.trim()
          ? r.estimatedDuration.trim().slice(0, 60)
          : fallbackDuration,
      headcount: Math.max(1, Math.min(5, Math.round(Number(r.headcount) || 1))),
      orderIndex: idx + 1,
      aiGenerated: r.aiGenerated !== false,
    }));

  if (cleaned.length === 0) return [];

  const totalWeight = cleaned.reduce((sum, r) => sum + r.rawWeight, 0);
  const exactShares = cleaned.map((r) => (r.rawWeight / totalWeight) * 100);
  const shares = exactShares.map((s) => Math.max(1, Math.floor(s)));
  let shareSum = shares.reduce((a, b) => a + b, 0);

  if (shareSum < 100) {
    const orderByRemainder = exactShares
      .map((s, idx) => ({ idx, rem: s - Math.floor(s) }))
      .sort((a, b) => b.rem - a.rem);
    let i = 0;
    while (shareSum < 100 && orderByRemainder.length > 0) {
      shares[orderByRemainder[i % orderByRemainder.length].idx] += 1;
      shareSum += 1;
      i += 1;
    }
  } else if (shareSum > 100) {
    const orderByLargest = shares
      .map((s, idx) => ({ idx, s }))
      .sort((a, b) => b.s - a.s);
    while (shareSum > 100) {
      let reduced = false;
      for (const item of orderByLargest) {
        if (shares[item.idx] > 1) {
          shares[item.idx] -= 1;
          shareSum -= 1;
          reduced = true;
          if (shareSum === 100) break;
        }
      }
      if (!reduced) break;
    }
  }

  const withPct = cleaned.map((r, idx) => ({
    ...r,
    budgetSharePct: shares[idx],
  }));

  const hasBudget = typeof totalBudget === 'number' && Number.isFinite(totalBudget) && totalBudget > 0;
  let allocatedSum = 0;
  return withPct.map(({ rawWeight: _rw, ...role }, idx) => {
    if (!hasBudget) {
      return { ...role, allocatedBudget: null };
    }
    const isLast = idx === withPct.length - 1;
    const allocatedBudget = isLast
      ? Math.max(0, totalBudget - allocatedSum)
      : Math.round((totalBudget * role.budgetSharePct) / 100);
    allocatedSum += allocatedBudget;
    return { ...role, allocatedBudget };
  });
}

export function analyzeProjectNeeds(session) {
  const brief = session?.approvedBrief ?? session?.structuredBrief ?? {};
  const memory = session?.projectMemory ?? {};
  const excludedSet = new Set(
    (Array.isArray(memory.excludedFeatures) ? memory.excludedFeatures : [])
      .map((item) => String(item).trim().toLowerCase())
      .filter(Boolean),
  );

  const rawPlatforms = Array.isArray(brief.platforms)
    ? brief.platforms
    : Array.isArray(memory.platforms)
      ? memory.platforms
      : [];
  const platforms = rawPlatforms.map((p) => String(p).trim().toLowerCase()).filter(Boolean);

  const coreFeatures = (Array.isArray(brief.coreFeatures) ? brief.coreFeatures : []).filter(
    (f) => !excludedSet.has(String(f).trim().toLowerCase()),
  );
  const recommendedSkills = Array.isArray(brief.recommendedSkills) ? brief.recommendedSkills : [];
  const integrations = Array.isArray(brief.integrations)
    ? brief.integrations
    : Array.isArray(memory?.confirmedFacts?.integrations)
      ? memory.confirmedFacts.integrations
      : [];
  const milestonesText = Array.isArray(brief.milestones)
    ? brief.milestones
        .map((m) => `${m?.title ?? ''} ${(m?.deliverables ?? []).join(' ')}`)
        .join(' ')
    : '';
  const additionalReqs = Array.isArray(memory.additionalRequirements)
    ? memory.additionalRequirements.join(' ')
    : '';

  const rawCorpus = [
    brief.projectTitle ?? session?.title ?? '',
    brief.summary ?? '',
    brief.problemStatement ?? '',
    session?.rawIdea ?? '',
    coreFeatures.join(' '),
    recommendedSkills.join(' '),
    integrations.join(' '),
    milestonesText,
    additionalReqs,
  ]
    .join(' ')
    .toLowerCase();

  // Strip negated phrases and responsive modifiers before detecting genuine engineering tracks.
  const negationPattern = '(?:no|without|not|skip|exclude)\\s+(?:a\\s+|an\\s+|any\\s+|separate\\s+|dedicated\\s+)?';
  const sanitizedForMobile = rawCorpus
    .replace(new RegExp(`\\b${negationPattern}(?:mobile\\s+app|ios|android|native\\s+app)\\b`, 'g'), ' ')
    .replace(/\bmobile[\s-]*(responsive|friendly|ready|view|layout|breakpoint|browser)\b/g, ' ');

  const sanitizedForWeb = rawCorpus.replace(
    new RegExp(`\\b${negationPattern}(?:website|web\\s+app|web\\s+portal|frontend|front-end|dashboard|portal|storefront)\\b`, 'g'),
    ' ',
  );

  const sanitizedForBackend = rawCorpus.replace(
    new RegExp(`\\b${negationPattern}(?:backend|back-end|server|database|api)\\b`, 'g'),
    ' ',
  );

  const sanitizedForAi = rawCorpus.replace(
    new RegExp(`\\b${negationPattern}(?:ai|llm|machine\\s+learning|ml|chatbot|rag|ai\\s+agent)\\b`, 'g'),
    ' ',
  );

  const sanitizedForDesign = rawCorpus.replace(
    new RegExp(`\\b${negationPattern}(?:figma|ui\\/ux|ux\\/ui|ui\\s+design|ux\\s+design|ui\\/ux\\s+designer|designer|design\\s+system|wireframes?|prototypes?|mockups?)\\b`, 'g'),
    ' ',
  );

  const sanitizedForQaDevops = rawCorpus.replace(
    new RegExp(`\\b${negationPattern}(?:qa|testing|qa\\s+engineer|automated\\s+testing|devops|ci\\/cd|kubernetes|terraform|security\\s+audit)\\b`, 'g'),
    ' ',
  );

  const needsMobile =
    platforms.some((p) => ['mobile_app', 'mobile', 'ios', 'android'].includes(p)) ||
    /\b(react native|flutter|swift|kotlin|ios|android|mobile app|mobile application|app store|play store|expo)\b/.test(
      sanitizedForMobile,
    );

  const needsWebFrontend =
    platforms.some((p) =>
      ['website', 'web', 'web_app', 'webapp', 'saas', 'dashboard', 'portal', 'ecommerce'].includes(p),
    ) ||
    /\b(react(?:\.?js)?(?!\s+native)|next\.?js|vue|angular|svelte|tailwind|html|css|frontend|front-end|web app|web portal|website|storefront|landing page|admin panel|dashboard)\b/.test(
      sanitizedForWeb,
    );

  const needsBackend =
    platforms.some((p) => ['backend', 'api', 'saas', 'ecommerce'].includes(p)) ||
    /\b(backend|back-end|node\.?js|express|nest\.?js|django|fastapi|flask|spring|rails|laravel|postgres|postgresql|mysql|mongodb|prisma|redis|supabase|firebase|database|schema|auth|authentication|login|oauth|jwt|stripe|razorpay|paypal|escrow|webhook|rest api|graphql|api server|checkout|cart|booking|e-commerce|ecommerce|multi-tenant|saas|cms|crud)\b/.test(
      sanitizedForBackend,
    );

  const needsAiMl = /\b(ai|llm|openai|gemini|anthropic|claude|langchain|rag|vector|pgvector|embedding|machine learning|deep learning|nlp|computer vision|chatbot|ai agent|fine-?tun|pytorch|tensorflow|scikit)\b/.test(
    sanitizedForAi,
  );

  const needsDesign = /\b(figma|ui\/ux|ux\/ui|ui design|ux design|design system|wireframe|wireframes|prototype|prototyping|brand identity|mockup|mockups|adobe xd|sketch)\b/.test(
    sanitizedForDesign,
  );

  const skillsLower = recommendedSkills.map((s) => String(s).toLowerCase()).join(' ');
  const needsQaDevops =
    /\b(devops|kubernetes|k8s|terraform|ci\/cd|github actions|qa engineer|automated testing|playwright|cypress|selenium|load testing|penetration testing|security audit)\b/.test(
      sanitizedForQaDevops,
    ) ||
    (/\b(docker|aws|gcp|azure)\b/.test(skillsLower) &&
      /\b(docker|kubernetes|ci\/cd|devops|cloud infrastructure|microservices|staging|deployment pipeline)\b/.test(
        sanitizedForQaDevops,
      ));

  const hasStaticOnlyHint =
    needsWebFrontend &&
    !needsBackend &&
    !needsMobile &&
    !needsAiMl &&
    /\b(static|landing page|brochure|portfolio|marketing site|showcase)\b/.test(rawCorpus);

  const resolvedWeb =
    needsWebFrontend || (!needsMobile && !needsBackend && !needsAiMl && platforms.length === 0);
  const resolvedBackend = hasStaticOnlyHint ? false : needsBackend;

  const aiAddsSeparateTrack =
    needsAiMl && (!resolvedBackend || resolvedWeb || needsMobile);

  const trackCount = [
    resolvedWeb,
    needsMobile,
    resolvedBackend,
    aiAddsSeparateTrack,
    needsDesign,
    needsQaDevops,
  ].filter(Boolean).length;

  return {
    platforms,
    coreFeatures,
    recommendedSkills,
    needsWebFrontend: resolvedWeb,
    needsMobile,
    needsBackend: resolvedBackend,
    needsAiMl,
    needsDesign,
    needsQaDevops,
    trackCount,
    rawCorpus,
  };
}

export function determineRecommendedHiringMode({
  platforms = [],
  coreFeatures = [],
  recommendedSkills = [],
  totalBudget = null,
  needs = null,
}) {
  if (typeof totalBudget === 'number' && totalBudget > 0 && totalBudget < 2000) {
    return {
      recommendedMode: 'SINGLE',
      rationale:
        'Project budget under $2,000 is best served by a single full-stack freelancer to maximize build output without split coordination overhead.',
    };
  }

  const effectiveTracks = needs?.trackCount ?? Math.max(1, platforms.length);
  const multiPlatform =
    (needs ? needs.needsWebFrontend && needs.needsMobile : platforms.length >= 2);
  const broadMultiTrack =
    effectiveTracks >= 3 && coreFeatures.length >= 5 && (totalBudget === null || totalBudget >= 3000);
  const teamBudget =
    typeof totalBudget === 'number' && totalBudget >= 4500 && effectiveTracks >= 2;

  if (multiPlatform || broadMultiTrack || teamBudget) {
    const reasons = [];
    if (multiPlatform) reasons.push('multi-platform delivery (Web + Mobile)');
    if (broadMultiTrack) reasons.push(`${effectiveTracks} distinct engineering tracks`);
    if (teamBudget) reasons.push(`budget capacity (~$${totalBudget.toLocaleString('en-US')})`);
    return {
      recommendedMode: 'TEAM',
      rationale: `Building a focused team fits ${reasons.join(', ')}, keeping only the specialist roles required for these tracks.`,
    };
  }

  return {
    recommendedMode: 'SINGLE',
    rationale:
      'Focused scope and single-track deliverables match well with a single versatile freelancer (you can switch to Build Team anytime).',
  };
}

export function buildDeterministicTeamPlan({ session, requestedMode = 'AUTO' }) {
  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const memory = session.projectMemory ?? {};
  const needs = analyzeProjectNeeds(session);
  const timeline = brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks';
  const budgetText =
    brief.clientTargetBudget ?? memory?.confirmedFacts?.budget ?? session.budgetHint ?? brief.estimatedBudgetRange;
  const totalBudget = resolveBudgetNumeric(budgetText);

  const recommendation = determineRecommendedHiringMode({
    platforms: needs.platforms,
    coreFeatures: needs.coreFeatures,
    recommendedSkills: needs.recommendedSkills,
    totalBudget,
    needs,
  });

  const hiringMode =
    requestedMode === 'SINGLE' || requestedMode === 'TEAM'
      ? requestedMode
      : recommendation.recommendedMode;

  if (hiringMode === 'SINGLE') {
    let title = 'Full-Stack Developer';
    let fallbackSkills = ['React', 'TypeScript', 'Node.js', 'PostgreSQL'];
    if (needs.needsMobile && !needs.needsWebFrontend && !needs.needsBackend) {
      title = 'Mobile App Developer';
      fallbackSkills = ['React Native', 'TypeScript', 'REST APIs', 'PostgreSQL'];
    } else if (!needs.needsWebFrontend && !needs.needsMobile && needs.needsAiMl) {
      title = needs.needsBackend ? 'Backend & AI Engineer' : 'AI / ML Engineer';
      fallbackSkills = ['Python', 'FastAPI', 'LLM Integration', 'PostgreSQL'];
    } else if (!needs.needsWebFrontend && !needs.needsMobile && needs.needsBackend) {
      title = 'Backend Developer';
      fallbackSkills = ['Node.js', 'PostgreSQL', 'REST APIs'];
    } else if (needs.needsWebFrontend && !needs.needsBackend && !needs.needsMobile) {
      title =
        needs.needsDesign && !/\b(react|next|vue|angular|html|css|frontend)\b/.test(needs.rawCorpus)
          ? 'UI/UX Designer'
          : 'Frontend Developer';
      fallbackSkills =
        title === 'UI/UX Designer'
          ? ['Figma', 'UI/UX Design', 'Prototyping']
          : ['React', 'TypeScript', 'Tailwind CSS'];
    }

    const responsibilities = `Own end-to-end architecture, implementation, testing, and deployment for ${
      brief.projectTitle ?? session.title
    }.`;
    const skills =
      needs.recommendedSkills.length > 0
        ? needs.recommendedSkills.slice(0, 7)
        : fallbackSkills;

    return {
      hiringMode: 'SINGLE',
      recommendedMode: recommendation.recommendedMode,
      totalBudget,
      needs,
      planRationale:
        requestedMode === 'SINGLE'
          ? 'Configured for a single end-to-end freelancer owning all milestones and deliverables.'
          : recommendation.rationale,
      roles: normalizeTeamRoles(
        [
          {
            title,
            responsibilities,
            requiredSkills: skills,
            budgetSharePct: 100,
            estimatedDuration: timeline,
          },
        ],
        totalBudget,
        timeline,
      ),
      aiProvider: 'verifylog-team-planner',
    };
  }

  // TEAM mode: add ONLY the specialist roles genuinely required by the project scope
  const rawRoles = [];
  if (needs.needsWebFrontend) {
    rawRoles.push({
      title: 'Frontend Developer',
      responsibilities:
        'Build responsive user interfaces, client workflows, state management, and API consumption.',
      requiredSkills: filterSkillsByKeywords(needs.recommendedSkills, FRONTEND_SKILLS, [
        'React',
        'TypeScript',
        'Tailwind CSS',
      ]),
      budgetSharePct: needs.needsMobile ? 30 : 45,
      estimatedDuration: timeline,
    });
  }

  if (needs.needsMobile) {
    rawRoles.push({
      title: 'Mobile App Developer',
      responsibilities:
        'Develop cross-platform/native mobile screens, offline sync, push notifications, and store builds.',
      requiredSkills: filterSkillsByKeywords(needs.recommendedSkills, MOBILE_SKILLS, [
        'React Native',
        'TypeScript',
        'iOS / Android',
      ]),
      budgetSharePct: needs.needsWebFrontend ? 30 : 45,
      estimatedDuration: timeline,
    });
  }

  const mergeAiIntoBackend =
    needs.needsBackend &&
    needs.needsAiMl &&
    ((typeof totalBudget === 'number' && totalBudget < 6000) ||
      (!needs.needsWebFrontend && !needs.needsMobile));

  if (needs.needsBackend) {
    rawRoles.push({
      title: mergeAiIntoBackend ? 'Backend & AI Engineer' : 'Backend Developer',
      responsibilities: mergeAiIntoBackend
        ? 'Design database schema, secure APIs, authentication, and integrate AI/LLM pipelines.'
        : 'Design PostgreSQL schema, secure authentication, business APIs, integrations, and data reliability.',
      requiredSkills: filterSkillsByKeywords(
        needs.recommendedSkills,
        mergeAiIntoBackend ? [...BACKEND_SKILLS, ...AI_ML_SKILLS] : BACKEND_SKILLS,
        mergeAiIntoBackend
          ? ['Node.js', 'Python', 'PostgreSQL', 'LLM Integration']
          : ['Node.js', 'PostgreSQL', 'REST APIs'],
      ),
      budgetSharePct: needs.needsDesign ? 35 : 45,
      estimatedDuration: timeline,
    });
  }

  if (needs.needsAiMl && !mergeAiIntoBackend) {
    rawRoles.push({
      title: 'AI / ML Engineer',
      responsibilities:
        'Build, evaluate, and integrate AI workflows, prompt/RAG pipelines, and model guardrails.',
      requiredSkills: filterSkillsByKeywords(needs.recommendedSkills, AI_ML_SKILLS, [
        'Python',
        'LLM Integration',
        'RAG',
      ]),
      budgetSharePct: 30,
      estimatedDuration: timeline,
    });
  }

  if (needs.needsDesign) {
    rawRoles.push({
      title: 'UI/UX Designer',
      responsibilities:
        'Create user flows, interactive Figma prototypes, design tokens, and responsive component specs.',
      requiredSkills: filterSkillsByKeywords(needs.recommendedSkills, DESIGN_SKILLS, [
        'Figma',
        'UI/UX Design',
        'Design Systems',
      ]),
      budgetSharePct: 20,
      estimatedDuration: timeline,
    });
  }

  if (needs.needsQaDevops) {
    rawRoles.push({
      title: 'QA & DevOps Engineer',
      responsibilities:
        'Set up CI/CD pipelines, end-to-end verification tests, staging environments, and security hardening.',
      requiredSkills: filterSkillsByKeywords(needs.recommendedSkills, QA_DEVOPS_SKILLS, [
        'Automated Testing',
        'Docker',
        'CI/CD',
      ]),
      budgetSharePct: 20,
      estimatedDuration: timeline,
    });
  }

  // Do not invent unrequested roles on single-track briefs; only add a fallback if somehow empty.
  if (rawRoles.length === 0) {
    rawRoles.push(
      {
        title: 'Frontend Developer',
        responsibilities: 'Build responsive user interfaces and client workflows.',
        requiredSkills: ['React', 'TypeScript', 'Tailwind CSS'],
        budgetSharePct: 50,
        estimatedDuration: timeline,
      },
      {
        title: 'Backend Developer',
        responsibilities: 'Build core APIs, database schema, and authentication.',
        requiredSkills: ['Node.js', 'PostgreSQL', 'REST APIs'],
        budgetSharePct: 50,
        estimatedDuration: timeline,
      },
    );
  }

  const finalRoles = rawRoles.slice(0, 5);
  return {
    hiringMode: 'TEAM',
    recommendedMode: recommendation.recommendedMode,
    totalBudget,
    needs,
    planRationale:
      requestedMode === 'TEAM' && recommendation.recommendedMode !== 'TEAM'
        ? `Scoped strictly to ${finalRoles.length} needed roles (${finalRoles.map((r) => r.title).join(', ')}) for your project.`
        : `Scoped strictly to the ${finalRoles.length} roles needed for this project (${finalRoles.map((r) => r.title).join(', ')}).`,
    roles: normalizeTeamRoles(finalRoles, totalBudget, timeline),
    aiProvider: 'verifylog-team-planner',
  };
}

function extractJsonObject(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

function classifyRoleDomain(role) {
  const title = String(role?.title ?? '').toLowerCase();
  const text = `${title} ${String(role?.responsibilities ?? '').toLowerCase()}`;

  if (
    /\b(project manager|scrum master|product manager|product owner|business analyst|marketing|seo|copywriter|content writer|sales|coordinator|account manager|consultant)\b/.test(
      title,
    )
  ) {
    return 'NON_BUILD_FILLER';
  }
  if (/\b(frontend|front-end|react developer|next\.?js|ui developer|web developer)\b/.test(title)) {
    return 'FRONTEND';
  }
  if (/\b(ui\/ux|ux\/ui|designer|ui designer|ux designer|graphic)\b/.test(title)) {
    return 'DESIGN';
  }
  if (/\b(qa|quality assurance|tester|test engineer|devops|sre|cloud|infrastructure|security engineer)\b/.test(title)) {
    return 'QA_DEVOPS';
  }
  if (/\b(mobile|ios|android|react native|flutter|swift|kotlin)\b/.test(title)) {
    return 'MOBILE';
  }
  if (/\b(ai|ml|machine learning|llm|data scientist|nlp)\b/.test(title) && !/\bbackend\b/.test(title)) {
    return 'AI_ML';
  }
  if (/\b(backend|back-end|api|database|server|node\.?js|django|fastapi|python)\b/.test(title)) {
    return 'BACKEND';
  }
  if (/\b(full-?stack)\b/.test(title) || /\bfull[- ]stack\b/.test(text)) {
    return 'FULLSTACK';
  }
  return 'OTHER';
}

export function filterLlmRolesToProjectNeeds(rawRoles, baseline) {
  const needs = baseline.needs;
  if (!Array.isArray(rawRoles) || rawRoles.length === 0) return [];
  if (baseline.hiringMode === 'SINGLE') {
    const first = rawRoles[0];
    const domain = classifyRoleDomain(first);
    if (domain === 'NON_BUILD_FILLER') return [];
    return [first];
  }

  const allowedRoleTitles = new Set(baseline.roles.map((r) => r.title.toLowerCase()));
  const seenDomains = new Set();
  const seenTitles = new Set();
  const filtered = [];
  const maxRoles = Math.max(baseline.roles.length === 1 ? 1 : 2, Math.min(5, baseline.roles.length));

  for (const role of rawRoles) {
    if (!role || typeof role.title !== 'string' || !role.title.trim()) continue;
    const normalizedTitle = role.title.trim().toLowerCase();
    if (seenTitles.has(normalizedTitle)) continue;

    const domain = classifyRoleDomain(role);
    if (domain === 'NON_BUILD_FILLER') continue;
    if (domain === 'FULLSTACK' && (needs.needsWebFrontend || needs.needsBackend)) continue;
    if (domain === 'DESIGN' && !needs.needsDesign && !allowedRoleTitles.has('ui/ux designer')) continue;
    if (domain === 'QA_DEVOPS' && !needs.needsQaDevops && !allowedRoleTitles.has('qa & devops engineer')) continue;
    if (domain === 'MOBILE' && !needs.needsMobile) continue;
    if (domain === 'FRONTEND' && !needs.needsWebFrontend) continue;
    if (domain === 'BACKEND' && !needs.needsBackend && !needs.needsAiMl) continue;
    if (domain === 'AI_ML' && !needs.needsAiMl) continue;
    if (domain === 'OTHER' && !allowedRoleTitles.has(normalizedTitle)) continue;

    if (seenDomains.has(domain)) continue;
    seenDomains.add(domain);
    seenTitles.add(normalizedTitle);
    filtered.push(role);

    if (filtered.length >= maxRoles) break;
  }

  return filtered;
}

async function callTeamPlannerLlm(payloadObj) {
  const userContent = JSON.stringify(payloadObj);
  if (env.geminiApiKey) {
    const models = Array.from(
      new Set([env.geminiModel, 'gemini-2.5-flash', 'gemini-flash-lite-latest'].filter(Boolean)),
    );
    for (const model of models) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model,
        )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: TEAM_PLANNER_SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: { temperature: 0.15, responseMimeType: 'application/json' },
          }),
          signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) continue;
        const data = await res.json();
        const text = (data?.candidates?.[0]?.content?.parts ?? [])
          .map((p) => p?.text || '')
          .join('\n');
        const parsed = extractJsonObject(text);
        if (parsed?.roles?.length) return { parsed, provider: `gemini:${model}` };
      } catch {
        // try next model
      }
    }
  }

  if (env.openaiApiKey) {
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: env.openaiModel || 'gpt-4o-mini',
          temperature: 0.15,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: TEAM_PLANNER_SYSTEM_PROMPT },
            { role: 'user', content: userContent },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.choices?.[0]?.message?.content ?? '';
        const parsed = extractJsonObject(text);
        if (parsed?.roles?.length) {
          return { parsed, provider: `openai:${env.openaiModel || 'gpt-4o-mini'}` };
        }
      }
    } catch {
      // fall back to deterministic planner
    }
  }

  return null;
}

export async function planProjectTeam({ session, requestedMode = 'AUTO' }) {
  const baseline = buildDeterministicTeamPlan({ session, requestedMode });
  const { needs: _needs, ...publicBaseline } = baseline;
  if (!env.geminiApiKey && !env.openaiApiKey) return publicBaseline;

  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const llmResult = await callTeamPlannerLlm({
    projectTitle: brief.projectTitle ?? session.title,
    summary: brief.summary ?? session.rawIdea,
    platforms: brief.platforms ?? baseline.needs.platforms,
    coreFeatures: baseline.needs.coreFeatures,
    recommendedSkills: baseline.needs.recommendedSkills,
    totalBudget: baseline.totalBudget,
    estimatedTimeline: brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks',
    hiringMode: baseline.hiringMode,
    detectedProjectTracks: {
      webFrontend: baseline.needs.needsWebFrontend,
      mobileApp: baseline.needs.needsMobile,
      backendApiDatabase: baseline.needs.needsBackend,
      aiMl: baseline.needs.needsAiMl,
      explicitUiUxDesign: baseline.needs.needsDesign,
      explicitQaDevops: baseline.needs.needsQaDevops,
    },
    allowedBaselineRoles: baseline.roles.map((r) => r.title),
  });

  if (!llmResult?.parsed?.roles?.length) return publicBaseline;

  const scopedLlmRoles = filterLlmRolesToProjectNeeds(llmResult.parsed.roles, baseline);
  const normalized = normalizeTeamRoles(
    scopedLlmRoles,
    baseline.totalBudget,
    brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks',
  );
  if (normalized.length === 0) return publicBaseline;
  if (baseline.hiringMode === 'TEAM' && normalized.length < 2) return publicBaseline;

  return {
    ...publicBaseline,
    roles: normalized,
    planRationale:
      typeof llmResult.parsed.planRationale === 'string' && llmResult.parsed.planRationale.trim()
        ? llmResult.parsed.planRationale.trim()
        : publicBaseline.planRationale,
    aiProvider: llmResult.provider,
  };
}
