import { env } from '../../config/env.js';
import { parseBudgetRange } from './freelancerMatcher.js';

const TEAM_PLANNER_SYSTEM_PROMPT = `You are the VerifyLog AI Project Staffing & Team Architect.

Given an approved project brief, budget target, timeline, and requested hiring mode ("SINGLE" or "TEAM"), produce a practical staffing plan.

Rules:
- If hiringMode is "SINGLE", return exactly 1 cohesive lead role (e.g., "Full-Stack Developer" or "Mobile App Developer") with budgetSharePct: 100.
- If hiringMode is "TEAM", return 2 to 5 distinct specialist roles matched strictly to the project scope and budget (e.g., "Frontend Developer", "Backend Developer", "Mobile App Developer", "UI/UX Designer", "QA & DevOps Engineer").
- Never invent unnecessary roles if the budget or scope does not call for them.
- Each role must include concise responsibilities, 3-6 concrete requiredSkills, and budgetSharePct (all roles MUST sum to 100).
- Respond ONLY with valid JSON:
{
  "planRationale": "1-2 sentence explanation referencing scope, platforms, and budget.",
  "roles": [
    {
      "title": "Frontend Developer",
      "responsibilities": "Build responsive web UI, state management, and API integration.",
      "requiredSkills": ["React", "TypeScript", "Tailwind CSS"],
      "budgetSharePct": 45,
      "estimatedDuration": "3 weeks"
    }
  ]
}`;

const FRONTEND_SKILLS = ['react', 'next', 'typescript', 'javascript', 'tailwind', 'css', 'html', 'vue', 'ui'];
const BACKEND_SKILLS = ['node', 'express', 'postgresql', 'postgres', 'prisma', 'sql', 'mongodb', 'python', 'django', 'fastapi', 'api', 'auth', 'stripe', 'payment', 'redis'];
const MOBILE_SKILLS = ['react native', 'flutter', 'ios', 'android', 'swift', 'kotlin', 'mobile'];
const DESIGN_SKILLS = ['figma', 'ui/ux', 'ui', 'ux', 'design', 'wireframe', 'prototype'];
const QA_DEVOPS_SKILLS = ['docker', 'aws', 'gcp', 'ci/cd', 'kubernetes', 'testing', 'playwright', 'jest', 'qa', 'devops'];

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
  let pctSum = 0;
  const withPct = cleaned.map((r, idx) => {
    const isLast = idx === cleaned.length - 1;
    const pct = isLast
      ? Math.max(1, 100 - pctSum)
      : Math.max(1, Math.round((r.rawWeight / totalWeight) * 100));
    pctSum += pct;
    return { ...r, budgetSharePct: pct };
  });

  // Guard rounding overflow if any preceding role rounded up
  if (pctSum !== 100 && withPct.length > 0) {
    const diff = 100 - pctSum;
    withPct[withPct.length - 1].budgetSharePct = Math.max(
      1,
      withPct[withPct.length - 1].budgetSharePct + diff,
    );
  }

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

export function determineRecommendedHiringMode({
  platforms = [],
  coreFeatures = [],
  recommendedSkills = [],
  totalBudget = null,
}) {
  if (typeof totalBudget === 'number' && totalBudget > 0 && totalBudget < 2000) {
    return {
      recommendedMode: 'SINGLE',
      rationale:
        'Project budget under $2,000 is best served by a single full-stack freelancer to maximize build output without split coordination overhead.',
    };
  }

  const multiPlatform = platforms.length >= 2;
  const broadScope = coreFeatures.length >= 6 || recommendedSkills.length >= 5;
  const teamBudget = typeof totalBudget === 'number' && totalBudget >= 4500;

  if (multiPlatform || broadScope || teamBudget) {
    const reasons = [];
    if (multiPlatform) reasons.push(`multi-platform delivery (${platforms.join(' + ')})`);
    if (broadScope) reasons.push(`${coreFeatures.length || recommendedSkills.length} scoped modules/skills`);
    if (teamBudget) reasons.push(`budget capacity (~$${totalBudget.toLocaleString('en-US')})`);
    return {
      recommendedMode: 'TEAM',
      rationale: `Building a focused multi-role team fits ${reasons.join(', ')}, letting specialists execute frontend, backend, and quality tracks in parallel.`,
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
  const platforms = Array.isArray(brief.platforms)
    ? brief.platforms
    : Array.isArray(memory.platforms)
      ? memory.platforms
      : ['website'];
  const coreFeatures = Array.isArray(brief.coreFeatures) ? brief.coreFeatures : [];
  const recommendedSkills = Array.isArray(brief.recommendedSkills) ? brief.recommendedSkills : [];
  const timeline = brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks';
  const budgetText =
    brief.clientTargetBudget ?? memory?.confirmedFacts?.budget ?? session.budgetHint ?? brief.estimatedBudgetRange;
  const totalBudget = resolveBudgetNumeric(budgetText);

  const recommendation = determineRecommendedHiringMode({
    platforms,
    coreFeatures,
    recommendedSkills,
    totalBudget,
  });

  const hiringMode =
    requestedMode === 'SINGLE' || requestedMode === 'TEAM'
      ? requestedMode
      : recommendation.recommendedMode;

  if (hiringMode === 'SINGLE') {
    const onlyMobile = platforms.length === 1 && platforms[0] === 'mobile_app';
    const title = onlyMobile ? 'Mobile App Developer' : 'Full-Stack Developer';
    const responsibilities = `Own end-to-end architecture, implementation, testing, and deployment for ${
      brief.projectTitle ?? session.title
    }.`;
    const skills =
      recommendedSkills.length > 0
        ? recommendedSkills.slice(0, 7)
        : onlyMobile
          ? ['React Native', 'TypeScript', 'REST APIs', 'PostgreSQL']
          : ['React', 'TypeScript', 'Node.js', 'PostgreSQL'];

    return {
      hiringMode: 'SINGLE',
      recommendedMode: recommendation.recommendedMode,
      totalBudget,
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

  // TEAM mode: assemble tailored roles based on platforms, skills, features, and budget
  const corpus = `${brief.summary ?? ''} ${coreFeatures.join(' ')} ${recommendedSkills.join(' ')}`.toLowerCase();
  const hasMobile = platforms.includes('mobile_app') || /mobile|react native|flutter|ios|android/.test(corpus);
  const hasWeb = platforms.includes('website') || !hasMobile || /web|frontend|react|next|dashboard/.test(corpus);
  const wantsDesign =
    (typeof totalBudget === 'number' && totalBudget >= 5000) ||
    /figma|ui\/ux|design system|wireframe/.test(corpus);
  const wantsQaDevops =
    (typeof totalBudget === 'number' && totalBudget >= 8000) ||
    /devops|docker|aws|ci\/cd|qa|automated test/.test(corpus);

  const rawRoles = [];
  if (hasWeb) {
    rawRoles.push({
      title: 'Frontend Developer',
      responsibilities:
        'Build responsive user interfaces, client workflows, state management, and API consumption.',
      requiredSkills: filterSkillsByKeywords(recommendedSkills, FRONTEND_SKILLS, [
        'React',
        'TypeScript',
        'Tailwind CSS',
      ]),
      budgetSharePct: hasMobile ? 30 : 45,
      estimatedDuration: timeline,
    });
  }

  if (hasMobile) {
    rawRoles.push({
      title: 'Mobile App Developer',
      responsibilities:
        'Develop cross-platform/native mobile screens, offline sync, push notifications, and store builds.',
      requiredSkills: filterSkillsByKeywords(recommendedSkills, MOBILE_SKILLS, [
        'React Native',
        'TypeScript',
        'iOS / Android',
      ]),
      budgetSharePct: hasWeb ? 30 : 45,
      estimatedDuration: timeline,
    });
  }

  rawRoles.push({
    title: 'Backend Developer',
    responsibilities:
      'Design PostgreSQL schema, secure authentication, business APIs, integrations, and escrow/data reliability.',
    requiredSkills: filterSkillsByKeywords(recommendedSkills, BACKEND_SKILLS, [
      'Node.js',
      'PostgreSQL',
      'REST APIs',
    ]),
    budgetSharePct: wantsDesign ? 35 : 45,
    estimatedDuration: timeline,
  });

  if (wantsDesign) {
    rawRoles.push({
      title: 'UI/UX Designer',
      responsibilities:
        'Create user flows, interactive Figma prototypes, design tokens, and responsive component specs.',
      requiredSkills: filterSkillsByKeywords(recommendedSkills, DESIGN_SKILLS, [
        'Figma',
        'UI/UX Design',
        'Design Systems',
      ]),
      budgetSharePct: 15,
      estimatedDuration: timeline,
    });
  }

  if (wantsQaDevops) {
    rawRoles.push({
      title: 'QA & DevOps Engineer',
      responsibilities:
        'Set up CI/CD pipelines, end-to-end verification tests, staging environments, and security hardening.',
      requiredSkills: filterSkillsByKeywords(recommendedSkills, QA_DEVOPS_SKILLS, [
        'Automated Testing',
        'Docker',
        'CI/CD',
      ]),
      budgetSharePct: 15,
      estimatedDuration: timeline,
    });
  }

  return {
    hiringMode: 'TEAM',
    recommendedMode: recommendation.recommendedMode,
    totalBudget,
    planRationale:
      requestedMode === 'TEAM' && recommendation.recommendedMode !== 'TEAM'
        ? `Split into ${rawRoles.length} specialized roles (${rawRoles.map((r) => r.title).join(', ')}) per your team preference.`
        : recommendation.rationale,
    roles: normalizeTeamRoles(rawRoles, totalBudget, timeline),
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
            generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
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
  return null;
}

export async function planProjectTeam({ session, requestedMode = 'AUTO' }) {
  const baseline = buildDeterministicTeamPlan({ session, requestedMode });
  if (!env.geminiApiKey) return baseline;

  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const llmResult = await callTeamPlannerLlm({
    projectTitle: brief.projectTitle ?? session.title,
    summary: brief.summary ?? session.rawIdea,
    platforms: brief.platforms ?? ['website'],
    coreFeatures: brief.coreFeatures ?? [],
    recommendedSkills: brief.recommendedSkills ?? [],
    totalBudget: baseline.totalBudget,
    estimatedTimeline: brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks',
    hiringMode: baseline.hiringMode,
  });

  if (!llmResult?.parsed?.roles?.length) return baseline;

  const rawRoles =
    baseline.hiringMode === 'SINGLE'
      ? [llmResult.parsed.roles[0]]
      : llmResult.parsed.roles.slice(0, 5);
  const normalized = normalizeTeamRoles(
    rawRoles,
    baseline.totalBudget,
    brief.estimatedTimeline ?? session.timelineHint ?? '4 - 6 weeks',
  );
  if (normalized.length === 0) return baseline;
  if (baseline.hiringMode === 'TEAM' && normalized.length < 2) return baseline;

  return {
    ...baseline,
    roles: normalized,
    planRationale:
      typeof llmResult.parsed.planRationale === 'string' && llmResult.parsed.planRationale.trim()
        ? llmResult.parsed.planRationale.trim()
        : baseline.planRationale,
    aiProvider: llmResult.provider,
  };
}
