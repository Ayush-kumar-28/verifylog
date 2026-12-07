# VerifiedLog AI Service

Modular Python + FastAPI microservice powering the AI agents for **VerifiedLog**, an AI-powered freelancing and project collaboration platform.

Currently implemented:
- **Project Understanding Agent** (`/api/v1/understanding/*`)

Planned future agents (plug into `app/agents/` and `app/api/v1/`):
- Freelancer Matching Agent
- Milestone & Task Breakdown Agent
- Verification & Log Review Agent

---

## Key Features (Project Understanding Agent)

1. **Natural-language intake:** Extracts structured project context across 6 core dimensions (`users`, `features`, `integrations`, `budget`, `timeline`, `expected_outcomes`).
2. **Targeted clarification questions:** Asks 2–4 focused questions per turn only for missing or partial dimensions.
3. **Persistent conversation context:** Stores conversation turns, extracted facts, brief drafts, and approval state in SQLite (`session_id` based).
4. **Structured 10-section Project Brief:** Generates `overview`, `problem_statement`, `target_users`, `scope`, `features`, `functional_requirements`, `deliverables`, `estimated_budget`, `timeline`, and `acceptance_criteria`.
5. **Anti-hallucination guardrails:** Deterministic Python validators guarantee missing budget or timeline info stays `null` (`"not_provided"` / `"flexible"`) and is **never invented**.
6. **Client approval gate:** Briefs remain `ready_for_matching: false` until explicitly approved via `/approve`. Any revision increments `version` and resets approval.

---

## Project Structure

```text
├── .env.example
├── pyproject.toml
├── app/
│   ├── main.py                              # FastAPI app, CORS, error handlers
│   ├── core/
│   │   ├── config.py                        # Environment settings (.env)
│   │   └── logging.py
│   ├── llm/
│   │   ├── base.py                          # Vendor-agnostic LLMClient interface
│   │   ├── gemini_client.py                 # Google Gemini (google-genai)
│   │   ├── openai_client.py                 # OpenAI / Groq / OpenRouter
│   │   └── factory.py
│   ├── storage/
│   │   ├── base.py                          # SessionRepository interface
│   │   ├── memory_store.py
│   │   ├── sqlite_store.py                  # Default persistent SQLite store
│   │   └── factory.py
│   ├── agents/
│   │   └── project_understanding/
│   │       ├── schemas.py                   # Pydantic v2 models & API contracts
│   │       ├── prompts.py                   # Modular prompt templates
│   │       ├── validators.py                # Budget/timeline & approval guardrails
│   │       └── agent.py                     # Conversation & brief orchestration
│   └── api/
│       └── v1/
│           ├── health.py
│           └── understanding.py
└── tests/
```

---

## Setup & Running Locally

### 1. Create virtual environment & install dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e ".[dev]"
```

### 2. Configure `.env`

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set either:
- **Gemini:** `LLM_PROVIDER=gemini` and `GEMINI_API_KEY=...`
- **OpenAI / OpenAI-compatible (Groq, OpenRouter):** `LLM_PROVIDER=openai`, `OPENAI_API_KEY=...`, and optionally `OPENAI_BASE_URL=...`

### 3. Start the FastAPI server

```powershell
uvicorn app.main:app --reload --port 8001
```

Open interactive API documentation at: `http://localhost:8001/docs`

### 4. Run automated tests (no API key required)

```powershell
pytest -v
```

---

## Node.js Backend Integration Example

Your Node.js backend talks to this service over HTTP using `session_id`:

```javascript
const AI_BASE_URL = "http://localhost:8001/api/v1";

// 1. Start a project understanding session
const startRes = await fetch(`${AI_BASE_URL}/understanding/sessions`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    client_id: "user_123",
    project_id: "proj_456",
    project_idea: "I want to build a web platform for booking verified local tutors."
  })
});
const turn1 = await startRes.json();

// 2. Send client's answers to clarification questions
const msgRes = await fetch(`${AI_BASE_URL}/understanding/sessions/${turn1.session_id}/message`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    message: "Target users are parents and tutors. Needs Stripe payments and Google Calendar sync. Budget not decided yet."
  })
});
const turn2 = await msgRes.json();

// 3. Once brief is generated (state === "awaiting_approval"), approve it explicitly
if (turn2.brief) {
  const approveRes = await fetch(`${AI_BASE_URL}/understanding/sessions/${turn1.session_id}/approve`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ approved: true })
  });
  const approved = await approveRes.json();
  // approved.ready_for_matching === true
}
```
