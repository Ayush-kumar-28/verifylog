import { env } from '../../config/env.js';

const VALID_OUTCOMES = new Set([
  'FULL_REFUND',
  'PARTIAL_SPLIT',
  'RESUME_WORK',
  'MUTUAL_CANCEL',
]);

const MEDIATION_SYSTEM_PROMPT = `You are VerifyLog AI Dispute Mediator — an impartial escrow & contract resolution analyst.

Review the contract scope, milestone completion & AI verification scores, escrow figures (funded, released, refunded, remainingHeld), and the dispute claim.
Recommend a fair outcome from ONLY:
- "FULL_REFUND": Return all remaining held escrow to the client and cancel the contract.
- "PARTIAL_SPLIT": Refund part of the remaining held escrow to the client and release the remainder to the freelancer for completed/verified work, then close the contract.
- "RESUME_WORK": Keep remaining escrow held and continue active milestone delivery.
- "MUTUAL_CANCEL": Mutually terminate the contract and refund remaining held escrow cleanly.

Rules:
- suggestedRefundAmount MUST be an integer between 0 and remainingHeld.
- For FULL_REFUND or MUTUAL_CANCEL, suggestedRefundAmount should equal remainingHeld (or 0 if unfunded).
- For RESUME_WORK, suggestedRefundAmount MUST be 0.
- For PARTIAL_SPLIT, suggestedRefundAmount should be strictly between 0 and remainingHeld (when remainingHeld >= 2).
- Respond ONLY with valid JSON:
{
  "summary": "2-3 sentence neutral mediation assessment citing escrow held and work progress.",
  "recommendedOutcome": "FULL_REFUND",
  "suggestedRefundAmount": 1200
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

export function computeRemainingHeldEscrow(contract) {
  const funded = Number(contract?.escrowFundedAmount || 0);
  const released = Number(contract?.escrowReleasedAmount || 0);
  const refunded = Number(contract?.escrowRefundedAmount || 0);
  return Math.max(0, funded - released - refunded);
}

function normalizeAiMediationResult(parsed, remainingHeld, provider) {
  if (!parsed || typeof parsed !== 'object') return null;
  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
  const outcome = VALID_OUTCOMES.has(parsed.recommendedOutcome)
    ? parsed.recommendedOutcome
    : null;
  if (!summary || !outcome) return null;

  let refundAmount = Number.isFinite(Number(parsed.suggestedRefundAmount))
    ? Math.round(Number(parsed.suggestedRefundAmount))
    : 0;
  refundAmount = Math.max(0, Math.min(remainingHeld, refundAmount));

  if (outcome === 'RESUME_WORK') {
    refundAmount = 0;
  } else if (outcome === 'FULL_REFUND' || outcome === 'MUTUAL_CANCEL') {
    refundAmount = remainingHeld;
  } else if (outcome === 'PARTIAL_SPLIT' && remainingHeld >= 2) {
    refundAmount = Math.max(1, Math.min(remainingHeld - 1, refundAmount || Math.round(remainingHeld / 2)));
  }

  return {
    aiMediationSummary: summary,
    aiRecommendedOutcome: outcome,
    aiSuggestedRefundAmount: refundAmount,
    aiProvider: provider,
  };
}

async function callMediationLlm(payloadObj) {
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
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: MEDIATION_SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json',
            },
          }),
        });
        if (!response.ok) continue;
        const data = await response.json();
        const text =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p?.text || '')
            .join('\n')
            .trim() || '';
        const parsed = extractJsonObject(text);
        if (parsed) return { parsed, provider: `gemini:${model}` };
      } catch {
        // try next model
      }
    }
  }

  if (env.openaiApiKey) {
    try {
      const response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.openaiApiKey}`,
        },
        body: JSON.stringify({
          model: env.openaiModel || 'gpt-4o-mini',
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: MEDIATION_SYSTEM_PROMPT },
            { role: 'user', content: userContent },
          ],
        }),
      });
      if (response.ok) {
        const data = await response.json();
        const text = data?.choices?.[0]?.message?.content?.trim() || '';
        const parsed = extractJsonObject(text);
        if (parsed) return { parsed, provider: `openai:${env.openaiModel || 'gpt-4o-mini'}` };
      }
    } catch {
      // fall through to deterministic mediator
    }
  }

  return null;
}

export function buildDeterministicMediation({
  contract,
  milestone,
  reason,
  openedByRole,
  currency = 'USD',
}) {
  const remainingHeld = computeRemainingHeldEscrow(contract);
  const milestones = Array.isArray(contract?.milestones) ? contract.milestones : [];
  const approvedCount = milestones.filter((m) => m.status === 'APPROVED').length;
  const submittedOrActive = milestones.filter(
    (m) => m.status === 'SUBMITTED' || m.status === 'IN_PROGRESS' || m.status === 'REVISION_REQUESTED',
  ).length;
  const aiScore = typeof milestone?.latestAiScore === 'number' ? milestone.latestAiScore : null;

  let outcome = 'PARTIAL_SPLIT';
  let refundAmount = remainingHeld >= 2 ? Math.round(remainingHeld * 0.5) : remainingHeld;
  let rationale = '';

  if (remainingHeld === 0) {
    outcome = reason === 'MUTUAL_CANCELLATION' ? 'MUTUAL_CANCEL' : 'RESUME_WORK';
    refundAmount = 0;
    rationale =
      'No escrowed funds remain held on this contract, so settlement focuses on alignment or clean closure without an escrow transfer.';
  } else if (reason === 'MUTUAL_CANCELLATION') {
    if (approvedCount === 0 && submittedOrActive === 0) {
      outcome = 'MUTUAL_CANCEL';
      refundAmount = remainingHeld;
      rationale = `No milestones have been approved or submitted yet; a mutual cancellation cleanly returns the held ${currency} ${remainingHeld.toLocaleString()} to the client.`;
    } else {
      outcome = 'PARTIAL_SPLIT';
      refundAmount = remainingHeld >= 2 ? Math.round(remainingHeld * 0.6) : remainingHeld;
      rationale = `With ${submittedOrActive} active/submitted milestone(s) and ${approvedCount} approved, splitting the remaining ${currency} ${remainingHeld.toLocaleString()} fairly compensates recorded work while returning unused balance.`;
    }
  } else if (
    (reason === 'UNRESPONSIVE' || reason === 'MISSED_DEADLINE') &&
    openedByRole === 'CLIENT' &&
    (aiScore === null || aiScore < 50)
  ) {
    outcome = 'FULL_REFUND';
    refundAmount = remainingHeld;
    rationale = `Delay or unresponsiveness without verified milestone proof supports returning the remaining held ${currency} ${remainingHeld.toLocaleString()} to the client.`;
  } else if (aiScore !== null && aiScore >= 75) {
    outcome = 'RESUME_WORK';
    refundAmount = 0;
    rationale = `Referenced milestone already scored ${aiScore}% in AI verification; continuing structured review or targeted revisions protects both parties before cancelling.`;
  } else {
    outcome = remainingHeld >= 2 ? 'PARTIAL_SPLIT' : 'FULL_REFUND';
    refundAmount = outcome === 'PARTIAL_SPLIT' ? Math.round(remainingHeld * 0.5) : remainingHeld;
    rationale = `Evaluating ${milestones.length} milestone(s) (${approvedCount} approved) against ${currency} ${remainingHeld.toLocaleString()} remaining in escrow supports a negotiated ${outcome === 'PARTIAL_SPLIT' ? 'partial split' : 'refund'} settlement.`;
  }

  return {
    aiMediationSummary: rationale,
    aiRecommendedOutcome: outcome,
    aiSuggestedRefundAmount: refundAmount,
    aiProvider: 'verifylog-mediator',
  };
}

/**
 * Generates an impartial dispute mediation recommendation via LLM with deterministic fallback.
 */
export async function mediateContractDispute({
  contract,
  milestone,
  reason,
  openedByRole,
  title,
  description,
  evidenceNotes,
}) {
  const remainingHeld = computeRemainingHeldEscrow(contract);
  const llmResult = await callMediationLlm({
    contractTitle: contract?.title,
    currency: contract?.currency || 'USD',
    totalAmount: contract?.totalAmount || 0,
    escrowFundedAmount: contract?.escrowFundedAmount || 0,
    escrowReleasedAmount: contract?.escrowReleasedAmount || 0,
    escrowRefundedAmount: contract?.escrowRefundedAmount || 0,
    remainingHeld,
    milestones: (contract?.milestones || []).map((m) => ({
      title: m.title,
      amount: m.amount,
      status: m.status,
      latestAiScore: m.latestAiScore,
      latestAiVerdict: m.latestAiVerdict,
    })),
    disputedMilestone: milestone
      ? {
          title: milestone.title,
          amount: milestone.amount,
          status: milestone.status,
          latestAiScore: milestone.latestAiScore,
          latestAiVerdict: milestone.latestAiVerdict,
        }
      : null,
    dispute: {
      reason,
      openedByRole,
      title,
      description,
      evidenceNotes: evidenceNotes || null,
    },
  });

  if (llmResult) {
    const normalized = normalizeAiMediationResult(
      llmResult.parsed,
      remainingHeld,
      llmResult.provider,
    );
    if (normalized) return normalized;
  }

  return buildDeterministicMediation({
    contract,
    milestone,
    reason,
    openedByRole,
    currency: contract?.currency || 'USD',
  });
}
