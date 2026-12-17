import { AvailabilityStatus } from '@prisma/client';
import { env } from '../../config/env.js';

const SKILL_ALIASES = new Map([
  ['react', ['react', 'reactjs', 'react.js', 'next', 'nextjs', 'next.js']],
  ['typescript', ['typescript', 'ts']],
  ['javascript', ['javascript', 'js', 'es6']],
  ['node.js', ['node', 'nodejs', 'node.js', 'express', 'expressjs', 'nestjs']],
  ['postgresql', ['postgres', 'postgresql', 'sql', 'prisma', 'supabase']],
  ['mongodb', ['mongo', 'mongodb', 'mongoose']],
  ['python', ['python', 'fastapi', 'django', 'flask']],
  ['mobile', ['react native', 'flutter', 'ios', 'android', 'swift', 'kotlin', 'mobile']],
  ['payments', ['stripe', 'razorpay', 'upi', 'payment', 'payments', 'escrow', 'checkout']],
  ['ai', ['ai', 'llm', 'gemini', 'openai', 'langchain', 'rag', 'machine learning', 'ml']],
  ['ui/ux', ['ui/ux', 'ui', 'ux', 'figma', 'tailwind', 'tailwindcss', 'css', 'design']],
  ['devops', ['docker', 'aws', 'gcp', 'azure', 'ci/cd', 'kubernetes', 'devops']],
]);

const MATCHER_SYSTEM_PROMPT = `You are the VerifyLog Freelancer Matching Agent (Phase 3).

Your job is to evaluate shortlisted freelancers against an approved client Project Brief and produce transparent, accurate, explainable rankings.

Strict rules:
- Base EVERY claim strictly on the candidate fields and deterministic pre-computed scores provided in the prompt.
- NEVER invent past projects, ratings, skills, certifications, or rates that are not in the candidate's profile.
- Keep matchScore within +/- 8 points of the deterministicScore and always between 15 and 99.
- Write concise, practical explanations (2 sentences) explaining WHY this candidate fits (matched skills, domain relevance, experience, rate/availability fit) and noting any skill gaps honestly.
- Output 2-3 short fitHighlights per candidate.

Respond ONLY with valid JSON:
{
  "rankings": [
    {
      "freelancerProfileId": "exact id from input",
      "adjustedScore": 86,
      "explanation": "2-sentence grounded explanation.",
      "fitHighlights": ["Highlight 1", "Highlight 2"]
    }
  ]
}`;

function clamp(num, min, max) {
  return Math.max(min, Math.min(max, num));
}

function normalizeToken(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9.+#/\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsSkillTerm(haystack, term) {
  if (!haystack || !term) return false;
  if (haystack === term) return true;
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(term)}(?:$|[^a-z0-9])`, 'i');
  return pattern.test(haystack);
}

function expandSkillKeywords(skill) {
  const norm = normalizeToken(skill);
  const keywords = new Set([norm]);
  for (const [, aliases] of SKILL_ALIASES.entries()) {
    if (aliases.some((alias) => containsSkillTerm(norm, alias) || containsSkillTerm(alias, norm))) {
      for (const alias of aliases) {
        keywords.add(alias);
      }
    }
  }
  return Array.from(keywords).filter((k) => k.length >= 2);
}

function parseNumberToken(raw, unit = '') {
  const numeric = Number(String(raw).replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const normalizedUnit = String(unit || '').trim().toLowerCase();
  if (normalizedUnit === 'k') return numeric * 1000;
  if (normalizedUnit.startsWith('lakh') || normalizedUnit.startsWith('lac')) {
    return numeric * 100000;
  }
  if (normalizedUnit === 'cr' || normalizedUnit.startsWith('crore')) {
    return numeric * 10000000;
  }
  return numeric;
}

/**
 * Extracts a numeric min/max budget from text like "$5,000 - $12,000", "5k-10k", or "2 lakhs".
 */
export function parseBudgetRange(budgetText) {
  if (!budgetText || typeof budgetText !== 'string') return null;
  const text = budgetText
    .trim()
    .replace(
      /(?:[$₹€£]\s*)?\d[\d,]*(?:\.\d+)?\s*(?:\/\s*(?:hr|hrs|hour|hours|wk|week|mo|month)|per\s+(?:hour|hr|week|month))\b/gi,
      ' ',
    )
    .trim();
  if (!text || /not\s+specified|not\s+decided|flexible|tbd/i.test(text)) {
    return null;
  }

  const currency = /₹|inr|rs\.?|lakh|lakhs|lac|lacs|crore|crores|\bcr\b/i.test(text)
    ? 'INR'
    : /€|eur/i.test(text)
      ? 'EUR'
      : /£|gbp/i.test(text)
        ? 'GBP'
        : 'USD';

  const values = [];
  const unitGroup = '(k|lakhs?|lacs?|crores?|cr)';
  const moneyRegex = new RegExp(
    `(?:(?:[$₹€£]|\\b(?:rs\\.?|inr|usd|eur|gbp))\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*${unitGroup}?(?:\\s*(?:-|–|to)\\s*(?:[$₹€£]|\\b(?:rs\\.?|inr|usd|eur|gbp))?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*${unitGroup}?)?|\\b(\\d[\\d,]*(?:\\.\\d+)?)\\s*${unitGroup}?\\s*(?:usd|inr|eur|gbp|rs\\.?|rupees?|dollars?)\\b|\\b(\\d[\\d,]*(?:\\.\\d+)?)\\s*${unitGroup}\\b)`,
    'gi',
  );

  for (const m of text.matchAll(moneyRegex)) {
    const v1 = parseNumberToken(m[1] ?? m[5] ?? m[7], m[2] ?? m[6] ?? m[8]);
    if (v1 !== null) values.push(v1);
    if (m[3]) {
      const v2 = parseNumberToken(m[3], m[4]);
      if (v2 !== null) values.push(v2);
    }
  }

  if (values.length === 0) {
    const sanitized = text.replace(
      /\b\d[\d,]*(?:\.\d+)?\s*(?:weeks?|months?|days?|years?|hours?|hrs?|milestones?|phases?|revisions?|rounds?|items?|features?)\b/gi,
      ' ',
    );
    for (const m of sanitized.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?|crores?|cr)?/gi)) {
      const v = parseNumberToken(m[1], m[2]);
      if (v !== null) values.push(v);
    }
  }

  if (values.length === 0) return null;
  if (values.length === 1) {
    return {
      min: Math.round(values[0] * 0.8),
      max: Math.round(values[0] * 1.15),
      exact: Math.round(values[0]),
      currency,
    };
  }
  const min = Math.min(values[0], values[1]);
  const max = Math.max(values[0], values[1]);
  return { min, max, exact: null, currency };
}

function parseTimelineWeeks(timelineText) {
  if (!timelineText || typeof timelineText !== 'string') return 6;
  const nums = [...timelineText.matchAll(/(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  if (nums.length === 0) return 6;
  const avg = nums.length >= 2 ? (nums[0] + nums[1]) / 2 : nums[0];
  if (/month/i.test(timelineText)) return clamp(Math.round(avg * 4.3), 2, 52);
  if (/day/i.test(timelineText)) return clamp(Math.max(1, Math.round(avg / 7)), 1, 52);
  return clamp(Math.round(avg), 1, 52);
}

function collectRequiredSkills(brief, memory) {
  const base = Array.isArray(brief?.recommendedSkills)
    ? brief.recommendedSkills.filter((s) => typeof s === 'string' && s.trim())
    : [];
  const platforms = Array.isArray(brief?.platforms)
    ? brief.platforms
    : Array.isArray(memory?.platforms)
      ? memory.platforms
      : [];

  const result = [...base];
  if (
    platforms.includes('mobile_app') &&
    !result.some((s) => /mobile|react native|flutter|ios|android/i.test(s))
  ) {
    result.push('Mobile App Development');
  }
  if (result.length === 0) {
    result.push('Full-Stack Web Development', 'REST API Design', 'PostgreSQL');
  }
  return Array.from(new Set(result.map((s) => s.trim()))).slice(0, 12);
}

function computeSkillMatch(requiredSkills, profile) {
  const profileSkills = Array.isArray(profile.skills) ? profile.skills : [];
  const normalizedProfileSkills = profileSkills.map((s) => normalizeToken(s));
  const profileText = normalizeToken(
    `${profileSkills.join(' ')} ${profile.headline ?? ''} ${profile.bio ?? ''}`,
  );

  const matchedSkills = [];
  const missingSkills = [];

  for (const reqSkill of requiredSkills) {
    const keywords = expandSkillKeywords(reqSkill);
    const directSkillHit = normalizedProfileSkills.some((ps) =>
      keywords.some((kw) => containsSkillTerm(ps, kw) || containsSkillTerm(kw, ps)),
    );
    const bioHit = keywords.some(
      (kw) =>
        (kw.length >= 3 || ['ai', 'ml', 'ui', 'ux', 'ts', 'js'].includes(kw)) &&
        containsSkillTerm(profileText, kw),
    );

    if (directSkillHit || bioHit) {
      matchedSkills.push(reqSkill);
    } else {
      missingSkills.push(reqSkill);
    }
  }

  const ratio = requiredSkills.length > 0 ? matchedSkills.length / requiredSkills.length : 0.5;
  const breadthBonus = Math.min(10, Math.floor(profileSkills.length / 2) * 2);
  const skillScore = clamp(Math.round(ratio * 90 + (matchedSkills.length > 0 ? breadthBonus : 0)), 10, 100);

  return { matchedSkills, missingSkills, skillScore };
}

function computeRateFit(profile, targetBudget, timelineWeeks) {
  const minRate = profile.hourlyRateMin ?? 0;
  const maxRate = profile.hourlyRateMax ?? minRate;
  const currency = profile.currency || 'USD';

  if (!targetBudget || minRate <= 0) {
    return {
      rateFitScore: 78,
      rateFitSummary:
        minRate > 0
          ? `$${minRate}–$${maxRate} ${currency}/hr (client target budget flexible)`
          : 'Rate flexible / not specified',
    };
  }

  if (targetBudget.currency !== currency) {
    return {
      rateFitScore: 72,
      rateFitSummary: `${minRate}–${maxRate} ${currency}/hr (compare with ${targetBudget.currency} budget)`,
    };
  }

  // Approximate affordable hourly range assuming ~25 billable hours/week across timeline.
  const estimatedHours = clamp(timelineWeeks * 25, 40, 800);
  const affordableMin = Math.max(10, Math.round(targetBudget.min / estimatedHours));
  const affordableMax = Math.max(affordableMin + 15, Math.round(targetBudget.max / estimatedHours));

  let rateFitScore = 85;
  let rateFitSummary = `${minRate}–${maxRate} ${currency}/hr aligns well with target budget`;

  if (maxRate <= affordableMax && minRate >= Math.round(affordableMin * 0.5)) {
    rateFitScore = 95;
  } else if (maxRate <= affordableMax) {
    rateFitScore = 90;
    rateFitSummary = `${minRate}–${maxRate} ${currency}/hr is comfortably within implied hourly band (~${affordableMin}–${affordableMax} ${currency}/hr)`;
  } else if (minRate <= affordableMax * 1.15) {
    rateFitScore = 76;
    rateFitSummary = `${minRate}–${maxRate} ${currency}/hr is slightly above implied hourly band (~${affordableMin}–${affordableMax} ${currency}/hr)`;
  } else {
    rateFitScore = 48;
    rateFitSummary = `${minRate}–${maxRate} ${currency}/hr exceeds implied hourly band (~${affordableMin}–${affordableMax} ${currency}/hr)`;
  }

  return { rateFitScore, rateFitSummary };
}

function computeAvailabilityFit(profile) {
  const status = profile.availabilityStatus;
  const hours = profile.weeklyHours ?? 20;

  if (status === AvailabilityStatus.AVAILABLE) {
    const score = clamp(80 + Math.min(20, Math.round((hours / 40) * 20)), 75, 100);
    return {
      availabilityScore: score,
      availabilitySummary: `Available (${hours} hrs/week)`,
    };
  }

  if (status === AvailabilityStatus.PARTIALLY_AVAILABLE) {
    const score = clamp(55 + Math.min(20, Math.round((hours / 30) * 20)), 50, 78);
    return {
      availabilityScore: score,
      availabilitySummary: `Partially available (${hours} hrs/week)`,
    };
  }

  return {
    availabilityScore: 0,
    availabilitySummary: 'Currently unavailable',
  };
}

function buildDeterministicCandidate(candidate, requiredSkills, brief, targetBudget, timelineWeeks, teamRole = null) {
  const { matchedSkills, missingSkills, skillScore } = computeSkillMatch(requiredSkills, candidate);
  const { rateFitScore, rateFitSummary } = computeRateFit(candidate, targetBudget, timelineWeeks);
  const { availabilityScore, availabilitySummary } = computeAvailabilityFit(candidate);

  const expYears = candidate.experienceYears ?? 0;
  const expBonus = Math.min(8, expYears);
  const proofBonus = (candidate.portfolioUrl ? 3 : 0) + (candidate.githubUrl || candidate.githubUsername ? 3 : 0);

  const roleContext = teamRole ? `${teamRole.title ?? ''} ${teamRole.responsibilities ?? ''}` : '';
  const briefKeywords = normalizeToken(`${brief?.projectTitle ?? ''} ${brief?.summary ?? ''} ${roleContext}`)
    .split(' ')
    .filter((w) => w.length >= 5);
  const profileCorpus = normalizeToken(`${candidate.headline ?? ''} ${candidate.bio ?? ''}`);
  const domainHits = briefKeywords.filter((kw) => profileCorpus.includes(kw)).length;
  const domainBonus = Math.min(4, domainHits * 2);

  const matchScore = clamp(
    Math.round(skillScore * 0.56 + rateFitScore * 0.2 + availabilityScore * 0.14 + expBonus + proofBonus + domainBonus),
    15,
    98,
  );

  const fitHighlights = [];
  if (matchedSkills.length > 0) {
    fitHighlights.push(`Matches ${matchedSkills.slice(0, 3).join(', ')}`);
  }
  if (expYears > 0) {
    fitHighlights.push(`${expYears}+ yrs experience`);
  }
  fitHighlights.push(availabilitySummary);
  if (candidate.githubUrl || candidate.portfolioUrl) {
    fitHighlights.push('Verified portfolio / GitHub linked');
  }

  const name = candidate.user?.fullName || 'Freelancer';
  const skillPhrase =
    matchedSkills.length > 0
      ? `matches ${matchedSkills.length} of ${requiredSkills.length} key skills (${matchedSkills.slice(0, 4).join(', ')})`
      : 'brings adjacent full-stack experience';
  const gapPhrase =
    missingSkills.length > 0
      ? ` Gaps to confirm: ${missingSkills.slice(0, 3).join(', ')}.`
      : ' Covers all listed project skills.';
  const explanation = `${name} (${candidate.headline || 'Verified Freelancer'}) ${skillPhrase} with ${expYears} years of experience and ${availabilitySummary.toLowerCase()}.${gapPhrase}`;

  return {
    freelancerProfileId: candidate.id,
    freelancerUserId: candidate.userId,
    matchScore,
    skillScore,
    rateFitScore,
    availabilityScore,
    matchedSkills,
    missingSkills,
    explanation,
    fitHighlights: fitHighlights.slice(0, 3),
    rateFitSummary,
    availabilitySummary,
    profileSnapshot: {
      fullName: name,
      headline: candidate.headline,
      bio: candidate.bio,
      skills: candidate.skills,
      experienceYears: candidate.experienceYears,
      hourlyRateMin: candidate.hourlyRateMin,
      hourlyRateMax: candidate.hourlyRateMax,
      currency: candidate.currency,
      availabilityStatus: candidate.availabilityStatus,
      weeklyHours: candidate.weeklyHours,
      location: candidate.location,
      hasPortfolio: Boolean(candidate.portfolioUrl),
      hasGithub: Boolean(candidate.githubUrl || candidate.githubUsername),
    },
  };
}

function extractJsonObject(text) {
  if (!text || typeof text !== 'string') return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function callGeminiMatcher(promptPayload) {
  const models = Array.from(
    new Set([env.geminiModel, 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'].filter(Boolean)),
  );
  for (const model of models) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: MATCHER_SYSTEM_PROMPT }] },
          contents: [{ role: 'user', parts: [{ text: promptPayload }] }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const rawText = (data.candidates?.[0]?.content?.parts ?? [])
        .map((p) => (typeof p?.text === 'string' ? p.text : ''))
        .join('\n');
      const parsed = extractJsonObject(rawText);
      if (parsed && Array.isArray(parsed.rankings)) {
        return { parsed, provider: `gemini:${model}` };
      }
    } catch {
      continue;
    }
  }
  return null;
}

async function callOpenAiMatcher(promptPayload) {
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: env.openaiModel,
      temperature: 0.25,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: MATCHER_SYSTEM_PROMPT },
        { role: 'user', content: promptPayload },
      ],
    }),
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const parsed = extractJsonObject(data.choices?.[0]?.message?.content ?? '');
  if (parsed && Array.isArray(parsed.rankings)) {
    return { parsed, provider: `openai:${env.openaiModel}` };
  }
  return null;
}

/**
 * Runs the VerifyLog Phase 3 Freelancer Matching Agent against an approved IdeaSession brief.
 */
export async function matchFreelancersForBrief({ session, candidates, teamRole = null }) {
  const brief = session.approvedBrief ?? session.structuredBrief ?? {};
  const memory = session.projectMemory ?? {};
  const requiredSkills =
    teamRole && Array.isArray(teamRole.requiredSkills) && teamRole.requiredSkills.length > 0
      ? teamRole.requiredSkills
      : collectRequiredSkills(brief, memory);

  const rawProjectBudgetText =
    brief.clientTargetBudget ?? memory?.confirmedFacts?.budget ?? session.budgetHint ?? null;
  const detectedCurrency = parseBudgetRange(rawProjectBudgetText)?.currency ?? 'USD';
  const currencyPrefix =
    detectedCurrency === 'INR'
      ? 'INR '
      : detectedCurrency === 'EUR'
        ? 'EUR '
        : detectedCurrency === 'GBP'
          ? 'GBP '
          : '$';

  const clientTargetBudgetText =
    typeof teamRole?.allocatedBudget === 'number' && teamRole.allocatedBudget > 0
      ? `${currencyPrefix}${teamRole.allocatedBudget}`
      : rawProjectBudgetText;
  const timelineText = teamRole?.estimatedDuration ?? brief.estimatedTimeline ?? session.timelineHint ?? null;
  const targetBudget = parseBudgetRange(clientTargetBudgetText);
  const timelineWeeks = parseTimelineWeeks(timelineText);

  const eligibleCandidates = candidates.filter(
    (c) => c.isCompleted && c.availabilityStatus !== AvailabilityStatus.UNAVAILABLE,
  );

  const scored = eligibleCandidates
    .map((candidate) =>
      buildDeterministicCandidate(candidate, requiredSkills, brief, targetBudget, timelineWeeks, teamRole),
    )
    .sort((a, b) => b.matchScore - a.matchScore || b.skillScore - a.skillScore);

  const topShortlist = scored.slice(0, 10);
  let aiProvider = 'verifylog-matcher';

  if (topShortlist.length > 0 && (env.geminiApiKey || env.openaiApiKey)) {
    const promptPayload = JSON.stringify({
      projectBrief: {
        projectTitle: brief.projectTitle ?? session.title,
        summary: brief.summary ?? session.rawIdea,
        platforms: brief.platforms ?? memory?.platforms ?? ['website'],
        coreFeatures: Array.isArray(brief.coreFeatures) ? brief.coreFeatures.slice(0, 8) : [],
        recommendedSkills: requiredSkills,
        clientTargetBudget: clientTargetBudgetText,
        estimatedMarketBudget: brief.estimatedBudgetRange ?? null,
        estimatedTimeline: timelineText,
        targetTeamRole: teamRole
          ? {
              title: teamRole.title,
              responsibilities: teamRole.responsibilities,
              allocatedBudget: teamRole.allocatedBudget ?? null,
              budgetSharePct: teamRole.budgetSharePct ?? null,
            }
          : null,
      },
      candidates: topShortlist.map((c) => ({
        freelancerProfileId: c.freelancerProfileId,
        deterministicScore: c.matchScore,
        skillScore: c.skillScore,
        rateFitScore: c.rateFitScore,
        availabilityScore: c.availabilityScore,
        matchedSkills: c.matchedSkills,
        missingSkills: c.missingSkills,
        rateFitSummary: c.rateFitSummary,
        availabilitySummary: c.availabilitySummary,
        profile: c.profileSnapshot,
      })),
    });

    try {
      let llmResult = env.geminiApiKey ? await callGeminiMatcher(promptPayload) : null;
      if (!llmResult && env.openaiApiKey) {
        llmResult = await callOpenAiMatcher(promptPayload);
      }

      if (llmResult?.parsed?.rankings) {
        aiProvider = llmResult.provider;
        const rankingMap = new Map(
          llmResult.parsed.rankings
            .filter((r) => r && typeof r.freelancerProfileId === 'string')
            .map((r) => [r.freelancerProfileId, r]),
        );

        for (const item of topShortlist) {
          const r = rankingMap.get(item.freelancerProfileId);
          if (!r) continue;
          if (typeof r.adjustedScore === 'number' && Number.isFinite(r.adjustedScore)) {
            const bounded = clamp(
              Math.round(r.adjustedScore),
              Math.max(15, item.matchScore - 8),
              Math.min(99, item.matchScore + 8),
            );
            item.matchScore = bounded;
          }
          if (typeof r.explanation === 'string' && r.explanation.trim().length >= 20) {
            item.explanation = r.explanation.trim().slice(0, 600);
          }
          if (Array.isArray(r.fitHighlights)) {
            const cleanHighlights = r.fitHighlights
              .filter((h) => typeof h === 'string' && h.trim())
              .map((h) => h.trim().slice(0, 90))
              .slice(0, 3);
            if (cleanHighlights.length > 0) {
              item.fitHighlights = cleanHighlights;
            }
          }
        }
      }
    } catch (err) {
      console.warn('[FreelancerMatcher] External LLM failed, using deterministic verifylog-matcher:', err);
    }
  }

  const finalMatches = topShortlist
    .map(({ profileSnapshot: _discard, ...rest }) => rest)
    .sort((a, b) => b.matchScore - a.matchScore || b.skillScore - a.skillScore);

  return {
    aiProvider,
    totalEvaluated: eligibleCandidates.length,
    requiredSkills,
    matches: finalMatches,
  };
}
