"""End-to-end FastAPI endpoint tests for the Project Understanding Agent."""

from collections.abc import Callable

from fastapi.testclient import TestClient

from app.agents.project_understanding.schemas import ContextAnalysisResult
from app.core.config import Settings, get_settings
from app.main import create_app
from tests.conftest import FakeLLMClient, make_full_context


def test_health_endpoint(make_test_client: Callable[[FakeLLMClient], object]) -> None:
    client = make_test_client(FakeLLMClient())
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "llm_provider" in body


def test_full_api_workflow_and_approval_gate(make_test_client) -> None:
    turn = {"step": 0}

    def analysis_handler(user_prompt: str) -> ContextAnalysisResult:
        turn["step"] += 1
        if turn["step"] == 1:
            return FakeLLMClient._default_analysis(user_prompt)
        return ContextAnalysisResult(
            updated_context=make_full_context(budget_provided=True, timeline_provided=True),
            ready_to_generate_brief=True,
            assistant_reply="Got everything needed.",
            clarification_questions=[],
        )

    client = make_test_client(FakeLLMClient(analysis_handler=analysis_handler))

    # 1. Start session
    start_res = client.post(
        "/api/v1/understanding/sessions",
        json={"project_idea": "Build a verified local tutor booking platform."},
    )
    assert start_res.status_code == 201
    session_id = start_res.json()["session_id"]
    assert start_res.json()["state"] == "gathering"
    assert start_res.json()["ready_for_matching"] is False

    # 2. Approving before a brief exists returns 409 Conflict
    premature_approve = client.post(
        f"/api/v1/understanding/sessions/{session_id}/approve",
        json={"approved": True},
    )
    assert premature_approve.status_code == 409

    # 3. Client replies -> brief generated, awaiting approval
    msg_res = client.post(
        f"/api/v1/understanding/sessions/{session_id}/message",
        json={"message": "Parents and tutors. Budget is $3000-$5000 USD, timeline 8 weeks."},
    )
    assert msg_res.status_code == 200
    msg_body = msg_res.json()
    assert msg_body["state"] == "awaiting_approval"
    assert msg_body["brief"]["version"] == 1
    assert msg_body["brief"]["estimated_budget"]["min_amount"] == 3000
    assert msg_body["brief"]["timeline"]["duration_weeks"] == 8
    assert msg_body["ready_for_matching"] is False

    # 4. Fetching approved brief before approval returns 409 Conflict
    blocked_res = client.get(f"/api/v1/understanding/sessions/{session_id}/approved-brief")
    assert blocked_res.status_code == 409

    # 5. Client explicitly approves brief
    approve_res = client.post(
        f"/api/v1/understanding/sessions/{session_id}/approve",
        json={"approved": True},
    )
    assert approve_res.status_code == 200
    assert approve_res.json()["state"] == "approved"
    assert approve_res.json()["ready_for_matching"] is True

    # 6. Approved brief endpoint now returns 200 OK
    ready_res = client.get(f"/api/v1/understanding/sessions/{session_id}/approved-brief")
    assert ready_res.status_code == 200
    assert ready_res.json()["ready_for_matching"] is True
    assert ready_res.json()["brief"]["status"] == "approved"


def test_unknown_session_returns_404(make_test_client) -> None:
    client = make_test_client(FakeLLMClient())
    res = client.get("/api/v1/understanding/sessions/sess_does_not_exist")
    assert res.status_code == 404


def test_manual_generate_brief_endpoint(make_test_client) -> None:
    client = make_test_client(FakeLLMClient())

    start_res = client.post(
        "/api/v1/understanding/sessions",
        json={"project_idea": "An AI-assisted project collaboration workspace."},
    )
    session_id = start_res.json()["session_id"]

    gen_res = client.post(
        f"/api/v1/understanding/sessions/{session_id}/generate-brief",
        json={},
    )
    assert gen_res.status_code == 200
    body = gen_res.json()
    assert body["state"] == "awaiting_approval"
    assert body["brief"] is not None
    assert body["ready_for_matching"] is False


def test_rejecting_approval_keeps_ready_for_matching_false(make_test_client) -> None:
    client = make_test_client(FakeLLMClient())
    start_res = client.post(
        "/api/v1/understanding/sessions",
        json={"project_idea": "Freelancer collaboration app."},
    )
    session_id = start_res.json()["session_id"]

    client.post(f"/api/v1/understanding/sessions/{session_id}/generate-brief", json={})

    reject_res = client.post(
        f"/api/v1/understanding/sessions/{session_id}/approve",
        json={"approved": False, "approval_notes": "Please refine the deliverables."},
    )
    assert reject_res.status_code == 200
    assert reject_res.json()["state"] == "awaiting_approval"
    assert reject_res.json()["ready_for_matching"] is False


def test_missing_api_key_returns_503_instead_of_crashing() -> None:
    app = create_app()
    app.dependency_overrides[get_settings] = lambda: Settings(
        llm_provider="gemini",
        gemini_api_key="",
        storage_backend="memory",
    )
    client = TestClient(app)

    res = client.post(
        "/api/v1/understanding/sessions",
        json={"project_idea": "Build a freelance milestone tracker."},
    )
    assert res.status_code == 503
    assert "GEMINI_API_KEY" in res.json()["detail"]
