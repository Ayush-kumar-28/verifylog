"""Integration tests for multi-turn context, revisions, SQLite persistence, and approval gate."""

from pathlib import Path

import pytest

from app.agents.project_understanding.agent import (
    InvalidSessionStateError,
    ProjectUnderstandingAgent,
)
from app.agents.project_understanding.schemas import (
    ApproveBriefRequest,
    BriefDraftPayload,
    BriefStatus,
    BudgetInfo,
    BudgetOrTimelineStatus,
    ContextAnalysisResult,
    ProjectFeature,
    ProjectScope,
    SendMessageRequest,
    SessionState,
    StartSessionRequest,
    TimelineInfo,
    UnderstandingSession,
)
from app.storage.sqlite_store import SQLiteSessionRepository
from tests.conftest import FakeLLMClient, make_full_context


@pytest.mark.anyio
async def test_multi_turn_flow_maintains_context_and_requires_approval(tmp_path: Path) -> None:
    turn_counter = {"count": 0}

    def analysis_handler(user_prompt: str) -> ContextAnalysisResult:
        turn_counter["count"] += 1
        if turn_counter["count"] == 1:
            return FakeLLMClient._default_analysis(user_prompt)
        return ContextAnalysisResult(
            updated_context=make_full_context(budget_provided=False, timeline_provided=False),
            ready_to_generate_brief=True,
            assistant_reply="Thanks, I have enough details to prepare your brief.",
            clarification_questions=[],
        )

    def brief_handler(_: str) -> BriefDraftPayload:
        # Simulate LLM trying to invent numbers even though client didn't provide budget/timeline
        return BriefDraftPayload(
            overview="Tutor booking platform",
            problem_statement="Hard to verify and schedule local tutors.",
            target_users=["Parents", "Tutors"],
            scope=ProjectScope(in_scope=["Booking"], out_of_scope=["Mobile app"]),
            features=[
                ProjectFeature(name="Booking", description="Schedule lessons", priority="must_have")
            ],
            functional_requirements=["Users can book sessions."],
            deliverables=["Web app MVP"],
            estimated_budget=BudgetInfo(
                status=BudgetOrTimelineStatus.PROVIDED,
                currency="USD",
                min_amount=8000,
                max_amount=12000,
                notes="Invented estimate",
            ),
            timeline=TimelineInfo(
                status=BudgetOrTimelineStatus.PROVIDED,
                duration_weeks=10,
                target_launch_date="2026-12-01",
                notes="Invented timeline",
            ),
            acceptance_criteria=["End-to-end booking flow works."],
        )

    db_path = str(tmp_path / "sessions.db")
    repo = SQLiteSessionRepository(db_path=db_path)
    agent = ProjectUnderstandingAgent(
        llm_client=FakeLLMClient(analysis_handler=analysis_handler, brief_handler=brief_handler),
        repository=repo,
    )

    # Turn 1: initial vague idea -> asks clarification questions
    turn1 = await agent.start_session(
        StartSessionRequest(
            client_id="client_1",
            project_id="proj_1",
            project_idea="I want to build an app for booking local tutors.",
        )
    )
    assert turn1.state == SessionState.GATHERING
    assert len(turn1.clarification_questions) == 2
    assert turn1.brief is None
    assert turn1.ready_for_matching is False

    # Turn 2: client answers without budget/timeline -> generates brief with null budget/timeline
    turn2 = await agent.handle_message(
        turn1.session_id,
        SendMessageRequest(
            message="Parents and tutors. Needs Stripe & Google Calendar. Budget and timeline TBD."
        ),
    )
    assert turn2.state == SessionState.AWAITING_APPROVAL
    assert turn2.brief is not None
    assert turn2.brief.version == 1
    assert turn2.brief.status == BriefStatus.AWAITING_APPROVAL
    assert turn2.ready_for_matching is False
    assert turn2.brief.estimated_budget.status == BudgetOrTimelineStatus.NOT_PROVIDED
    assert turn2.brief.estimated_budget.min_amount is None
    assert turn2.brief.timeline.duration_weeks is None

    # Cannot fetch approved brief before explicit approval
    with pytest.raises(InvalidSessionStateError):
        agent.get_approved_brief(turn1.session_id)

    # Approve brief
    approved_turn = agent.approve_brief(turn1.session_id, ApproveBriefRequest(approved=True))
    assert approved_turn.state == SessionState.APPROVED
    assert approved_turn.ready_for_matching is True
    assert approved_turn.brief is not None
    assert approved_turn.brief.approved_at is not None

    approved_payload = agent.get_approved_brief(turn1.session_id)
    assert approved_payload.ready_for_matching is True

    # Verify SQLite persistence survives a fresh repository instance
    reloaded_repo = SQLiteSessionRepository(db_path=db_path)
    reloaded_session = reloaded_repo.get(turn1.session_id, UnderstandingSession)
    assert reloaded_session is not None
    assert len(reloaded_session.messages) == 5
    assert reloaded_session.state == SessionState.APPROVED

    # Revision after approval resets approval and increments version
    revised_turn = await agent.handle_message(
        turn1.session_id,
        SendMessageRequest(message="Actually, let's also add in-app messaging."),
    )
    assert revised_turn.state == SessionState.AWAITING_APPROVAL
    assert revised_turn.ready_for_matching is False
    assert revised_turn.brief is not None
    assert revised_turn.brief.version == 2
    assert revised_turn.brief.approved_at is None
