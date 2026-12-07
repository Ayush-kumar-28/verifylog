"""Pydantic schemas for the Project Understanding Agent, LLM outputs, and REST API."""

from datetime import datetime, timezone
from enum import Enum
from typing import Literal
from uuid import uuid4

from pydantic import BaseModel, Field


def utc_now() -> datetime:
    """Return the current UTC timestamp."""
    return datetime.now(timezone.utc)


class SessionState(str, Enum):
    """Lifecycle states of a project understanding conversation."""

    GATHERING = "gathering"
    AWAITING_APPROVAL = "awaiting_approval"
    APPROVED = "approved"


class DimensionName(str, Enum):
    """Core project scoping dimensions tracked by the agent."""

    USERS = "users"
    FEATURES = "features"
    INTEGRATIONS = "integrations"
    BUDGET = "budget"
    TIMELINE = "timeline"
    EXPECTED_OUTCOMES = "expected_outcomes"


class DimensionStatus(str, Enum):
    """Coverage status for each scoping dimension."""

    MISSING = "missing"
    PARTIAL = "partial"
    PROVIDED = "provided"
    CLIENT_UNDECIDED = "client_undecided"


class BudgetOrTimelineStatus(str, Enum):
    """Explicit grounding status for budget and timeline."""

    PROVIDED = "provided"
    NOT_PROVIDED = "not_provided"
    FLEXIBLE = "flexible"


class BriefStatus(str, Enum):
    """Approval status of a generated project brief."""

    AWAITING_APPROVAL = "awaiting_approval"
    APPROVED = "approved"


class ChatMessage(BaseModel):
    """Single message turn in a conversation session."""

    role: Literal["client", "assistant"]
    content: str
    timestamp: datetime = Field(default_factory=utc_now)


class BudgetContext(BaseModel):
    """Client-stated budget facts (never inferred)."""

    provided_by_client: bool = False
    status: BudgetOrTimelineStatus = BudgetOrTimelineStatus.NOT_PROVIDED
    currency: str | None = None
    min_amount: float | None = None
    max_amount: float | None = None
    notes: str = "Not specified by client yet."


class TimelineContext(BaseModel):
    """Client-stated timeline facts (never inferred)."""

    provided_by_client: bool = False
    status: BudgetOrTimelineStatus = BudgetOrTimelineStatus.NOT_PROVIDED
    duration_weeks: int | None = None
    target_launch_date: str | None = None
    notes: str = "Not specified by client yet."


class DimensionStatuses(BaseModel):
    """Explicit coverage status for each scoping dimension (avoids dict/additionalProperties)."""

    users: DimensionStatus = DimensionStatus.MISSING
    features: DimensionStatus = DimensionStatus.MISSING
    integrations: DimensionStatus = DimensionStatus.MISSING
    budget: DimensionStatus = DimensionStatus.MISSING
    timeline: DimensionStatus = DimensionStatus.MISSING
    expected_outcomes: DimensionStatus = DimensionStatus.MISSING

    def get(
        self,
        dimension: DimensionName | str,
        default: DimensionStatus = DimensionStatus.MISSING,
    ) -> DimensionStatus:
        """Read status by DimensionName enum or field name."""
        key = dimension.value if isinstance(dimension, DimensionName) else str(dimension)
        return getattr(self, key, default)


class CollectedContext(BaseModel):
    """Accumulated structured knowledge across conversation turns."""

    project_summary: str = ""
    dimension_statuses: DimensionStatuses = Field(default_factory=DimensionStatuses)
    users_notes: list[str] = Field(default_factory=list)
    features_notes: list[str] = Field(default_factory=list)
    integrations_notes: list[str] = Field(default_factory=list)
    expected_outcomes_notes: list[str] = Field(default_factory=list)
    constraints_and_preferences: list[str] = Field(default_factory=list)
    budget: BudgetContext = Field(default_factory=BudgetContext)
    timeline: TimelineContext = Field(default_factory=TimelineContext)


class ClarificationQuestion(BaseModel):
    """A focused clarification question linked to a scoping dimension."""

    dimension: DimensionName
    question: str
    why_it_matters: str
    suggested_options: list[str] = Field(
        default_factory=list,
        description="2-4 clickable quick-reply options to help the client answer quickly.",
    )


# --- LLM Structured Output Schemas ---


class ContextAnalysisResult(BaseModel):
    """Structured output returned by the LLM after analyzing the latest client message."""

    updated_context: CollectedContext
    ready_to_generate_brief: bool = Field(
        description=(
            "True only if enough information exists to draft a useful brief, "
            "or if the client explicitly asked to generate the brief now."
        )
    )
    client_requested_brief_now: bool = Field(
        default=False,
        description="True if the client explicitly asked to generate or skip ahead to the brief.",
    )
    assistant_reply: str = Field(
        description="Friendly, concise natural-language acknowledgment to show the client."
    )
    clarification_questions: list[ClarificationQuestion] = Field(
        default_factory=list,
        description="Up to 4 prioritized questions targeting only missing or partial dimensions.",
    )


class ProjectScope(BaseModel):
    """Explicit in-scope and out-of-scope boundaries."""

    in_scope: list[str] = Field(default_factory=list)
    out_of_scope: list[str] = Field(default_factory=list)


class ProjectFeature(BaseModel):
    """Structured feature item inside a project brief."""

    name: str
    description: str
    priority: Literal["must_have", "should_have", "nice_to_have"] = "must_have"


class BudgetInfo(BaseModel):
    """Budget section of the project brief."""

    status: BudgetOrTimelineStatus = BudgetOrTimelineStatus.NOT_PROVIDED
    currency: str | None = None
    min_amount: float | None = None
    max_amount: float | None = None
    notes: str = "Not specified by client."


class TimelineInfo(BaseModel):
    """Timeline section of the project brief."""

    status: BudgetOrTimelineStatus = BudgetOrTimelineStatus.NOT_PROVIDED
    duration_weeks: int | None = None
    target_launch_date: str | None = None
    notes: str = "Not specified by client."


class BudgetSuggestionTier(BaseModel):
    """AI-suggested budget & scope tier for client guidance (never treated as confirmed)."""

    tier_name: str
    currency: str = "USD"
    min_amount: float
    max_amount: float
    estimated_timeline_weeks: str
    scope_summary: str
    recommended: bool = False


class BriefDraftPayload(BaseModel):
    """Raw structured brief content generated by the LLM (before approval & metadata)."""

    title: str = ""
    overview: str
    problem_statement: str
    platforms: list[str] = Field(default_factory=lambda: ["website"])
    target_users: list[str]
    scope: ProjectScope
    features: list[ProjectFeature]
    functional_requirements: list[str]
    recommended_skills: list[str] = Field(default_factory=list)
    deliverables: list[str]
    estimated_budget: BudgetInfo
    timeline: TimelineInfo
    budget_suggestions: list[BudgetSuggestionTier] = Field(default_factory=list)
    acceptance_criteria: list[str]


class ProjectBrief(BriefDraftPayload):
    """Complete versioned project brief with explicit client approval state."""

    brief_id: str = Field(default_factory=lambda: f"brief_{uuid4().hex[:12]}")
    version: int = 1
    status: BriefStatus = BriefStatus.AWAITING_APPROVAL
    ready_for_matching: bool = False
    approved_at: datetime | None = None


class UnderstandingSession(BaseModel):
    """Complete persisted session state for the Project Understanding Agent."""

    session_id: str = Field(default_factory=lambda: f"sess_{uuid4().hex[:12]}")
    client_id: str | None = None
    project_id: str | None = None
    state: SessionState = SessionState.GATHERING
    clarification_rounds: int = 0
    messages: list[ChatMessage] = Field(default_factory=list)
    collected_context: CollectedContext = Field(default_factory=CollectedContext)
    pending_questions: list[ClarificationQuestion] = Field(default_factory=list)
    brief: ProjectBrief | None = None
    created_at: datetime = Field(default_factory=utc_now)
    updated_at: datetime = Field(default_factory=utc_now)


# --- API Request / Response Models ---


class StartSessionRequest(BaseModel):
    """Payload to start a new Project Understanding session."""

    project_idea: str = Field(..., min_length=5, max_length=5000)
    session_id: str | None = None
    client_id: str | None = None
    project_id: str | None = None
    category: str | None = None
    budget_hint: str | None = None
    timeline_hint: str | None = None


class SendMessageRequest(BaseModel):
    """Payload to send a client reply or brief revision request."""

    message: str = Field(..., min_length=1, max_length=5000)


class GenerateBriefRequest(BaseModel):
    """Optional instructions when manually triggering brief generation."""

    additional_notes: str | None = Field(default=None, max_length=2000)


class ApproveBriefRequest(BaseModel):
    """Payload for explicit client approval of the generated brief."""

    approved: bool = True
    approval_notes: str | None = Field(default=None, max_length=1000)


class AgentTurnResponse(BaseModel):
    """Standard JSON response returned to the Node.js backend after each interaction."""

    session_id: str
    state: SessionState
    assistant_message: str
    clarification_questions: list[ClarificationQuestion] = Field(default_factory=list)
    missing_dimensions: list[DimensionName] = Field(default_factory=list)
    collected_context: CollectedContext
    brief: ProjectBrief | None = None
    ready_for_matching: bool = False


class ApprovedBriefResponse(BaseModel):
    """Payload returned only when a brief has been explicitly approved for matching."""

    session_id: str
    client_id: str | None = None
    project_id: str | None = None
    ready_for_matching: Literal[True] = True
    brief: ProjectBrief
