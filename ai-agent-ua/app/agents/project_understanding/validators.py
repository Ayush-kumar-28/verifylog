"""Deterministic guardrails and validation rules for the Project Understanding Agent."""

from app.agents.project_understanding.schemas import (
    BriefStatus,
    BudgetInfo,
    BudgetOrTimelineStatus,
    BudgetSuggestionTier,
    ClarificationQuestion,
    CollectedContext,
    DimensionName,
    DimensionStatus,
    ProjectBrief,
    TimelineInfo,
)

OPEN_DIMENSION_STATUSES = {DimensionStatus.MISSING, DimensionStatus.PARTIAL}


def compute_missing_dimensions(context: CollectedContext) -> list[DimensionName]:
    """Return dimensions that are still missing or only partially answered."""
    return [
        dim
        for dim in DimensionName
        if context.dimension_statuses.get(dim, DimensionStatus.MISSING) in OPEN_DIMENSION_STATUSES
    ]


def filter_clarification_questions(
    questions: list[ClarificationQuestion],
    context: CollectedContext,
    max_questions: int = 4,
) -> list[ClarificationQuestion]:
    """Keep only concise, non-duplicate questions for open dimensions."""
    open_dims = set(compute_missing_dimensions(context))
    filtered: list[ClarificationQuestion] = []
    seen_dims: set[DimensionName] = set()

    for item in questions:
        if item.dimension not in open_dims or item.dimension in seen_dims:
            continue
        filtered.append(item)
        seen_dims.add(item.dimension)
        if len(filtered) >= max_questions:
            break

    return filtered


def sanitize_collected_context(context: CollectedContext) -> CollectedContext:
    """Ensure budget and timeline context never retain numbers unless provided by client."""
    sanitized = context.model_copy(deep=True)

    if not sanitized.budget.provided_by_client or sanitized.budget.status != BudgetOrTimelineStatus.PROVIDED:
        if sanitized.budget.status == BudgetOrTimelineStatus.PROVIDED:
            sanitized.budget.status = BudgetOrTimelineStatus.NOT_PROVIDED
        sanitized.budget.provided_by_client = False
        sanitized.budget.currency = None
        sanitized.budget.min_amount = None
        sanitized.budget.max_amount = None
        if not sanitized.budget.notes.strip():
            sanitized.budget.notes = "Not specified by client yet."
    elif (
        sanitized.budget.min_amount is not None
        and sanitized.budget.max_amount is not None
        and sanitized.budget.min_amount > sanitized.budget.max_amount
    ):
        sanitized.budget.min_amount, sanitized.budget.max_amount = (
            sanitized.budget.max_amount,
            sanitized.budget.min_amount,
        )

    if (
        not sanitized.timeline.provided_by_client
        or sanitized.timeline.status != BudgetOrTimelineStatus.PROVIDED
    ):
        if sanitized.timeline.status == BudgetOrTimelineStatus.PROVIDED:
            sanitized.timeline.status = BudgetOrTimelineStatus.NOT_PROVIDED
        sanitized.timeline.provided_by_client = False
        sanitized.timeline.duration_weeks = None
        sanitized.timeline.target_launch_date = None
        if not sanitized.timeline.notes.strip():
            sanitized.timeline.notes = "Not specified by client yet."

    return sanitized


def enforce_no_invented_budget_or_timeline(
    brief: ProjectBrief,
    context: CollectedContext,
) -> ProjectBrief:
    """Guarantee that missing budget or timeline info is never fabricated in the brief."""
    clean_context = sanitize_collected_context(context)
    updated_brief = brief.model_copy(deep=True)

    if not clean_context.budget.provided_by_client:
        status = (
            BudgetOrTimelineStatus.FLEXIBLE
            if clean_context.budget.status == BudgetOrTimelineStatus.FLEXIBLE
            else BudgetOrTimelineStatus.NOT_PROVIDED
        )
        default_note = (
            "Client indicated budget is flexible / TBD."
            if status == BudgetOrTimelineStatus.FLEXIBLE
            else "Not provided by client."
        )
        updated_brief.estimated_budget = BudgetInfo(
            status=status,
            currency=None,
            min_amount=None,
            max_amount=None,
            notes=clean_context.budget.notes or default_note,
        )
    else:
        min_amt = updated_brief.estimated_budget.min_amount
        max_amt = updated_brief.estimated_budget.max_amount
        if min_amt is None and max_amt is None:
            min_amt = clean_context.budget.min_amount
            max_amt = clean_context.budget.max_amount
        if min_amt is not None and max_amt is not None and min_amt > max_amt:
            min_amt, max_amt = max_amt, min_amt

        updated_brief.estimated_budget = BudgetInfo(
            status=BudgetOrTimelineStatus.PROVIDED,
            currency=updated_brief.estimated_budget.currency or clean_context.budget.currency,
            min_amount=min_amt,
            max_amount=max_amt,
            notes=updated_brief.estimated_budget.notes or clean_context.budget.notes,
        )

    if not clean_context.timeline.provided_by_client:
        status = (
            BudgetOrTimelineStatus.FLEXIBLE
            if clean_context.timeline.status == BudgetOrTimelineStatus.FLEXIBLE
            else BudgetOrTimelineStatus.NOT_PROVIDED
        )
        default_note = (
            "Client indicated timeline is flexible / TBD."
            if status == BudgetOrTimelineStatus.FLEXIBLE
            else "Not provided by client."
        )
        updated_brief.timeline = TimelineInfo(
            status=status,
            duration_weeks=None,
            target_launch_date=None,
            notes=clean_context.timeline.notes or default_note,
        )
    else:
        updated_brief.timeline = TimelineInfo(
            status=BudgetOrTimelineStatus.PROVIDED,
            duration_weeks=(
                updated_brief.timeline.duration_weeks
                if updated_brief.timeline.duration_weeks is not None
                else clean_context.timeline.duration_weeks
            ),
            target_launch_date=(
                updated_brief.timeline.target_launch_date
                or clean_context.timeline.target_launch_date
            ),
            notes=updated_brief.timeline.notes or clean_context.timeline.notes,
        )

    return updated_brief


def enforce_approval_gate(brief: ProjectBrief) -> ProjectBrief:
    """Enforce that ready_for_matching is True strictly after explicit approval."""
    gated = brief.model_copy(deep=True)
    if gated.status == BriefStatus.APPROVED and gated.approved_at is not None:
        gated.ready_for_matching = True
    else:
        gated.status = BriefStatus.AWAITING_APPROVAL
        gated.approved_at = None
        gated.ready_for_matching = False
    return gated


def sanitize_budget_suggestions(
    brief: ProjectBrief,
    context: CollectedContext,
) -> ProjectBrief:
    """Normalize AI-suggested budget tiers or provide clean baseline guidance tiers."""
    updated = brief.model_copy(deep=True)
    normalized: list[BudgetSuggestionTier] = []

    for tier in updated.budget_suggestions:
        min_amt = max(0.0, float(tier.min_amount))
        max_amt = max(0.0, float(tier.max_amount))
        if min_amt > max_amt:
            min_amt, max_amt = max_amt, min_amt
        normalized.append(
            BudgetSuggestionTier(
                tier_name=tier.tier_name.strip() or "Suggested Tier",
                currency=(tier.currency or "USD").strip().upper(),
                min_amount=min_amt,
                max_amount=max_amt,
                estimated_timeline_weeks=tier.estimated_timeline_weeks.strip() or "4 - 6 weeks",
                scope_summary=tier.scope_summary.strip() or "Covers core project deliverables.",
                recommended=tier.recommended,
            )
        )

    if not normalized:
        has_mobile = any("mobile" in p.lower() for p in updated.platforms) or any(
            "mobile" in note.lower() for note in context.features_notes
        )
        has_integrations = len(context.integrations_notes) > 0
        multiplier = 1.5 if has_mobile else (1.2 if has_integrations else 1.0)

        normalized = [
            BudgetSuggestionTier(
                tier_name="Lean MVP",
                currency="USD",
                min_amount=round(1500 * multiplier, -2),
                max_amount=round(3000 * multiplier, -2),
                estimated_timeline_weeks="4 - 6 weeks" if not has_mobile else "6 - 8 weeks",
                scope_summary="Essential core workflows, basic auth, and launch-ready deployment.",
                recommended=False,
            ),
            BudgetSuggestionTier(
                tier_name="Standard v1",
                currency="USD",
                min_amount=round(3000 * multiplier, -2),
                max_amount=round(6000 * multiplier, -2),
                estimated_timeline_weeks="6 - 8 weeks" if not has_mobile else "8 - 10 weeks",
                scope_summary="Full v1 feature set, integrations, admin controls, and automated QA.",
                recommended=True,
            ),
            BudgetSuggestionTier(
                tier_name="Full Scale",
                currency="USD",
                min_amount=round(6000 * multiplier, -2),
                max_amount=round(10000 * multiplier, -2),
                estimated_timeline_weeks="10 - 14 weeks",
                scope_summary="Extended integrations, analytics, multi-platform polish, and post-launch support.",
                recommended=False,
            ),
        ]
    elif not any(t.recommended for t in normalized):
        # Mark the middle tier as recommended when none is flagged
        normalized[len(normalized) // 2].recommended = True

    updated.budget_suggestions = normalized
    return updated
