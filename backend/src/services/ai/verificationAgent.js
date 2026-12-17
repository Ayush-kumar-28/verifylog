import { env } from '../../config/env.js';

const VERIFICATION_SYSTEM_PROMPT = `You are VerifyLog AI Verification & Log Review Agent — a strict, neutral software QA and deliverable auditor.

Your job is to evaluate whether a freelancer's submitted proof of work (summary, deliverable links, evidence notes, and prior work logs) satisfies a contract milestone's deliverables and acceptance criteria.

Rules:
- Evaluate EVERY item listed in acceptanceCriteria (or deliverables if acceptanceCriteria is empty).
- Mark a criterion "met": true ONLY when the submitted summary, evidence notes, prior work logs, or deliverable links genuinely address that specific requirement.
- Be realistic and specific: cite exact evidence from the submission in "evidence" or explain what proof is missing.
- Never approve vague placeholders like "done" or "finished" with no technical details or deliverable links.
- Set "verdict":
  - "PASS": score >= 80 and all critical criteria are met with verifiable links or detailed technical/test proof.
  - "NEEDS_REVISION": substantial progress shown (score 45-79) or partial criteria unmet / missing verifiable links or test evidence.
  - "INCOMPLETE": score < 45 or submission lacks concrete work evidence against criteria.

Respond ONLY with valid JSON matching:
{
  "score": 86,
  "verdict": "PASS",
  "summary": "2-3 sentence objective verification assessment explaining the score and readiness for client approval.",
  "checklist": [
    {
      "criterion": "Exact acceptance criterion text",
      "met": true,
      "evidence": "Specific supporting evidence from links/notes or what is missing"
    }
  ],
  "strengths": ["Concrete strength 1"],
  "gaps": ["Missing proof or remaining gap (empty array if PASS with no gaps)"]
}`;

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'this',
  'from',
  'into',
  'must',
  'have',
  'should',
  'will',
  'all',
  'are',
  'was',
  'were',
  'been',
  'being',
  'using',
  'use',
  'able',
  'can',
  'per',
  'via',
  'under',
  'over',
  'full',
  'end',
  'user',
  'users',
  'system',
  'platform',
]);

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

async function callVerificationLlm(payloadObj) {
  const userContent = JSON.stringify(payloadObj);

  if (env.geminiApiKey) {
    const candidateModels = Array.from(
      new Set([env.geminiModel, 'gemini-2.5-flash', 'gemini-flash-lite-latest'].filter(Boolean)),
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
            systemInstruction: { parts: [{ text: VERIFICATION_SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: {
              temperature: 0.15,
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
        console.warn(`[VerificationAgent] Gemini ${model} failed:`, err?.message || err);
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
          temperature: 0.15,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: VERIFICATION_SYSTEM_PROMPT },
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
      console.warn('[VerificationAgent] OpenAI failed:', err?.message || err);
    }
  }

  return null;
}

function tokenizeKeywords(text) {
  if (!text || typeof text !== 'string') return [];
  return Array.from(
    new Set(
      text
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((word) => word.length >= 3 && !STOP_WORDS.has(word)),
    ),
  );
}

function isValidHttpUrl(link) {
  if (typeof link !== 'string') return false;
  try {
    const parsed = new URL(link.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function normalizeVerdict(verdict, score, allMet) {
  const upper = typeof verdict === 'string' ? verdict.trim().toUpperCase() : '';
  if (upper === 'PASS' || upper === 'NEEDS_REVISION' || upper === 'INCOMPLETE') {
    if (upper === 'PASS' && (!allMet || score < 70)) {
      return score >= 45 ? 'NEEDS_REVISION' : 'INCOMPLETE';
    }
    return upper;
  }
  if (score >= 78 && allMet) return 'PASS';
  if (score >= 45) return 'NEEDS_REVISION';
  return 'INCOMPLETE';
}

function toCleanStringList(value, fallback = []) {
  if (!Array.isArray(value)) return fallback;
  return value
    .map((v) => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
    .slice(0, 8);
}

/**
 * Deterministic fallback auditor used when cloud LLMs are unavailable or rate-limited.
 */
export function buildLocalVerificationReport({ milestone, submission, priorLogs = [] }) {
  const criteriaSource =
    Array.isArray(milestone.acceptanceCriteria) && milestone.acceptanceCriteria.length > 0
      ? milestone.acceptanceCriteria
      : Array.isArray(milestone.deliverables) && milestone.deliverables.length > 0
        ? milestone.deliverables
        : [milestone.title || 'Complete scoped milestone deliverables'];

  const summary = String(submission?.summary ?? '').trim();
  const evidenceNotes = String(submission?.evidenceNotes ?? '').trim();
  const logText = priorLogs.map((l) => `${l.summary || ''} ${l.evidenceNotes || ''}`).join(' ');
  const priorLogLinks = priorLogs.flatMap((l) =>
    Array.isArray(l?.deliverableLinks) ? l.deliverableLinks : [],
  );
  const priorAttachments = priorLogs.flatMap((l) =>
    Array.isArray(l?.attachments) ? l.attachments : [],
  );
  const currentAttachments = Array.isArray(submission?.attachments) ? submission.attachments : [];
  const allAttachmentNames = Array.from(
    new Set(
      [...currentAttachments, ...priorAttachments]
        .map((a) => (a && typeof a.name === 'string' ? a.name.trim() : ''))
        .filter(Boolean),
    ),
  );
  const validLinks = Array.from(
    new Set(
      [...(Array.isArray(submission?.deliverableLinks) ? submission.deliverableLinks : []), ...priorLogLinks]
        .map((l) => String(l).trim())
        .filter(isValidHttpUrl),
    ),
  );
  const combinedCorpus =
    `${summary} ${evidenceNotes} ${logText} ${validLinks.join(' ')} ${allAttachmentNames.join(' ')}`.toLowerCase();
  const corpusTokens = tokenizeKeywords(combinedCorpus);
  const corpusTokenSet = new Set(corpusTokens);

  const hasDetailedSummary = summary.length >= 40;
  const hasUploadedFiles = allAttachmentNames.length > 0;
  const hasTechnicalEvidence = evidenceNotes.length >= 30 || priorLogs.length > 0 || hasUploadedFiles;
  const hasVerifiableLinks = validLinks.length > 0;
  const hasVerifiableProof = hasVerifiableLinks || hasUploadedFiles;

  const checklist = criteriaSource.map((criterion) => {
    const tokens = tokenizeKeywords(criterion);
    const matchedTokens = tokens.filter(
      (t) =>
        corpusTokenSet.has(t) ||
        (t.length >= 4 && corpusTokens.some((ct) => ct.startsWith(t) || t.startsWith(ct))),
    );
    const ratio = tokens.length > 0 ? matchedTokens.length / tokens.length : 0;
    const met =
      tokens.length === 0
        ? hasDetailedSummary && (hasTechnicalEvidence || hasVerifiableProof)
        : ratio >= 0.34 && (hasDetailedSummary || hasTechnicalEvidence || hasVerifiableProof);

    return {
      criterion,
      met,
      evidence: met
        ? `Addressed via submitted notes${matchedTokens.length ? ` (${matchedTokens.slice(0, 4).join(', ')})` : ''}${hasVerifiableProof ? ' and attached deliverables/files' : ''}.`
        : `Insufficient proof in submission notes${hasVerifiableProof ? '' : ' and no deliverable URL or file attached'} matching: ${tokens.slice(0, 4).join(', ') || criterion}.`,
    };
  });

  const metCount = checklist.filter((c) => c.met).length;
  const criterionCoverage = checklist.length > 0 ? metCount / checklist.length : 0;

  let score = Math.round(
    criterionCoverage * 60 +
      (hasDetailedSummary ? 16 : summary.length >= 15 ? 8 : 0) +
      (hasTechnicalEvidence ? 12 : 0) +
      (hasVerifiableProof ? 12 : 0),
  );
  score = Math.max(0, Math.min(100, score));

  const allMet = metCount === checklist.length;
  const verdict = normalizeVerdict(null, score, allMet);

  const strengths = [];
  if (hasVerifiableLinks) {
    strengths.push(`${validLinks.length} verifiable deliverable link${validLinks.length === 1 ? '' : 's'} attached.`);
  }
  if (hasUploadedFiles) {
    strengths.push(`${allAttachmentNames.length} uploaded proof file${allAttachmentNames.length === 1 ? '' : 's'} attached.`);
  }
  if (hasDetailedSummary) {
    strengths.push('Clear implementation summary provided.');
  }
  if (hasTechnicalEvidence) {
    strengths.push('Supporting technical verification notes or progress logs included.');
  }
  if (metCount > 0) {
    strengths.push(`${metCount} of ${checklist.length} acceptance criteria evidenced.`);
  }

  const gaps = checklist
    .filter((c) => !c.met)
    .map((c) => `Criterion needs clearer proof: ${c.criterion}`)
    .slice(0, 5);
  if (!hasVerifiableProof) {
    gaps.push('Attach at least one valid deliverable URL or proof file (screenshot, PDF, ZIP, or demo).');
  }
  if (!hasDetailedSummary) {
    gaps.push('Expand the work summary with concrete features completed and test verification results.');
  }

  const reportSummary =
    verdict === 'PASS'
      ? `Submission verifies all ${checklist.length} milestone criteria (${score}% confidence) with deliverable links and technical notes ready for client sign-off.`
      : verdict === 'NEEDS_REVISION'
        ? `Submission addresses ${metCount} of ${checklist.length} criteria (${score}% confidence), but needs additional evidence or deliverable links before approval.`
        : `Submission lacks sufficient technical evidence (${score}% confidence, ${metCount}/${checklist.length} criteria matched). Add implementation notes and verifiable links.`;

  return {
    score,
    verdict,
    summary: reportSummary,
    checklist,
    strengths,
    gaps: verdict === 'PASS' ? [] : gaps,
    aiProvider: 'verifylog-verifier',
  };
}

function normalizeVerificationReport(raw, fallbackReport, expectedCriteria) {
  if (!raw || typeof raw !== 'object') return fallbackReport;

  const scoreNum = Number(raw.score);
  const score = Number.isFinite(scoreNum)
    ? Math.max(0, Math.min(100, Math.round(scoreNum)))
    : fallbackReport.score;

  const rawChecklist = Array.isArray(raw.checklist) ? raw.checklist : [];
  const checklist =
    rawChecklist.length > 0
      ? rawChecklist
          .filter((item) => item && typeof item.criterion === 'string' && item.criterion.trim())
          .map((item) => ({
            criterion: item.criterion.trim(),
            met: Boolean(item.met),
            evidence:
              typeof item.evidence === 'string' && item.evidence.trim()
                ? item.evidence.trim()
                : item.met
                  ? 'Evidenced in submitted deliverables.'
                  : 'Needs stronger verification proof.',
          }))
      : fallbackReport.checklist;

  // Ensure every expected criterion appears if LLM skipped items
  for (const criterion of expectedCriteria) {
    const exists = checklist.some(
      (item) => item.criterion.toLowerCase() === criterion.toLowerCase(),
    );
    if (!exists) {
      const fb = fallbackReport.checklist.find(
        (item) => item.criterion.toLowerCase() === criterion.toLowerCase(),
      );
      if (fb) checklist.push(fb);
    }
  }

  const allMet = checklist.length > 0 && checklist.every((c) => c.met);
  const verdict = normalizeVerdict(raw.verdict, score, allMet);
  const summary =
    typeof raw.summary === 'string' && raw.summary.trim().length >= 15
      ? raw.summary.trim()
      : fallbackReport.summary;

  return {
    score,
    verdict,
    summary,
    checklist,
    strengths: toCleanStringList(raw.strengths, fallbackReport.strengths),
    gaps:
      verdict === 'PASS'
        ? toCleanStringList(raw.gaps, [])
        : toCleanStringList(raw.gaps, fallbackReport.gaps),
  };
}

export async function verifyMilestoneWork({ contract, milestone, submission, priorLogs = [] }) {
  const localReport = buildLocalVerificationReport({ milestone, submission, priorLogs });
  const expectedCriteria = localReport.checklist.map((c) => c.criterion);

  const payload = {
    contract: {
      contractCode: contract.contractCode,
      title: contract.title,
      scopeOfWork: contract.scopeOfWork,
      estimatedTimeline: contract.estimatedTimeline,
    },
    milestone: {
      orderIndex: milestone.orderIndex,
      title: milestone.title,
      description: milestone.description,
      deliverables: milestone.deliverables,
      acceptanceCriteria: milestone.acceptanceCriteria,
      estimatedDuration: milestone.estimatedDuration,
    },
    submission: {
      summary: submission.summary,
      deliverableLinks: submission.deliverableLinks,
      evidenceNotes: submission.evidenceNotes,
      attachedFiles: Array.isArray(submission.attachments)
        ? submission.attachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
            sizeBytes: a.sizeBytes,
          }))
        : [],
    },
    priorWorkLogs: priorLogs.slice(0, 6).map((log) => ({
      summary: log.summary,
      deliverableLinks: log.deliverableLinks,
      evidenceNotes: log.evidenceNotes,
      attachedFiles: Array.isArray(log.attachments)
        ? log.attachments.map((a) => ({
            name: a.name,
            mimeType: a.mimeType,
          }))
        : [],
      createdAt: log.createdAt,
    })),
  };

  const llmResult = await callVerificationLlm(payload);
  if (!llmResult) {
    return localReport;
  }

  const normalized = normalizeVerificationReport(llmResult.parsed, localReport, expectedCriteria);
  return {
    ...normalized,
    aiProvider: llmResult.provider,
  };
}
