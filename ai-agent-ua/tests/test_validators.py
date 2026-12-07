"""Unit tests for deterministic budget, timeline, question, and approval validators."""

from app.agents.project_understanding.schemas import (
    BriefStatus,
    BudgetContext,
    BudgetInfo,
    BudgetOrTimelineStatus,
    ClarificationQuestion,
    CollectedContext,
    DimensionName,
    DimensionStatus,
    ProjectBrief,
    ProjectFeature,
    ProjectScope,
    TimelineContext,
    TimelineInfo,
    utc_now,
)
from app.agents.project_understanding.validators import (
    enforce_approval_gate,
    enforce_no_invented_budget_or_timeline,
    filter_clarification_questions,
    sanitize_budget_suggestions,
)


def _sample_brief(
    budget: BudgetInfo | None = None,
    timeline: TimelineInfo | None = None,
) -> ProjectBrief:
    return ProjectBrief(
        overview="Overview",
        problem_statement="Problem",
        target_users=["Clients"],
        scope=ProjectScope(in_scope=["Web app"], out_of_scope=["Mobile app"]),
        features=[ProjectFeature(name="Auth", description="Login", priority="must_have")],
        functional_requirements=["FR1"],
        deliverables=["Codebase"],
        estimated_budget=budget or BudgetInfo(),
        timeline=timeline or TimelineInfo(),
        acceptance_criteria=["AC1"],
    )


def test_strips_hallucinated_budget_and_timeline_when_not_provided() -> None:
    context = CollectedContext(
        budget=BudgetContext(provided_by_client=False, status=BudgetOrTimelineStatus.NOT_PROVIDED),
        timeline=TimelineContext(provided_by_client=False, status=BudgetOrTimelineStatus.NOT_PROVIDED),
    )
    # Simulate an LLM hallucinating numbers despite instructions
    hallucinated_brief = _sample_brief(
        budget=BudgetInfo(
            status=BudgetOrTimelineStatus.PROVIDED,
            currency="USD",
            min_amount=5000,
            max_amount=10000,
            notes="Estimated ~$5k-$10k",
        ),
        timeline=TimelineInfo(
            status=BudgetOrTimelineStatus.PROVIDED,
            duration_weeks=12,
            target_launch_date="2026-10-01",
            notes="Estimated 12 weeks",
        ),
    )

    validated = enforce_no_invented_budget_or_timeline(hallucinated_brief, context)

    assert validated.estimated_budget.status == BudgetOrTimelineStatus.NOT_PROVIDED
    assert validated.estimated_budget.currency is None
    assert validated.estimated_budget.min_amount is None
    assert validated.estimated_budget.max_amount is None

    assert validated.timeline.status == BudgetOrTimelineStatus.NOT_PROVIDED
    assert validated.timeline.duration_weeks is None
    assert validated.timeline.target_launch_date is None


def test_preserves_client_provided_budget_and_normalizes_order() -> None:
    context = CollectedContext(
        budget=BudgetContext(
            provided_by_client=True,
            status=BudgetOrTimelineStatus.PROVIDED,
            currency="USD",
            min_amount=6000,
            max_amount=4000,
            notes="Client said 4k-6k USD",
        ),
        timeline=TimelineContext(
            provided_by_client=True,
            status=BudgetOrTimelineStatus.PROVIDED,
            duration_weeks=6,
            target_launch_date="2026-08-15",
            notes="Client wants it in 6 weeks",
        ),
    )
    brief = _sample_brief(
        budget=BudgetInfo(
            status=BudgetOrTimelineStatus.PROVIDED,
            currency="USD",
            min_amount=6000,
            max_amount=4000,
            notes="Client stated $4k-$6k",
        ),
        timeline=TimelineInfo(
            status=BudgetOrTimelineStatus.PROVIDED,
            duration_weeks=6,
            target_launch_date="2026-08-15",
            notes="6 weeks",
        ),
    )

    validated = enforce_no_invented_budget_or_timeline(brief, context)

    assert validated.estimated_budget.status == BudgetOrTimelineStatus.PROVIDED
    assert validated.estimated_budget.min_amount == 4000
    assert validated.estimated_budget.max_amount == 6000
    assert validated.timeline.duration_weeks == 6
    assert validated.timeline.target_launch_date == "2026-08-15"


def test_filter_clarification_questions_skips_provided_and_deduplicates() -> None:
    context = CollectedContext(
        dimension_statuses={
            DimensionName.USERS: DimensionStatus.PROVIDED,
            DimensionName.FEATURES: DimensionStatus.PARTIAL,
            DimensionName.INTEGRATIONS: DimensionStatus.MISSING,
            DimensionName.BUDGET: DimensionStatus.CLIENT_UNDECIDED,
            DimensionName.TIMELINE: DimensionStatus.MISSING,
            DimensionName.EXPECTED_OUTCOMES: DimensionStatus.MISSING,
        }
    )
    questions = [
        ClarificationQuestion(
            dimension=DimensionName.USERS,
            question="Who are your users?",
            why_it_matters="Should be filtered out because USERS is PROVIDED.",
        ),
        ClarificationQuestion(
            dimension=DimensionName.BUDGET,
            question="What is your budget?",
            why_it_matters="Should be filtered out because BUDGET is CLIENT_UNDECIDED.",
        ),
        ClarificationQuestion(
            dimension=DimensionName.FEATURES,
            question="What core features do you need?",
            why_it_matters="Keep.",
        ),
        ClarificationQuestion(
            dimension=DimensionName.FEATURES,
            question="Duplicate feature question?",
            why_it_matters="Should be deduplicated.",
        ),
        ClarificationQuestion(
            dimension=DimensionName.INTEGRATIONS,
            question="Any third-party integrations?",
            why_it_matters="Keep.",
        ),
    ]

    filtered = filter_clarification_questions(questions, context, max_questions=4)

    assert [q.dimension for q in filtered] == [
        DimensionName.FEATURES,
        DimensionName.INTEGRATIONS,
    ]


def test_approval_gate_requires_explicit_approval_and_timestamp() -> None:
    brief = _sample_brief()
    brief.status = BriefStatus.APPROVED
    brief.approved_at = None
    brief.ready_for_matching = True

    gated = enforce_approval_gate(brief)
    assert gated.status == BriefStatus.AWAITING_APPROVAL
    assert gated.ready_for_matching is False

    brief.status = BriefStatus.APPROVED
    brief.approved_at = utc_now()
    approved_gated = enforce_approval_gate(brief)
    assert approved_gated.ready_for_matching is True


def test_budget_suggestions_provided_without_inventing_confirmed_budget() -> None:
    context = CollectedContext(
        features_notes=["Web storefront", "Mobile app"],
        integrations_notes=["Stripe"],
        budget=BudgetContext(provided_by_client=False, status=BudgetOrTimelineStatus.NOT_PROVIDED),
        timeline=TimelineContext(provided_by_client=False, status=BudgetOrTimelineStatus.NOT_PROVIDED),
    )
    brief = _sample_brief()
    brief.platforms = ["website", "mobile_app"]

    brief = enforce_no_invented_budget_or_timeline(brief, context)
    brief = sanitize_budget_suggestions(brief, context)

    assert brief.estimated_budget.status == BudgetOrTimelineStatus.NOT_PROVIDED
    assert brief.estimated_budget.min_amount is None
    assert brief.estimated_budget.max_amount is None
    assert len(brief.budget_suggestions) == 3
    assert any(tier.recommended for tier in brief.budget_suggestions)
    assert all(tier.min_amount <= tier.max_amount for tier in brief.budget_suggestions)
