"""REST API routes for the Project Understanding Agent."""

from fastapi import APIRouter, Depends, Request, status

from app.agents.project_understanding.agent import ProjectUnderstandingAgent
from app.agents.project_understanding.schemas import (
    AgentTurnResponse,
    ApproveBriefRequest,
    ApprovedBriefResponse,
    GenerateBriefRequest,
    SendMessageRequest,
    StartSessionRequest,
    UnderstandingSession,
)
from app.core.config import Settings, get_settings
from app.llm.factory import create_llm_client
from app.storage.factory import create_session_repository

router = APIRouter(prefix="/understanding", tags=["Project Understanding Agent"])


def get_understanding_agent(
    request: Request,
    settings: Settings = Depends(get_settings),
) -> ProjectUnderstandingAgent:
    """Build or reuse a ProjectUnderstandingAgent instance from app state."""
    if not hasattr(request.app.state, "session_repository"):
        request.app.state.session_repository = create_session_repository(settings)
    if not hasattr(request.app.state, "llm_client"):
        request.app.state.llm_client = create_llm_client(settings)

    return ProjectUnderstandingAgent(
        llm_client=request.app.state.llm_client,
        repository=request.app.state.session_repository,
        max_clarification_rounds=settings.max_clarification_rounds,
    )


@router.post(
    "/sessions",
    response_model=AgentTurnResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Start a new project understanding session",
)
async def start_session(
    payload: StartSessionRequest,
    agent: ProjectUnderstandingAgent = Depends(get_understanding_agent),
) -> AgentTurnResponse:
    """Accept an initial natural-language project idea and begin scoping."""
    return await agent.start_session(payload)


@router.get(
    "/sessions/{session_id}",
    response_model=UnderstandingSession,
    summary="Get full session state and conversation history",
)
def get_session(
    session_id: str,
    agent: ProjectUnderstandingAgent = Depends(get_understanding_agent),
) -> UnderstandingSession:
    """Fetch the complete stored session state for synchronization or recovery."""
    return agent.get_session(session_id)


@router.post(
    "/sessions/{session_id}/message",
    response_model=AgentTurnResponse,
    summary="Send a client reply or brief revision request",
)
async def send_message(
    session_id: str,
    payload: SendMessageRequest,
    agent: ProjectUnderstandingAgent = Depends(get_understanding_agent),
) -> AgentTurnResponse:
    """Process a follow-up answer during intake or a revision request on a brief draft."""
    return await agent.handle_message(session_id, payload)


@router.post(
    "/sessions/{session_id}/generate-brief",
    response_model=AgentTurnResponse,
    summary="Generate the structured project brief from current context",
)
async def generate_brief(
    session_id: str,
    payload: GenerateBriefRequest | None = None,
    agent: ProjectUnderstandingAgent = Depends(get_understanding_agent),
) -> AgentTurnResponse:
    """Manually trigger brief generation using the context gathered so far."""
    return await agent.generate_brief(session_id, payload)


@router.post(
    "/sessions/{session_id}/approve",
    response_model=AgentTurnResponse,
    summary="Approve or reject the generated project brief",
)
def approve_brief(
    session_id: str,
    payload: ApproveBriefRequest,
    agent: ProjectUnderstandingAgent = Depends(get_understanding_agent),
) -> AgentTurnResponse:
    """Explicitly approve the brief so downstream freelancer matching can proceed."""
    return agent.approve_brief(session_id, payload)


@router.get(
    "/sessions/{session_id}/approved-brief",
    response_model=ApprovedBriefResponse,
    summary="Fetch the approved brief for freelancer matching",
)
def get_approved_brief(
    session_id: str,
    agent: ProjectUnderstandingAgent = Depends(get_understanding_agent),
) -> ApprovedBriefResponse:
    """Return the brief ONLY if client approval has been granted (409 otherwise)."""
    return agent.get_approved_brief(session_id)
