import { DIMENSION_NAMES } from './schemas.js';

const OPEN_DIMENSION_STATUSES = new Set(['missing', 'partial']);

function deepClone(obj) {
  return structuredClone(obj);
}

export function computeMissingDimensions(context) {
  const statuses = context?.dimension_statuses ?? {};
  return DIMENSION_NAMES.filter((dim) =>
    OPEN_DIMENSION_STATUSES.has(statuses[dim] ?? 'missing'),
  );
}

export function filterClarificationQuestions(questions, context, maxQuestions = 4) {
  const openDims = new Set(computeMissingDimensions(context));
  const filtered = [];
  const seen = new Set();

  for (const item of questions ?? []) {
    if (!openDims.has(item.dimension) || seen.has(item.dimension)) {
      continue;
    }
    filtered.push(item);
    seen.add(item.dimension);
    if (filtered.length >= maxQuestions) break;
  }
  return filtered;
}

export function sanitizeCollectedContext(context) {
  const sanitized = deepClone(context);

  if (!sanitized.budget.provided_by_client || sanitized.budget.status !== 'provided') {
    if (sanitized.budget.status === 'provided') {
      sanitized.budget.status = 'not_provided';
    }
    sanitized.budget.provided_by_client = false;
    sanitized.budget.currency = null;
    sanitized.budget.min_amount = null;
    sanitized.budget.max_amount = null;
    if (!sanitized.budget.notes?.trim()) {
      sanitized.budget.notes = 'Not specified by client yet.';
    }
  } else if (
    sanitized.budget.min_amount != null &&
    sanitized.budget.max_amount != null &&
    sanitized.budget.min_amount > sanitized.budget.max_amount
  ) {
    [sanitized.budget.min_amount, sanitized.budget.max_amount] = [
      sanitized.budget.max_amount,
      sanitized.budget.min_amount,
    ];
  }

  if (!sanitized.timeline.provided_by_client || sanitized.timeline.status !== 'provided') {
    if (sanitized.timeline.status === 'provided') {
      sanitized.timeline.status = 'not_provided';
    }
    sanitized.timeline.provided_by_client = false;
    sanitized.timeline.duration_weeks = null;
    sanitized.timeline.target_launch_date = null;
    if (!sanitized.timeline.notes?.trim()) {
      sanitized.timeline.notes = 'Not specified by client yet.';
    }
  }

  return sanitized;
}

export function enforceNoInventedBudgetOrTimeline(brief, context) {
  const cleanContext = sanitizeCollectedContext(context);
  const updated = deepClone(brief);

  if (!cleanContext.budget.provided_by_client) {
    const status = cleanContext.budget.status === 'flexible' ? 'flexible' : 'not_provided';
    const defaultNote =
      status === 'flexible'
        ? 'Client indicated budget is flexible / TBD.'
        : 'Not provided by client.';
    updated.estimated_budget = {
      status,
      currency: null,
      min_amount: null,
      max_amount: null,
      notes: cleanContext.budget.notes || defaultNote,
    };
  } else {
    let minAmt = updated.estimated_budget.min_amount;
    let maxAmt = updated.estimated_budget.max_amount;
    if (minAmt == null && maxAmt == null) {
      minAmt = cleanContext.budget.min_amount;
      maxAmt = cleanContext.budget.max_amount;
    }
    if (minAmt != null && maxAmt != null && minAmt > maxAmt) {
      [minAmt, maxAmt] = [maxAmt, minAmt];
    }
    updated.estimated_budget = {
      status: 'provided',
      currency: updated.estimated_budget.currency || cleanContext.budget.currency,
      min_amount: minAmt,
      max_amount: maxAmt,
      notes: updated.estimated_budget.notes || cleanContext.budget.notes,
    };
  }

  if (!cleanContext.timeline.provided_by_client) {
    const status = cleanContext.timeline.status === 'flexible' ? 'flexible' : 'not_provided';
    const defaultNote =
      status === 'flexible'
        ? 'Client indicated timeline is flexible / TBD.'
        : 'Not provided by client.';
    updated.timeline = {
      status,
      duration_weeks: null,
      target_launch_date: null,
      notes: cleanContext.timeline.notes || defaultNote,
    };
  } else {
    updated.timeline = {
      status: 'provided',
      duration_weeks:
        updated.timeline.duration_weeks ?? cleanContext.timeline.duration_weeks,
      target_launch_date:
        updated.timeline.target_launch_date || cleanContext.timeline.target_launch_date,
      notes: updated.timeline.notes || cleanContext.timeline.notes,
    };
  }

  return updated;
}

export function sanitizeBudgetSuggestions(brief, context) {
  const updated = deepClone(brief);
  let normalized = (updated.budget_suggestions ?? []).map((tier) => {
    let minAmt = Math.max(0, Number(tier.min_amount) || 0);
    let maxAmt = Math.max(0, Number(tier.max_amount) || 0);
    if (minAmt > maxAmt) [minAmt, maxAmt] = [maxAmt, minAmt];
    return {
      tier_name: tier.tier_name?.trim() || 'Suggested Tier',
      currency: (tier.currency || 'USD').trim().toUpperCase(),
      min_amount: minAmt,
      max_amount: maxAmt,
      estimated_timeline_weeks: tier.estimated_timeline_weeks?.trim() || '4 - 6 weeks',
      scope_summary: tier.scope_summary?.trim() || 'Covers core project deliverables.',
      recommended: Boolean(tier.recommended),
    };
  });

  if (normalized.length === 0) {
    const hasMobile =
      (updated.platforms ?? []).some((p) => p.toLowerCase().includes('mobile')) ||
      (context.features_notes ?? []).some((n) => n.toLowerCase().includes('mobile'));
    const hasIntegrations = (context.integrations_notes ?? []).length > 0;
    const multiplier = hasMobile ? 1.5 : hasIntegrations ? 1.2 : 1.0;

    normalized = [
      {
        tier_name: 'Lean MVP',
        currency: 'USD',
        min_amount: Math.round((1500 * multiplier) / 100) * 100,
        max_amount: Math.round((3000 * multiplier) / 100) * 100,
        estimated_timeline_weeks: hasMobile ? '6 - 8 weeks' : '4 - 6 weeks',
        scope_summary: 'Essential core workflows, basic auth, and launch-ready deployment.',
        recommended: false,
      },
      {
        tier_name: 'Standard v1',
        currency: 'USD',
        min_amount: Math.round((3000 * multiplier) / 100) * 100,
        max_amount: Math.round((6000 * multiplier) / 100) * 100,
        estimated_timeline_weeks: hasMobile ? '8 - 10 weeks' : '6 - 8 weeks',
        scope_summary: 'Full v1 feature set, integrations, admin controls, and automated QA.',
        recommended: true,
      },
      {
        tier_name: 'Full Scale',
        currency: 'USD',
        min_amount: Math.round((6000 * multiplier) / 100) * 100,
        max_amount: Math.round((10000 * multiplier) / 100) * 100,
        estimated_timeline_weeks: '10 - 14 weeks',
        scope_summary: 'Extended integrations, analytics, multi-platform polish, and support.',
        recommended: false,
      },
    ];
  } else if (!normalized.some((t) => t.recommended)) {
    normalized[Math.floor(normalized.length / 2)].recommended = true;
  }

  updated.budget_suggestions = normalized;
  return updated;
}

export function enforceApprovalGate(brief) {
  const gated = deepClone(brief);
  if (gated.status === 'approved' && gated.approved_at) {
    gated.ready_for_matching = true;
  } else {
    gated.status = 'awaiting_approval';
    gated.approved_at = null;
    gated.ready_for_matching = false;
  }
  return gated;
}
