"""Orchestration logic for the VerifiedLog Project Understanding Agent."""

from app.agents.project_understanding.prompts import (
    BRIEF_GENERATION_SYSTEM_PROMPT,
    CONTEXT_ANALYSIS_SYSTEM_PROMPT,
    build_brief_generation_prompt,
    build_context_analysis_prompt,
)
from app.agents.project_understanding.schemas import (
    AgentTurnResponse,
    ApproveBriefRequest,
    ApprovedBriefResponse,
    BriefDraftPayload,
    BriefStatus,
    ChatMessage,
    ContextAnalysisResult,
    GenerateBriefRequest,
    ProjectBrief,
    SendMessageRequest,
    SessionState,
    StartSessionRequest,
    UnderstandingSession,
    utc_now,
)
from app.agents.project_understanding.validators import (
    compute_missing_dimensions,
    enforce_approval_gate,
    enforce_no_invented_budget_or_timeline,
    filter_clarification_questions,
    sanitize_budget_suggestions,
    sanitize_collected_context,
)
from app.llm.base import LLMClient
from app.storage.base import SessionRepository

AGENT_TYPE = "project_understanding"


class SessionNotFoundError(LookupError):
    """Raised when a requested session_id does not exist."""


class InvalidSessionStateError(RuntimeError):
    """Raised when an operation violates the session/approval state machine."""


class ProjectUnderstandingAgent:
    """Conversational intake agent that scopes ideas into approved project briefs."""

    def __init__(
        self,
        llm_client: LLMClient,
        repository: SessionRepository,
        max_clarification_rounds: int = 4,
    ) -> None:
        self._llm = llm_client
        self._repo = repository
        self._max_clarification_rounds = max_clarification_rounds

    async def start_session(self, request: StartSessionRequest) -> AgentTurnResponse:
        """Create a new session from a client's initial project idea."""
        initial_parts = [request.project_idea.strip()]
        if request.category:
            initial_parts.append(f"Category: {request.category.strip()}")
        if request.budget_hint:
            initial_parts.append(f"Client budget hint: {request.budget_hint.strip()}")
        if request.timeline_hint:
            initial_parts.append(f"Client timeline hint: {request.timeline_hint.strip()}")

        session_kwargs: dict = {
            "client_id": request.client_id,
            "project_id": request.project_id,
            "messages": [ChatMessage(role="client", content="\n".join(initial_parts))],
        }
        if request.session_id:
            session_kwargs["session_id"] = request.session_id

        session = UnderstandingSession(**session_kwargs)
        return await self._process_gathering_turn(session)

    async def handle_message(
        self,
        session_id: str,
        request: SendMessageRequest,
    ) -> AgentTurnResponse:
        """Process a client reply (clarification answer or brief revision request)."""
        session = self.get_session(session_id)
        session.messages.append(ChatMessage(role="client", content=request.message))

        # If a brief already exists (awaiting approval or previously approved), treat new
        # messages as context updates / revision instructions and reset approval state.
        if session.brief is not None:
            analysis = await self._analyze_context(session)
            session.collected_context = sanitize_collected_context(analysis.updated_context)
            return await self._generate_and_save_brief(
                session=session,
                revision_notes=request.message,
                assistant_intro=(
                    "I have updated the project brief based on your feedback. "
                    "Please review the revised brief and approve it when you are ready for freelancer matching."
                ),
            )

        return await self._process_gathering_turn(session)

    async def generate_brief(
        self,
        session_id: str,
        request: GenerateBriefRequest | None = None,
    ) -> AgentTurnResponse:
        """Explicitly generate or regenerate the structured brief from current context."""
        session = self.get_session(session_id)
        revision_notes: str | None = None

        if request and request.additional_notes:
            revision_notes = request.additional_notes
            session.messages.append(ChatMessage(role="client", content=request.additional_notes))
            analysis = await self._analyze_context(session)
            session.collected_context = sanitize_collected_context(analysis.updated_context)

        return await self._generate_and_save_brief(
            session=session,
            revision_notes=revision_notes,
            assistant_intro=(
                "Here is your structured project brief draft. "
                "Please review all sections and explicitly approve it before freelancer matching."
            ),
        )

    def approve_brief(
        self,
        session_id: str,
        request: ApproveBriefRequest,
    ) -> AgentTurnResponse:
        """Record client approval (or rejection) for the current brief draft."""
        session = self.get_session(session_id)
        if session.brief is None:
            raise InvalidSessionStateError(
                "Cannot approve: no project brief has been generated for this session yet."
            )

        if request.approved:
            session.brief.status = BriefStatus.APPROVED
            session.brief.approved_at = utc_now()
            session.brief = enforce_approval_gate(session.brief)
            session.state = SessionState.APPROVED
            assistant_message = (
                f"Project brief v{session.brief.version} has been approved and is now ready "
                "for freelancer matching."
            )
        else:
            session.brief.status = BriefStatus.AWAITING_APPROVAL
            session.brief.approved_at = None
            session.brief = enforce_approval_gate(session.brief)
            session.state = SessionState.AWAITING_APPROVAL
            note_suffix = f" Notes received: {request.approval_notes}" if request.approval_notes else ""
            assistant_message = (
                "Brief approval was withheld. Please send the changes you would like me to make."
                f"{note_suffix}"
            )

        if request.approval_notes:
            session.messages.append(
                ChatMessage(role="client", content=f"[Approval feedback] {request.approval_notes}")
            )
        session.messages.append(ChatMessage(role="assistant", content=assistant_message))
        session.updated_at = utc_now()
        self._repo.save(session.session_id, AGENT_TYPE, session)

        return self._build_turn_response(session, assistant_message)

    def get_session(self, session_id: str) -> UnderstandingSession:
        """Retrieve an existing session or raise SessionNotFoundError."""
        session = self._repo.get(session_id, UnderstandingSession)
        if session is None:
            raise SessionNotFoundError(f"Session '{session_id}' was not found.")
        return session

    def get_approved_brief(self, session_id: str) -> ApprovedBriefResponse:
        """Return the brief ONLY if the client has explicitly approved it for matching."""
        session = self.get_session(session_id)
        if (
            session.brief is None
            or session.state != SessionState.APPROVED
            or not session.brief.ready_for_matching
        ):
            raise InvalidSessionStateError(
                "Project brief has not been approved by the client yet and cannot be used for freelancer matching."
            )
        return ApprovedBriefResponse(
            session_id=session.session_id,
            client_id=session.client_id,
            project_id=session.project_id,
            brief=session.brief,
        )

    async def _process_gathering_turn(self, session: UnderstandingSession) -> AgentTurnResponse:
        """Analyze client input and decide whether to ask questions or draft the brief."""
        analysis = await self._analyze_context(session)
        clean_context = sanitize_collected_context(analysis.updated_context)
        session.collected_context = clean_context

        questions = filter_clarification_questions(
            questions=analysis.clarification_questions,
            context=clean_context,
            max_questions=4,
        )

        reached_round_limit = session.clarification_rounds >= self._max_clarification_rounds
        should_generate_brief = (
            analysis.client_requested_brief_now
            or analysis.ready_to_generate_brief
            or reached_round_limit
            or len(questions) == 0
        )

        if should_generate_brief:
            return await self._generate_and_save_brief(
                session=session,
                assistant_intro=(
                    "Thanks for sharing those details. I have generated a structured project brief "
                    "for your review. Please approve it before it can be used for freelancer matching."
                ),
            )

        session.state = SessionState.GATHERING
        session.clarification_rounds += 1
        session.pending_questions = questions
        session.messages.append(ChatMessage(role="assistant", content=analysis.assistant_reply))
        session.updated_at = utc_now()
        self._repo.save(session.session_id, AGENT_TYPE, session)

        return self._build_turn_response(session, analysis.assistant_reply)

    async def _analyze_context(self, session: UnderstandingSession) -> ContextAnalysisResult:
        """Ask the LLM to extract structured facts and propose clarification questions."""
        user_prompt = build_context_analysis_prompt(
            messages=session.messages,
            collected_context=session.collected_context,
            clarification_rounds=session.clarification_rounds,
            max_clarification_rounds=self._max_clarification_rounds,
        )
        return await self._llm.generate_structured(
            system_prompt=CONTEXT_ANALYSIS_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            response_schema=ContextAnalysisResult,
        )

    async def _generate_and_save_brief(
        self,
        session: UnderstandingSession,
        assistant_intro: str,
        revision_notes: str | None = None,
    ) -> AgentTurnResponse:
        """Generate a validated, unapproved brief draft and persist session state."""
        user_prompt = build_brief_generation_prompt(
            messages=session.messages,
            collected_context=session.collected_context,
            existing_brief=session.brief,
            revision_notes=revision_notes,
        )
        draft_payload = await self._llm.generate_structured(
            system_prompt=BRIEF_GENERATION_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            response_schema=BriefDraftPayload,
        )

        next_version = (session.brief.version + 1) if session.brief is not None else 1
        brief_id = session.brief.brief_id if session.brief is not None else None

        brief_kwargs = draft_payload.model_dump()
        brief_kwargs["version"] = next_version
        brief_kwargs["status"] = BriefStatus.AWAITING_APPROVAL
        brief_kwargs["ready_for_matching"] = False
        brief_kwargs["approved_at"] = None
        if brief_id is not None:
            brief_kwargs["brief_id"] = brief_id

        brief = ProjectBrief.model_validate(brief_kwargs)
        if not brief.title.strip():
            brief.title = (
                session.collected_context.project_summary.strip()[:80]
                or "Project Brief"
            )
        brief = enforce_no_invented_budget_or_timeline(brief, session.collected_context)
        brief = sanitize_budget_suggestions(brief, session.collected_context)
        brief = enforce_approval_gate(brief)

        session.brief = brief
        session.state = SessionState.AWAITING_APPROVAL
        session.pending_questions = []
        session.messages.append(ChatMessage(role="assistant", content=assistant_intro))
        session.updated_at = utc_now()
        self._repo.save(session.session_id, AGENT_TYPE, session)

        return self._build_turn_response(session, assistant_intro)

    def _build_turn_response(
        self,
        session: UnderstandingSession,
        assistant_message: str,
    ) -> AgentTurnResponse:
        """Assemble the consistent JSON response returned by API endpoints."""
        return AgentTurnResponse(
            session_id=session.session_id,
            state=session.state,
            assistant_message=assistant_message,
            clarification_questions=session.pending_questions,
            missing_dimensions=compute_missing_dimensions(session.collected_context),
            collected_context=session.collected_context,
            brief=session.brief,
            ready_for_matching=(
                session.brief.ready_for_matching if session.brief is not None else False
            ),
        )
