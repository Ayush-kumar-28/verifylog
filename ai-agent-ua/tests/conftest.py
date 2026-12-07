"""Shared pytest fixtures and deterministic mock LLM client."""

from collections.abc import Callable
from typing import Any, TypeVar

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel

from app.agents.project_understanding.agent import ProjectUnderstandingAgent
from app.agents.project_understanding.schemas import (
    BriefDraftPayload,
    BudgetContext,
    BudgetInfo,
    BudgetOrTimelineStatus,
    ClarificationQuestion,
    CollectedContext,
    ContextAnalysisResult,
    DimensionName,
    DimensionStatus,
    ProjectFeature,
    ProjectScope,
    TimelineContext,
    TimelineInfo,
)
from app.api.v1.understanding import get_understanding_agent
from app.llm.base import LLMClient
from app.main import create_app
from app.storage.memory_store import MemorySessionRepository

T = TypeVar("T", bound=BaseModel)


class FakeLLMClient(LLMClient):
    """Deterministic mock LLM client for offline unit and API tests."""

    def __init__(
        self,
        analysis_handler: Callable[[str], ContextAnalysisResult] | None = None,
        brief_handler: Callable[[str], BriefDraftPayload] | None = None,
    ) -> None:
        self._analysis_handler = analysis_handler or self._default_analysis
        self._brief_handler = brief_handler or self._default_brief
        self.calls: list[dict[str, Any]] = []

    async def generate_structured(
        self,
        system_prompt: str,
        user_prompt: str,
        response_schema: type[T],
    ) -> T:
        self.calls.append(
            {
                "schema": response_schema.__name__,
                "system_prompt": system_prompt,
                "user_prompt": user_prompt,
            }
        )
        if response_schema is ContextAnalysisResult:
            result = self._analysis_handler(user_prompt)
            return response_schema.model_validate(result)
        if response_schema is BriefDraftPayload:
            result = self._brief_handler(user_prompt)
            return response_schema.model_validate(result)
        raise AssertionError(f"Unexpected schema requested in FakeLLMClient: {response_schema}")

    @staticmethod
    def _default_analysis(user_prompt: str) -> ContextAnalysisResult:
        return ContextAnalysisResult(
            updated_context=CollectedContext(
                project_summary="A tutoring marketplace platform.",
                dimension_statuses={
                    DimensionName.USERS: DimensionStatus.MISSING,
                    DimensionName.FEATURES: DimensionStatus.PARTIAL,
                    DimensionName.INTEGRATIONS: DimensionStatus.MISSING,
                    DimensionName.BUDGET: DimensionStatus.MISSING,
                    DimensionName.TIMELINE: DimensionStatus.MISSING,
                    DimensionName.EXPECTED_OUTCOMES: DimensionStatus.MISSING,
                },
                features_notes=["Tutor booking"],
            ),
            ready_to_generate_brief=False,
            assistant_reply="Great idea! Let me ask a few quick questions to clarify the scope.",
            clarification_questions=[
                ClarificationQuestion(
                    dimension=DimensionName.USERS,
                    question="Who are your primary target users (e.g., K-12 parents, college students)?",
                    why_it_matters="Defines user roles and onboarding flows.",
                ),
                ClarificationQuestion(
                    dimension=DimensionName.BUDGET,
                    question="Do you have an estimated budget range for this project?",
                    why_it_matters="Helps freelancers propose realistic scope options.",
                ),
            ],
        )

    @staticmethod
    def _default_brief(user_prompt: str) -> BriefDraftPayload:
        return BriefDraftPayload(
            overview="Web platform for booking verified local tutors.",
            problem_statement="Parents struggle to find and schedule trustworthy local tutors.",
            target_users=["Parents", "Local Tutors", "Platform Admins"],
            scope=ProjectScope(
                in_scope=["Tutor profiles", "Booking calendar", "Online payments"],
                out_of_scope=["Native iOS/Android mobile apps in v1"],
            ),
            features=[
                ProjectFeature(
                    name="Tutor Search & Booking",
                    description="Search tutors by subject and book available time slots.",
                    priority="must_have",
                )
            ],
            functional_requirements=["Users can register, search tutors, and complete bookings."],
            deliverables=["Responsive web application", "Admin dashboard", "API documentation"],
            estimated_budget=BudgetInfo(
                status=BudgetOrTimelineStatus.NOT_PROVIDED,
                currency=None,
                min_amount=None,
                max_amount=None,
                notes="Not provided by client.",
            ),
            timeline=TimelineInfo(
                status=BudgetOrTimelineStatus.NOT_PROVIDED,
                duration_weeks=None,
                target_launch_date=None,
                notes="Not provided by client.",
            ),
            acceptance_criteria=["Clients can search tutors and complete a booking end-to-end."],
        )


def make_full_context(
    budget_provided: bool = False,
    timeline_provided: bool = False,
) -> CollectedContext:
    """Helper to construct a complete CollectedContext for tests."""
    return CollectedContext(
        project_summary="Verified tutor booking web app",
        dimension_statuses={
            DimensionName.USERS: DimensionStatus.PROVIDED,
            DimensionName.FEATURES: DimensionStatus.PROVIDED,
            DimensionName.INTEGRATIONS: DimensionStatus.PROVIDED,
            DimensionName.BUDGET: (
                DimensionStatus.PROVIDED if budget_provided else DimensionStatus.CLIENT_UNDECIDED
            ),
            DimensionName.TIMELINE: (
                DimensionStatus.PROVIDED if timeline_provided else DimensionStatus.CLIENT_UNDECIDED
            ),
            DimensionName.EXPECTED_OUTCOMES: DimensionStatus.PROVIDED,
        },
        users_notes=["Parents", "Tutors"],
        features_notes=["Search", "Booking", "Reviews"],
        integrations_notes=["Stripe", "Google Calendar"],
        expected_outcomes_notes=["Launch MVP for 100 local tutors"],
        budget=(
            BudgetContext(
                provided_by_client=True,
                status=BudgetOrTimelineStatus.PROVIDED,
                currency="USD",
                min_amount=3000,
                max_amount=5000,
                notes="Client stated $3,000 - $5,000.",
            )
            if budget_provided
            else BudgetContext(
                provided_by_client=False,
                status=BudgetOrTimelineStatus.NOT_PROVIDED,
                notes="Client has not decided on budget yet.",
            )
        ),
        timeline=(
            TimelineContext(
                provided_by_client=True,
                status=BudgetOrTimelineStatus.PROVIDED,
                duration_weeks=8,
                target_launch_date="2026-09-01",
                notes="Client wants launch in 8 weeks.",
            )
            if timeline_provided
            else TimelineContext(
                provided_by_client=False,
                status=BudgetOrTimelineStatus.NOT_PROVIDED,
                notes="Client has not decided on timeline yet.",
            )
        ),
    )


@pytest.fixture
def memory_repo() -> MemorySessionRepository:
    return MemorySessionRepository()


@pytest.fixture
def make_test_client() -> Callable[[FakeLLMClient], TestClient]:
    """Return a factory creating a FastAPI TestClient wired with a given FakeLLMClient."""

    def _factory(fake_llm: FakeLLMClient) -> TestClient:
        app = create_app()
        repo = MemorySessionRepository()
        agent = ProjectUnderstandingAgent(
            llm_client=fake_llm,
            repository=repo,
            max_clarification_rounds=4,
        )
        app.dependency_overrides[get_understanding_agent] = lambda: agent
        return TestClient(app)

    return _factory
