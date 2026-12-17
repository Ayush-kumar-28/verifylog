import { env } from '../../config/env.js';
import { parseBudgetRange } from './freelancerMatcher.js';

const CONTRACT_DRAFT_SYSTEM_PROMPT = `You are VerifyLog AI Contract Agent (Phase 4) — a structured, neutral, practical software contracting specialist.

Your job is to generate a clear, balanced, milestone-backed freelance software contract grounded strictly in the provided Project Brief, Client/Freelancer profiles, Match metadata, and recent Project Chat messages.

Rules:
- Ground scope, deliverables, budget, timeline, and milestones in the input data. Never invent unrelated features.
- If chat messages contain an agreed price or timeline, prefer that over older hints.
- Produce 3 to 5 clear, verifiable milestones whose integer "amount" values sum EXACTLY to "totalAmount".
- Use plain, enforceable, balanced contract language suitable for both client and freelancer (avoid legalese bloat).
- Include IP ownership (transfer upon full milestone payment), confidentiality, revision policy, and fair termination/kill-fee terms.

Respond ONLY with valid JSON matching:
{
  "title": "Concise Contract Title",
  "summary": "2-3 sentence executive summary of engagement, parties, and delivery goal.",
  "scopeOfWork": "Clear paragraph defining v1 scope and exclusions.",
  "deliverables": ["Deliverable 1", "Deliverable 2"],
  "totalAmount": 4500,
  "currency": "USD",
  "paymentStructure": "Milestone-Based Escrow (100% funded per milestone, released upon acceptance)",
  "estimatedTimeline": "6 weeks",
  "revisionPolicy": "Up to 2 structured revision rounds per milestone within 5 business days of submission.",
  "ipOwnershipClause": "...",
  "confidentialityClause": "...",
  "terminationClause": "...",
  "customClauses": [
    { "title": "Acceptance & Communication", "body": "..." }
  ],
  "milestones": [
    {
      "title": "Milestone 1: ...",
      "description": "Concise milestone objective",
      "deliverables": ["..."],
      "acceptanceCriteria": ["Verifiable check 1"],
      "amount": 1500,
      "estimatedDuration": "1 - 2 weeks"
    }
  ],
  "assistantReply": "Short summary of the drafted contract and what to review next.",
  "suggestedPrompts": ["Adjust milestone split", "Add 3 revision rounds", "Clarify IP handover"]
}`;

const CONTRACT_REFINE_SYSTEM_PROMPT = `You are VerifyLog AI Contract Agent (Phase 4) — an interactive contract drafting and review assistant.

You receive:
- The current contract JSON (clauses, totalAmount, milestones, status)
- The caller's role ("CLIENT" or "FREELANCER") and whether editing is allowed (canMutate: boolean)
- Recent contract chat history and the user's latest message

Rules:
- If canMutate is false (for example, a FREELANCER reviewing a SENT_FOR_REVIEW contract, or anyone viewing a SIGNED_ACTIVE contract):
  - Set "shouldUpdateContract": false and leave "updatedContract": null.
  - Answer the user's question clearly, highlight key obligations, payment schedule, or risks, and if the freelancer wants edits, provide a concise "suggestedChangeRequestNote" they can send to the client.
- If canMutate is true (CLIENT editing DRAFT or CHANGES_REQUESTED):
  - Distinguish between QUESTIONS (user asking to explain or summarize -> "shouldUpdateContract": false) and EDIT REQUESTS (user asking to change budget, timeline, milestones, deliverables, revisions, IP, confidentiality, termination, or add a custom clause -> "shouldUpdateContract": true).
  - When updating, preserve untouched fields, keep all milestone amounts as positive integers summing EXACTLY to totalAmount, and summarize the exact edits made in "assistantReply".

Respond ONLY with valid JSON matching:
{
  "shouldUpdateContract": true,
  "assistantReply": "Clear, concise response.",
  "suggestedPrompts": ["Follow-up 1", "Follow-up 2"],
  "suggestedChangeRequestNote": null,
  "updatedContract": null
}`;

function extractJsonObject(raw) {
  if (!raw || typeof raw !== 'string') return null;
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

async function callContractLlm(systemPrompt, payloadObj) {
  const userContent = JSON.stringify(payloadObj);

  if (env.geminiApiKey) {
    const candidateModels = Array.from(
      new Set(
        [
          env.geminiModel,
          'gemini-2.5-flash',
          'gemini-flash-lite-latest',
        ].filter(Boolean),
      ),
    );

    for (const model of candidateModels) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model,
        )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: {
              temperature: 0.25,
              responseMimeType: 'application/json',
            },
          }),
          signal: AbortSignal.timeout(18000),
        });

        if (res.ok) {
          const data = await res.json();
          const rawText = (data.candidates?.[0]?.content?.parts ?? [])
            .map((p) => (typeof p?.text === 'string' ? p.text : ''))
            .join('\n');
          const parsed = extractJsonObject(rawText);
          if (parsed) {
            return { parsed, provider: `gemini:${model}` };
          }
        }
      } catch (err) {
        console.warn(`[ContractAgent] Gemini ${model} failed:`, err?.message || err);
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
          model: env.openaiModel,
          temperature: 0.25,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
        }),
        signal: AbortSignal.timeout(18000),
      });
      if (res.ok) {
        const data = await res.json();
        const parsed = extractJsonObject(data.choices?.[0]?.message?.content ?? '');
        if (parsed) {
          return { parsed, provider: `openai:${env.openaiModel}` };
        }
      }
    } catch (err) {
      console.warn('[ContractAgent] OpenAI failed:', err?.message || err);
    }
  }

  return null;
}

function toStringList(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  const cleaned = value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean);
  return cleaned.length > 0 ? cleaned : fallback;
}

function normalizeCustomClauses(value, fallback = []) {
  if (!Array.isArray(value)) return Array.isArray(fallback) ? fallback : [];
  const out = [];
  for (const item of value) {
    if (
      item &&
      typeof item === 'object' &&
      typeof item.title === 'string' &&
      item.title.trim() &&
      typeof item.body === 'string' &&
      item.body.trim()
    ) {
      out.push({ title: item.title.trim(), body: item.body.trim() });
    }
  }
  return out;
}

/**
 * Ensures milestone amounts are positive integers summing exactly to totalAmount.
 */
export function rebalanceMilestones(rawMilestones, totalAmount) {
  const safeTotal = Math.max(100, Math.round(Number(totalAmount) || 3000));
  const list = Array.isArray(rawMilestones) && rawMilestones.length > 0 ? rawMilestones : [];

  if (list.length === 0) {
    const m1 = Math.round(safeTotal * 0.25);
    const m2 = Math.round(safeTotal * 0.5);
    const m3 = Math.max(1, safeTotal - m1 - m2);
    return [
      {
        title: 'Milestone 1: Architecture, Setup & Design Sign-off',
        description: 'Database schema, system architecture, and core UI flow sign-off.',
        deliverables: ['Technical architecture & schema', 'Core UI wireframes'],
        acceptanceCriteria: ['Client approves schema and clickable UI flows'],
        amount: m1,
        estimatedDuration: '1 - 2 weeks',
      },
      {
        title: 'Milestone 2: Core Feature Implementation & Integration',
        description: 'End-to-end build of primary product workflows and APIs.',
        deliverables: ['Core application features', 'API & database integration'],
        acceptanceCriteria: ['All core user journeys pass staging verification'],
        amount: m2,
        estimatedDuration: '2 - 3 weeks',
      },
      {
        title: 'Milestone 3: QA, Security Checks & Production Launch',
        description: 'Final testing, bug fixes, documentation, and production handover.',
        deliverables: ['QA test report', 'Production deployment & source handover'],
        acceptanceCriteria: ['Zero critical defects and client acceptance sign-off'],
        amount: m3,
        estimatedDuration: '1 week',
      },
    ];
  }

  const normalized = list.slice(0, 8).map((m, idx) => ({
    title:
      typeof m?.title === 'string' && m.title.trim()
        ? m.title.trim()
        : `Milestone ${idx + 1}`,
    description:
      typeof m?.description === 'string' && m.description.trim()
        ? m.description.trim()
        : `Complete deliverables for Milestone ${idx + 1}.`,
    deliverables: toStringList(m?.deliverables, [`Milestone ${idx + 1} deliverable`]),
    acceptanceCriteria: toStringList(m?.acceptanceCriteria, [
      `Client verifies Milestone ${idx + 1} deliverables in staging`,
    ]),
    amount: Math.max(1, Math.round(Number(m?.amount) || 0)),
    estimatedDuration:
      typeof m?.estimatedDuration === 'string' && m.estimatedDuration.trim()
        ? m.estimatedDuration.trim()
        : '1 - 2 weeks',
  }));

  const currentSum = normalized.reduce((sum, m) => sum + m.amount, 0);
  if (currentSum !== safeTotal) {
    if (currentSum <= 0) {
      const even = Math.floor(safeTotal / normalized.length);
      let remaining = safeTotal;
      normalized.forEach((m, idx) => {
        if (idx === normalized.length - 1) {
          m.amount = Math.max(1, remaining);
        } else {
          m.amount = Math.max(1, even);
          remaining -= m.amount;
        }
      });
    } else {
      let running = 0;
      for (let i = 0; i < normalized.length; i += 1) {
        if (i === normalized.length - 1) {
          normalized[i].amount = Math.max(1, safeTotal - running);
        } else {
          const scaled = Math.max(1, Math.round((normalized[i].amount / currentSum) * safeTotal));
          normalized[i].amount = scaled;
          running += scaled;
        }
      }
      let postSum = normalized.reduce((sum, m) => sum + m.amount, 0);
      if (postSum < safeTotal && normalized.length > 0) {
        normalized[normalized.length - 1].amount += safeTotal - postSum;
      } else if (postSum > safeTotal) {
        let excess = postSum - safeTotal;
        // Trim excess from the largest milestones while keeping every milestone >= 1.
        const indicesByAmountDesc = normalized
          .map((m, idx) => ({ idx, amount: m.amount }))
          .sort((a, b) => b.amount - a.amount)
          .map((item) => item.idx);
        let guard = 0;
        while (excess > 0 && guard < 1000) {
          let changed = false;
          for (const idx of indicesByAmountDesc) {
            if (excess <= 0) break;
            if (normalized[idx].amount > 1) {
              const take = Math.min(excess, normalized[idx].amount - 1);
              normalized[idx].amount -= take;
              excess -= take;
              changed = true;
            }
          }
          if (!changed) break;
          guard += 1;
        }
      }
    }
  }

  return normalized;
}

function estimateInitialBudget({ brief, freelancerProfile, chatMessages, customInstructions }) {
  const resolveParsedAmount = (parsed) =>
    parsed.exact ?? Math.round((parsed.min + parsed.max) / 2);

  if (customInstructions) {
    const customParsed = parseBudgetRange(customInstructions);
    if (customParsed) {
      return {
        amount: Math.max(100, resolveParsedAmount(customParsed)),
        currency: customParsed.currency || 'USD',
      };
    }
  }

  if (Array.isArray(chatMessages)) {
    for (let i = chatMessages.length - 1; i >= 0; i -= 1) {
      const content = chatMessages[i]?.content || '';
      if (/\$|\bbudget\b|\bprice\b|\bfee\b|\bquote\b|\btotal\b/i.test(content)) {
        const chatParsed = parseBudgetRange(content);
        if (chatParsed && chatParsed.max >= 200) {
          return {
            amount: Math.max(100, resolveParsedAmount(chatParsed)),
            currency: chatParsed.currency || 'USD',
          };
        }
      }
    }
  }

  const clientTarget = parseBudgetRange(brief?.clientTargetBudget);
  if (clientTarget) {
    return {
      amount: Math.max(100, resolveParsedAmount(clientTarget)),
      currency: clientTarget.currency || 'USD',
    };
  }

  const marketEstimate = parseBudgetRange(brief?.estimatedBudgetRange);
  if (marketEstimate) {
    return {
      amount: Math.max(100, resolveParsedAmount(marketEstimate)),
      currency: marketEstimate.currency || 'USD',
    };
  }

  const rateMin = freelancerProfile?.hourlyRateMin ?? 45;
  const rateMax = freelancerProfile?.hourlyRateMax ?? 75;
  const avgRate = Math.round((rateMin + rateMax) / 2);
  return {
    amount: Math.max(500, avgRate * 60),
    currency: freelancerProfile?.currency || 'USD',
  };
}

function buildDeterministicContractDraft({
  ideaSession,
  match = null,
  clientUser,
  freelancerUser,
  freelancerProfile,
  chatMessages = [],
  customInstructions = '',
  proposal = null,
}) {
  const brief = ideaSession.approvedBrief ?? ideaSession.structuredBrief ?? {};
  const projectTitle = brief.projectTitle || ideaSession.title;
  const teamRole = match?.teamRole ?? null;
  const roleLabel = teamRole?.title || match?.roleTitle || null;
  const summaryText =
    brief.summary ||
    ideaSession.rawIdea ||
    `Delivery of ${projectTitle} according to agreed project specifications.`;
  const coreFeatures = toStringList(brief.coreFeatures, [
    'Core application architecture & database schema',
    'Primary user workflows & role-based access',
    'Testing, verification & deployment handover',
  ]);
  const estimatedTimeline =
    proposal?.proposedTimeline ||
    teamRole?.estimatedDuration ||
    brief.estimatedTimeline ||
    ideaSession.timelineHint ||
    '4 - 6 weeks';

  let budgetInfo = estimateInitialBudget({
    brief,
    freelancerProfile,
    chatMessages,
    customInstructions,
  });
  if (typeof teamRole?.allocatedBudget === 'number' && teamRole.allocatedBudget >= 100 && !customInstructions) {
    const seats = Math.max(1, teamRole.headcount ?? 1);
    budgetInfo = {
      ...budgetInfo,
      amount: Math.max(100, Math.round(teamRole.allocatedBudget / seats)),
    };
  }
  if (
    !customInstructions &&
    proposal?.proposalType === 'FIXED' &&
    typeof proposal?.proposedRate === 'number' &&
    proposal.proposedRate >= 100
  ) {
    budgetInfo = {
      ...budgetInfo,
      amount: Math.round(proposal.proposedRate),
    };
  }

  const briefMilestones = Array.isArray(brief.suggestedMilestones) ? brief.suggestedMilestones : [];
  let rawMilestones = [];
  if (roleLabel && teamRole) {
    const roleSkills = Array.isArray(teamRole.requiredSkills) ? teamRole.requiredSkills : [];
    const roleTitlePrefix = roleLabel;
    rawMilestones = [
      {
        title: `${roleTitlePrefix} — Architecture & Setup`,
        description: `Complete technical design, scaffold, and core setup for the ${roleLabel} track.`,
        deliverables: [
          `${roleLabel} implementation plan & repository setup`,
          ...(roleSkills.length > 0 ? [`Core ${roleSkills.slice(0, 2).join(' & ')} foundation`] : []),
        ],
        acceptanceCriteria: [`Client reviews and approves ${roleLabel} setup & architecture`],
        amount: Math.max(100, Math.round(budgetInfo.amount * 0.3)),
        estimatedDuration: '1 - 2 weeks',
      },
      {
        title: `${roleTitlePrefix} — Core Feature Delivery`,
        description: teamRole.responsibilities || `Deliver primary ${roleLabel} functionality and integrations.`,
        deliverables: [
          `Complete ${roleLabel} deliverables`,
          'Integration with team APIs and project workflows',
        ],
        acceptanceCriteria: [`All ${roleLabel} acceptance criteria pass staging QA`],
        amount: Math.max(100, Math.round(budgetInfo.amount * 0.45)),
        estimatedDuration: '2 weeks',
      },
      {
        title: `${roleTitlePrefix} — QA, Polish & Handover`,
        description: `Finalize testing, bug fixes, documentation, and production handover for ${roleLabel}.`,
        deliverables: ['Test coverage & bug fixes', 'Clean handover documentation'],
        acceptanceCriteria: ['Zero critical defects in final staging verification'],
        amount: Math.max(100, Math.round(budgetInfo.amount * 0.25)),
        estimatedDuration: '1 week',
      },
    ];
  } else if (briefMilestones.length >= 2) {
    const weights = briefMilestones.map((_, idx) => {
      if (idx === 0) return 0.25;
      if (idx === briefMilestones.length - 1) return 0.2;
      return 0.55 / Math.max(1, briefMilestones.length - 2);
    });
    rawMilestones = briefMilestones.map((m, idx) => ({
      title: m.title || `Milestone ${idx + 1}`,
      description: `Complete ${m.title || `phase ${idx + 1}`} deliverables and pass acceptance checks.`,
      deliverables: toStringList(m.deliverables, [`Milestone ${idx + 1} deliverables`]),
      acceptanceCriteria: toStringList(m.acceptanceCriteria, [
        `Client verifies Milestone ${idx + 1} in staging`,
      ]),
      amount: Math.max(100, Math.round(budgetInfo.amount * (weights[idx] ?? 0.25))),
      estimatedDuration: m.estimatedDuration || '1 - 2 weeks',
    }));
  }

  const milestones = rebalanceMilestones(rawMilestones, budgetInfo.amount);
  const clientName =
    clientUser?.clientProfile?.companyName || clientUser?.fullName || 'Client';
  const freelancerName = freelancerUser?.fullName || 'Freelancer';

  const revisionRoundMatch = String(customInstructions || '').match(/(\d+)\s+revisions?/i);
  const revisionRounds = revisionRoundMatch ? Number(revisionRoundMatch[1]) : 2;

  const contractTitle = roleLabel
    ? `${projectTitle} — ${roleLabel} Contract`
    : `${projectTitle} — Statement of Work & Freelance Contract`;
  const roleScopePrefix = roleLabel
    ? `Assigned Team Role: ${roleLabel}${
        teamRole?.budgetSharePct ? ` (${teamRole.budgetSharePct}% project share)` : ''
      }\nRole Responsibilities: ${teamRole?.responsibilities || `Deliver ${roleLabel} workstream.`}\n\n`
    : '';

  return {
    title: contractTitle,
    summary: roleLabel
      ? `This agreement engages ${freelancerName} as ${roleLabel} on ${projectTitle} for ${clientName}. Work proceeds across ${milestones.length} verified milestones within an estimated ${estimatedTimeline} delivery window.`
      : `This agreement engages ${freelancerName} to design, build, and deliver ${projectTitle} for ${clientName}. Work proceeds across ${milestones.length} verified milestones within an estimated ${estimatedTimeline} delivery window.`,
    scopeOfWork: `${roleScopePrefix}${summaryText}\n\nIncluded v1 capabilities: ${coreFeatures.slice(0, 8).join('; ')}. Any capabilities outside the approved deliverables require a written change request agreed by both parties.`,
    deliverables: roleLabel && teamRole?.requiredSkills?.length
      ? [`${roleLabel}: ${teamRole.responsibilities}`, ...coreFeatures.slice(0, 6)]
      : coreFeatures.slice(0, 10),
    totalAmount: budgetInfo.amount,
    currency: budgetInfo.currency,
    paymentStructure:
      'Milestone-Based Escrow: Each milestone is funded prior to start and released upon written client acceptance.',
    estimatedTimeline,
    revisionPolicy: `Includes up to ${revisionRounds} structured revision round${revisionRounds === 1 ? '' : 's'} per milestone for feedback submitted within 5 business days of deliverable handoff.`,
    ipOwnershipClause:
      'Upon full payment for each approved milestone, all custom source code, designs, and project deliverables created specifically under this contract transfer exclusively to the Client. Pre-existing open-source libraries and general developer utilities remain under their respective licenses.',
    confidentialityClause:
      'Both parties agree to keep proprietary business plans, user data, credentials, and unpublished source code strictly confidential during the engagement and for 2 years after completion.',
    terminationClause:
      'Either party may terminate this agreement with 7 calendar days written notice. The Client pays for all milestones already approved plus verified pro-rata work completed on the active in-progress milestone.',
    customClauses: [
      {
        title: 'Communication & Acceptance Window',
        body: 'Progress updates occur through VerifyLog project chat. Client has 5 business days after each milestone submission to approve or request covered revisions.',
      },
    ],
    milestones,
  };
}

export function validateAndNormalizeContractDraft(candidate, fallback) {
  const src = candidate && typeof candidate === 'object' ? candidate : {};
  const totalAmount = Math.max(
    100,
    Math.round(Number(src.totalAmount) || fallback.totalAmount || 3000),
  );
  const milestones = rebalanceMilestones(
    Array.isArray(src.milestones) && src.milestones.length > 0 ? src.milestones : fallback.milestones,
    totalAmount,
  );

  return {
    title:
      typeof src.title === 'string' && src.title.trim() ? src.title.trim() : fallback.title,
    summary:
      typeof src.summary === 'string' && src.summary.trim()
        ? src.summary.trim()
        : fallback.summary,
    scopeOfWork:
      typeof src.scopeOfWork === 'string' && src.scopeOfWork.trim()
        ? src.scopeOfWork.trim()
        : fallback.scopeOfWork,
    deliverables: toStringList(src.deliverables, fallback.deliverables),
    totalAmount,
    currency:
      typeof src.currency === 'string' && src.currency.trim()
        ? src.currency.trim().toUpperCase().slice(0, 6)
        : fallback.currency,
    paymentStructure:
      typeof src.paymentStructure === 'string' && src.paymentStructure.trim()
        ? src.paymentStructure.trim()
        : fallback.paymentStructure,
    estimatedTimeline:
      typeof src.estimatedTimeline === 'string' && src.estimatedTimeline.trim()
        ? src.estimatedTimeline.trim()
        : fallback.estimatedTimeline,
    revisionPolicy:
      typeof src.revisionPolicy === 'string' && src.revisionPolicy.trim()
        ? src.revisionPolicy.trim()
        : fallback.revisionPolicy,
    ipOwnershipClause:
      typeof src.ipOwnershipClause === 'string' && src.ipOwnershipClause.trim()
        ? src.ipOwnershipClause.trim()
        : fallback.ipOwnershipClause,
    confidentialityClause:
      typeof src.confidentialityClause === 'string' && src.confidentialityClause.trim()
        ? src.confidentialityClause.trim()
        : fallback.confidentialityClause,
    terminationClause:
      typeof src.terminationClause === 'string' && src.terminationClause.trim()
        ? src.terminationClause.trim()
        : fallback.terminationClause,
    customClauses: normalizeCustomClauses(src.customClauses, fallback.customClauses),
    milestones,
  };
}

/**
 * Generates an initial AI-drafted contract for an accepted project match.
 */
export async function generateInitialContractDraft({
  ideaSession,
  match,
  clientUser,
  freelancerUser,
  freelancerProfile,
  chatMessages = [],
  customInstructions = '',
  proposal = null,
}) {
  const fallback = buildDeterministicContractDraft({
    ideaSession,
    match,
    clientUser,
    freelancerUser,
    freelancerProfile,
    chatMessages,
    customInstructions,
    proposal,
  });

  const payload = {
    projectTitle: ideaSession.title,
    approvedBrief: ideaSession.approvedBrief ?? ideaSession.structuredBrief ?? null,
    rawIdea: ideaSession.rawIdea,
    assignedTeamRole: match?.teamRole
      ? {
          title: match.teamRole.title,
          responsibilities: match.teamRole.responsibilities,
          requiredSkills: match.teamRole.requiredSkills,
          budgetSharePct: match.teamRole.budgetSharePct,
          allocatedBudget: match.teamRole.allocatedBudget,
          estimatedDuration: match.teamRole.estimatedDuration,
        }
      : match?.roleTitle
        ? { title: match.roleTitle }
        : null,
    client: {
      fullName: clientUser.fullName,
      companyName: clientUser.clientProfile?.companyName ?? null,
      clientType: clientUser.clientProfile?.clientType ?? null,
      country: clientUser.clientProfile?.country ?? null,
    },
    freelancer: {
      fullName: freelancerUser.fullName,
      headline: freelancerProfile?.headline ?? null,
      skills: freelancerProfile?.skills ?? [],
      hourlyRateMin: freelancerProfile?.hourlyRateMin ?? null,
      hourlyRateMax: freelancerProfile?.hourlyRateMax ?? null,
      currency: freelancerProfile?.currency ?? 'USD',
      weeklyHours: freelancerProfile?.weeklyHours ?? null,
    },
    matchContext: {
      matchScore: match.matchScore,
      matchedSkills: match.matchedSkills,
      rateFitSummary: match.rateFitSummary,
      availabilitySummary: match.availabilitySummary,
    },
    recentChatMessages: chatMessages.slice(-15).map((m) => ({
      senderName: m.sender?.fullName || m.senderUserId,
      content: m.content,
    })),
    customInstructions: customInstructions || null,
    freelancerProposal: proposal ?? null,
    deterministicBaseline: fallback,
  };

  const llmResult = await callContractLlm(CONTRACT_DRAFT_SYSTEM_PROMPT, payload);
  if (llmResult?.parsed) {
    const draft = validateAndNormalizeContractDraft(llmResult.parsed, fallback);
    const assistantReply =
      typeof llmResult.parsed.assistantReply === 'string' &&
      llmResult.parsed.assistantReply.trim()
        ? llmResult.parsed.assistantReply.trim()
        : `Drafted **${draft.title}** for **${draft.currency} ${draft.totalAmount.toLocaleString()}** across **${draft.milestones.length} milestones**. Review the clauses and milestones, ask me to refine any terms, or send it to ${freelancerUser.fullName} for review.`;
    const suggestedPrompts = toStringList(llmResult.parsed.suggestedPrompts, [
      'Adjust total budget or milestone split',
      'Update revision policy to 3 rounds',
      'Add a source code handover clause',
    ]);
    return {
      draft,
      assistantReply,
      suggestedPrompts,
      aiProvider: llmResult.provider,
    };
  }

  return {
    draft: fallback,
    assistantReply: `I drafted **${fallback.title}** for **${fallback.currency} ${fallback.totalAmount.toLocaleString()}** across **${fallback.milestones.length} milestones** (${fallback.estimatedTimeline}). Ask me to change the budget, split milestones, update IP/revision terms, or send it to ${freelancerUser.fullName} for review.`,
    suggestedPrompts: [
      'Adjust total budget or milestone split',
      'Update revision policy to 3 rounds',
      'Add a post-launch support clause',
    ],
    aiProvider: 'verifylog-contract-agent',
  };
}

function buildLocalContractRefinement({
  currentContract,
  userRole,
  canMutate,
  message,
}) {
  const lower = String(message || '').toLowerCase();

  if (!canMutate) {
    const totalStr = `${currentContract.currency} ${currentContract.totalAmount.toLocaleString()}`;
    const milestoneLines = currentContract.milestones
      .map((m, idx) => `${idx + 1}. **${m.title}** — ${currentContract.currency} ${m.amount.toLocaleString()} (${m.estimatedDuration})`)
      .join('\n');

    if (/\b(risk|check|review|fair|issue|problem|clause|ip|termination)\b/i.test(lower)) {
      return {
        shouldUpdateContract: false,
        updatedContract: null,
        suggestedChangeRequestNote:
          userRole === 'FREELANCER'
            ? 'Please review Milestone 1 deposit percentage and clarify the 5-day acceptance auto-approval window.'
            : null,
        assistantReply: `Contract Review Summary (**${totalStr}** across **${currentContract.milestones.length} milestones**):\n- **Payment:** ${currentContract.paymentStructure}\n- **Revisions:** ${currentContract.revisionPolicy}\n- **IP Ownership:** Transfers upon full payment of each approved milestone.\n- **Termination:** ${currentContract.terminationClause}\n\n${
          userRole === 'FREELANCER'
            ? 'If you want any term adjusted before signing, use **Request Changes** with a specific note.'
            : 'This contract is currently locked for editing in its present status.'
        }`,
        suggestedPrompts:
          userRole === 'FREELANCER'
            ? [
                'Summarize my milestone payouts',
                'Check revision & termination fairness',
              ]
            : ['Summarize milestone schedule'],
      };
    }

    return {
      shouldUpdateContract: false,
      updatedContract: null,
      suggestedChangeRequestNote: null,
      assistantReply: `Here is the current contract snapshot (**${totalStr}**, ${currentContract.estimatedTimeline}):\n${milestoneLines}`,
      suggestedPrompts: [
        'Check revision & termination fairness',
        'Explain IP ownership clause',
      ],
    };
  }

  const next = {
    title: currentContract.title,
    summary: currentContract.summary,
    scopeOfWork: currentContract.scopeOfWork,
    deliverables: [...currentContract.deliverables],
    totalAmount: currentContract.totalAmount,
    currency: currentContract.currency,
    paymentStructure: currentContract.paymentStructure,
    estimatedTimeline: currentContract.estimatedTimeline,
    revisionPolicy: currentContract.revisionPolicy,
    ipOwnershipClause: currentContract.ipOwnershipClause,
    confidentialityClause: currentContract.confidentialityClause,
    terminationClause: currentContract.terminationClause,
    customClauses: Array.isArray(currentContract.customClauses)
      ? [...currentContract.customClauses]
      : [],
    milestones: currentContract.milestones.map((m) => ({ ...m })),
  };

  const trimmedLower = lower.trim();
  const isPureQuestion =
    trimmedLower.endsWith('?') ||
    /^(?:what|why|how|when|which|is|are|does|do|can\s+you\s+(?:explain|summarize|check)|explain|summarize|check)\b/i.test(
      trimmedLower,
    );

  const changes = [];

  if (!isPureQuestion && /\b(budget|price|amount|total|cost|pay|fee)\b/i.test(lower)) {
    const parsed = parseBudgetRange(message);
    if (parsed) {
      const targetAmount = parsed.exact ?? Math.round((parsed.min + parsed.max) / 2);
      next.totalAmount = Math.max(100, targetAmount);
      if (parsed.currency) next.currency = parsed.currency;
      next.milestones = rebalanceMilestones(next.milestones, next.totalAmount);
      changes.push(
        `updated total contract value to **${next.currency} ${next.totalAmount.toLocaleString()}** and rebalanced all ${next.milestones.length} milestones proportionally`,
      );
    }
  }

  const timelineMatch = message.match(/\b(\d+(?:\s*-\s*\d+)?\s*(?:weeks?|months?|days?))\b/i);
  if (!isPureQuestion && timelineMatch && /\b(timeline|duration|weeks?|months?|deadline)\b/i.test(lower)) {
    next.estimatedTimeline = timelineMatch[1].trim();
    changes.push(`updated estimated timeline to **${next.estimatedTimeline}**`);
  }

  const revisionMatch = message.match(/\b(\d+)\s*(?:revision|round)s?\b/i);
  if (!isPureQuestion && revisionMatch) {
    const count = Math.max(1, Math.min(10, Number(revisionMatch[1])));
    next.revisionPolicy = `Includes up to ${count} structured revision round${count === 1 ? '' : 's'} per milestone for feedback submitted within 5 business days of deliverable handoff.`;
    changes.push(`updated revision policy to **${count} round${count === 1 ? '' : 's'} per milestone**`);
  }

  if (!isPureQuestion && /\b(nda|non-disclosure|confidential)\b/i.test(lower)) {
    next.confidentialityClause =
      'Strict Mutual NDA: Both parties shall keep all source code, credentials, architecture documents, commercial terms, and customer data strictly confidential during the project and for 3 years post-completion.';
    changes.push('strengthened the **Confidentiality / Mutual NDA** clause (3-year term)');
  }

  if (
    !isPureQuestion &&
    /\b(ip|intellectual\s+property|source\s+code|ownership)\b/i.test(lower) &&
    /\b(add|update|change|clarify|transfer|full|retain)\b/i.test(lower)
  ) {
    next.ipOwnershipClause =
      'Full IP Assignment: Upon full settlement of the corresponding milestone invoice, 100% of custom source code, repository commits, documentation, and design assets created for this project transfer exclusively to the Client, excluding pre-existing open-source packages.';
    changes.push('clarified **Full IP & Source Code Handover** upon milestone payment');
  }

  if (!isPureQuestion && /\b(support|warranty|maintenance|bug\s*fix|post-launch)\b/i.test(lower)) {
    const existingIdx = next.customClauses.findIndex((c) => /support|warranty/i.test(c.title));
    const clause = {
      title: 'Post-Launch Bug-Fix Warranty',
      body: 'Freelancer provides 14 calendar days of post-launch defect resolution for issues deviating from agreed Milestone acceptance criteria at no extra charge.',
    };
    if (existingIdx >= 0) {
      next.customClauses[existingIdx] = clause;
    } else {
      next.customClauses.push(clause);
    }
    changes.push('added a **14-day Post-Launch Bug-Fix Warranty** clause');
  }

  if (!isPureQuestion && /\bsplit\b/i.test(lower) && /\bmilestone\b/i.test(lower)) {
    const numMatch = lower.match(/\bmilestone\s*(\d+)\b/i);
    const defaultIdx = Math.min(next.milestones.length - 1, 1);
    const idx = numMatch
      ? Math.max(0, Math.min(next.milestones.length - 1, Number(numMatch[1]) - 1))
      : Math.max(0, defaultIdx);
    const target = next.milestones[idx];
    if (target && next.milestones.length < 7) {
      const halfA = Math.max(50, Math.floor(target.amount / 2));
      const halfB = Math.max(50, target.amount - halfA);
      const partA = {
        ...target,
        title: `${target.title} — Part A`,
        amount: halfA,
      };
      const partB = {
        ...target,
        title: `${target.title} — Part B`,
        amount: halfB,
      };
      next.milestones.splice(idx, 1, partA, partB);
      next.milestones = rebalanceMilestones(next.milestones, next.totalAmount);
      changes.push(`split **Milestone ${idx + 1}** into two balanced milestones`);
    }
  }

  if (changes.length > 0) {
    return {
      shouldUpdateContract: true,
      updatedContract: validateAndNormalizeContractDraft(next, next),
      suggestedChangeRequestNote: null,
      assistantReply: `Updated the contract draft: I ${changes.join(', ')}.`,
      suggestedPrompts: [
        'Explain the updated milestone payouts',
        'Add a post-launch support clause',
        'Update timeline to 5 weeks',
      ],
    };
  }

  if (/\b(explain|summarize|summary|milestones?|clauses?|what\s+does)\b/i.test(lower)) {
    return {
      shouldUpdateContract: false,
      updatedContract: null,
      suggestedChangeRequestNote: null,
      assistantReply: `**${next.title}** covers **${next.currency} ${next.totalAmount.toLocaleString()}** across **${next.milestones.length} milestones** (${next.estimatedTimeline}). Revisions: ${next.revisionPolicy}`,
      suggestedPrompts: [
        'Change total budget to $5,000',
        'Update revision policy to 3 rounds',
        'Add a post-launch support clause',
      ],
    };
  }

  return {
    shouldUpdateContract: false,
    updatedContract: null,
    suggestedChangeRequestNote: null,
    assistantReply:
      'Tell me the exact contract change you want — for example: *"Change total budget to $5,000"*, *"Split Milestone 2"*, *"Update revisions to 3 rounds"*, or *"Add a 14-day post-launch warranty clause"*.',
    suggestedPrompts: [
      'Change total budget to $5,000',
      'Split Milestone 2',
      'Add a post-launch support clause',
    ],
  };
}

/**
 * Interactive AI refinement or review conversation turn on an existing contract.
 */
export async function refineContractWithAI({
  contract,
  userRole,
  canMutate,
  history = [],
  message,
}) {
  const currentSnapshot = {
    title: contract.title,
    summary: contract.summary,
    scopeOfWork: contract.scopeOfWork,
    deliverables: contract.deliverables,
    totalAmount: contract.totalAmount,
    currency: contract.currency,
    paymentStructure: contract.paymentStructure,
    estimatedTimeline: contract.estimatedTimeline,
    revisionPolicy: contract.revisionPolicy,
    ipOwnershipClause: contract.ipOwnershipClause,
    confidentialityClause: contract.confidentialityClause,
    terminationClause: contract.terminationClause,
    customClauses: contract.customClauses ?? [],
    status: contract.status,
    changeRequestNote: contract.changeRequestNote ?? null,
    milestones: (contract.milestones ?? []).map((m) => ({
      title: m.title,
      description: m.description,
      deliverables: m.deliverables,
      acceptanceCriteria: m.acceptanceCriteria,
      amount: m.amount,
      estimatedDuration: m.estimatedDuration,
    })),
  };

  const localFallback = buildLocalContractRefinement({
    currentContract: currentSnapshot,
    userRole,
    canMutate,
    message,
  });

  const llmResult = await callContractLlm(CONTRACT_REFINE_SYSTEM_PROMPT, {
    callerRole: userRole,
    canMutate,
    currentContract: currentSnapshot,
    recentContractChat: history.slice(-10).map((m) => ({
      role: m.role,
      senderRole: m.senderRole,
      content: m.content,
    })),
    latestUserMessage: message,
  });

  if (llmResult?.parsed) {
    const parsed = llmResult.parsed;
    const wantsUpdate = Boolean(canMutate && parsed.shouldUpdateContract && parsed.updatedContract);
    const updatedContract = wantsUpdate
      ? validateAndNormalizeContractDraft(parsed.updatedContract, currentSnapshot)
      : null;

    return {
      shouldUpdateContract: wantsUpdate,
      updatedContract,
      assistantReply:
        typeof parsed.assistantReply === 'string' && parsed.assistantReply.trim()
          ? parsed.assistantReply.trim()
          : localFallback.assistantReply,
      suggestedPrompts: toStringList(parsed.suggestedPrompts, localFallback.suggestedPrompts),
      suggestedChangeRequestNote:
        typeof parsed.suggestedChangeRequestNote === 'string' &&
        parsed.suggestedChangeRequestNote.trim()
          ? parsed.suggestedChangeRequestNote.trim()
          : localFallback.suggestedChangeRequestNote,
      aiProvider: llmResult.provider,
    };
  }

  return {
    ...localFallback,
    aiProvider: 'verifylog-contract-agent',
  };
}
