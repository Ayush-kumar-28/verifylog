# VerifyLog

**VerifyLog** is an end-to-end, AI-powered freelancing, team-building, milestone execution, deliverable verification, and escrow collaboration platform built with **React + TypeScript + Tailwind CSS**, **Node.js + Express**, **PostgreSQL + Prisma**, **WebSockets**, and **Google Gemini / OpenAI** AI agents (with deterministic local fallbacks).

---

## The Core Idea Behind VerifyLog

Traditional freelance platforms fail both clients and freelancers at the exact moments that matter most:

1. **Vague ideas become bad scopes.** Non-technical or busy clients often start with a rough concept rather than a technical spec, leading to hidden requirements, budget surprises, and misaligned expectations.
2. **Talent discovery lacks role and budget grounding.** Searching through profiles without structured requirements forces guesswork around skills, hourly rates, availability, and whether a project needs one full-stack builder or a multi-role squad.
3. **Solo vs. Team hiring is fragmented.** When a project grows beyond a single developer, clients lack a unified way to split budgets across specialist roles, coordinate everyone in one shared room, and still keep individual role-scoped contracts and payouts clean.
4. **Contracts and milestones are disconnected from actual delivery.** Static PDFs sit outside the workflow while work happens in external chats—leaving no structured proof-of-work trail when disputes arise.
5. **Deliverable acceptance is subjective.** Clients struggle to verify whether submitted work actually meets acceptance criteria, and freelancers risk delayed or withheld payouts without transparent escrow rules.

### How VerifyLog Solves This

VerifyLog turns the entire freelance lifecycle into a **verified, auditable, AI-assisted pipeline**:

- **Structured AI Idea Discovery → Locked Project Brief:** A multi-turn scoping agent asks targeted clarifying questions, maintains persistent **Project Memory** (confirmed requirements, platforms, added/excluded features, separate market estimate vs. client target budget), and locks a client-approved Project Brief without fabricating missing numbers.
- **Flexible Solo or Team Formation:** For every approved brief, the client chooses **Single Freelancer** or **Make a Team**—using the AI Team Planner or custom role editor to define specialist roles (e.g., Frontend, Backend, Mobile, UI/UX, QA/DevOps), seat headcount, and percentage/dollar budget splits.
- **Explainable Matching & Real-Time Collaboration:** The AI Matcher ranks freelancers by skills, rate fit, and availability; invitations unlock **1-on-1 Direct Messages** and (for team projects) a **Shared Project Team Room** over WebSockets.
- **AI-Drafted Contracts with Dual E-Signatures & PDF Exports:** Accepted engagements—including freelancer rate quotes, proposed timelines, and proposal notes—generate milestone-backed legal drafts grounded in the brief, role budget, and chat history. Both parties can inspect clauses with the AI Contract Agent, request revisions, export PDFs (Project Briefs, Contracts, and Escrow Receipts), and sign digitally (`SIGNED_ACTIVE`), including batch drafting for full teams.
- **Proof-of-Work Logs, File Attachments & AI Deliverable Verification:** Freelancers log timestamped progress, attach deliverable links and protected evidence files (screenshots, PDFs, ZIPs, docs), run live AI Pre-Checks against milestone acceptance criteria, and submit proof for verification. VerifyLog's Verification Agent evaluates links, notes, and uploaded files (`PASS`, `NEEDS_REVISION`, `INCOMPLETE`) before client approval.
- **Escrow Ledger, Verified Reviews & AI Dispute Mediation:** Clients fund contract escrow upfront (`CONTRACT_FUNDED`), milestone approvals automatically release payouts (`MILESTONE_RELEASED`), completed contracts unlock verified multi-criteria reviews on public verified profiles, and active-contract disputes support uploaded evidence while pausing payouts and recommending fair settlements (`FULL_REFUND`, `PARTIAL_SPLIT`, `MUTUAL_CANCEL`, or `RESUME_WORK`).

---

## End-to-End Platform Workflow

```mermaid
flowchart LR
  A["1. Auth & Profiles"] --> B["2. AI Idea Explainer"]
  B --> C["3. Solo or Team Plan"]
  C --> D["4. AI Matching & Directory"]
  D --> E["5. 1-on-1 & Team Chat"]
  E --> F["6. AI Contracts & Dual Sign"]
  F --> G["7. Milestones & AI Verification"]
  G --> H["8. Escrow Release & Reviews"]
  G -.-> I["Disputes, AI Mediation & Refunds"]
```

### Detailed Platform Capabilities

1. **Authentication, Public Verified Profiles & Live Role Dashboards** (`/api/auth`, `/api/profiles`, `/api/dashboard`)
   - Email/password registration and login plus **Google OAuth**, **Forgot / Reset Password**, and **Email Verification** (SMTP via Nodemailer or local DevConsole link previews, with optional `REQUIRE_EMAIL_VERIFICATION` enforcement) and `CLIENT` / `FREELANCER` role selection.
   - Dedicated Client and Freelancer profile setup and editing, plus shareable **Public Verified Freelancer Profiles** (`/freelancers/:idOrSlug` and `GET /api/profiles/public/:idOrSlug` with custom `publicSlug` URLs, verified completion metrics, skills, and client reviews).
   - Live WebSocket-backed dashboards with earnings analytics, verified rating breakdowns, contract pipelines, readiness meters, notifications, and an immutable security/activity `AuditLog`.

2. **AI Idea Explainer & Project Scoper** (`/api/ideas`)
   - Multi-turn discovery chat powered by `orchestrator.js`, `intentClassifier.js`, `questionEngine.js`, `contextBuilder.js`, `learningEngine.js`, and `outputValidator.js`.
   - Extracts and persists `projectMemory` (platforms, confirmed facts, added/excluded features, learning state) and produces a live `structuredBrief` with clarity score, core features, recommended skills, suggested milestones, and separate **Market Estimate** vs. **Client Target Budget**.
   - Client approval (`POST /api/ideas/:id/approve`) locks the brief for matching and team planning, with **Brief PDF Export** (`GET /api/ideas/:id/pdf`).

3. **Project Team Builder & Squad Management** (`/api/matching/sessions/:sessionId/team*`)
   - Clients can decide per project whether to hire **1 Full-Stack Freelancer** (`SINGLE`) or **Make a Team** (`TEAM`).
   - `teamPlanner.js` recommends hiring mode and strictly necessary specialist roles based on project platforms, scope breadth, negated exclusions, and budget—or clients can customize roles manually with custom titles, required skills, responsibilities, **seat headcount (1–5)**, and **budget share %** (auto-normalized to `100%` with integer dollar allocations).
   - Clients can manage the squad directly inside **Projects** or **Find Freelancers**, run one-click matching across all team roles (`POST /api/matching/sessions/:sessionId/run-all`), assign/reassign candidates to role seats (`PATCH /api/matching/matches/:matchId/role`), and track filled vs. open seats.
   - Invited and accepted freelancers see the **Project Team Squad** roster (roles, seat availability, and accepted teammates) on their job cards.

4. **AI Freelancer Matching, Directory & Invite Rate Quotes** (`/api/matching`)
   - `freelancerMatcher.js` scores active, completed freelancer profiles across skill alignment, rate fit, and availability, producing transparent match scores, matched/missing skill chips, and grounded explanations.
   - Includes an unfiltered searchable directory of 30 auto-seeded sample freelancer profiles (`seed-freelancers.js`), shortlist/invite workflows, and **Freelancer Rate Quotes & Proposals** (`FIXED` or `HOURLY` quote, proposed timeline, and cover note) submitted when accepting an invitation.

5. **Real-Time 1-on-1 & Project Team Communication** (`/api/chat`, `ws /api/chat/ws`)
   - Accepting an invitation automatically unlocks a persistent 1-on-1 `Conversation` between client and freelancer with real-time WebSocket messaging, protected file/image attachments (`CHAT_DIRECT`), typing indicators, and read receipts (`✓` / `✓✓`).
   - Projects in `TEAM` mode also unlock a shared **Project Team Room** (`TeamMessage` + `TeamChatReadState`), allowing the client and all accepted team members to collaborate in one channel with role badges (`Project Client`, `Frontend Developer`, `Backend Developer`, etc.), protected attachments (`CHAT_TEAM`), live typing indicators, and per-user unread counts.

6. **AI Contracts Studio, Dual E-Signatures & Contract PDFs** (`/api/contracts`)
   - `contractAgent.js` drafts complete milestone-backed contracts grounded in the approved brief, team role allocation (per-seat budget), freelancer proposal quote/timeline, user profiles, and chat history, ensuring milestone amounts sum exactly to `totalAmount`.
   - Clients can refine drafts conversationally with the AI Contract Agent or edit clauses manually; freelancers can review terms, ask the AI agent for clause analysis, or submit structured change requests (`CHANGES_REQUESTED`).
   - Supports **Draft All Team Contracts** (`POST /api/contracts/generate-team`), transaction-safe dual e-signatures (`SIGNED_ACTIVE`), and **Contract PDF Export** (`GET /api/contracts/:contractId/pdf`).

7. **Milestone Execution, Protected File Evidence & AI Verification** (`/api/milestones`, `/api/uploads`)
   - Freelancers start milestones (`IN_PROGRESS`), post timestamped work logs (`WORK_LOG`) and deliverables (`SUBMITTED`) with URLs, evidence notes, and protected file uploads (`MILESTONE` context via `POST /api/uploads` + `GET /api/uploads/:fileId`, max 5 files / 10 MB each).
   - `verificationAgent.js` evaluates notes, URLs, and uploaded proof files against every milestone deliverable and acceptance criterion, generating a verification score, checklist match matrix, strengths, gaps, and verdict (`PASS`, `NEEDS_REVISION`, or `INCOMPLETE`).
   - Clients review attached deliverables directly in the review card and approve (`APPROVED`) or request revisions (`IN_PROGRESS`); approving all milestones automatically marks the contract `COMPLETED`.

8. **Escrow Ledger, Receipt PDFs, Verified Reviews & Dispute Mediation** (`/api/financials`, `/api/reviews`, `/api/disputes`)
   - Clients fund contract escrow (`CONTRACT_FUNDED` / `HELD`), and milestone approvals automatically release milestone payouts (`MILESTONE_RELEASED` / `RELEASED`) with CSV ledger export and **Escrow Receipt PDF Export** (`GET /api/financials/contracts/:contractId/receipt.pdf`).
   - Completed contracts unlock verified peer reviews (`rating`, `communicationRating`, `qualityRating`, `timelinessRating`) that aggregate onto freelancer private and public verified profiles.
   - Pre-payout cancellations (`POST /api/contracts/:contractId/cancel`) trigger automatic full escrow refunds (`REFUND` / `REFUNDED`). Active-contract disputes pause milestone execution/payouts, support initial and follow-up evidence file uploads (`POST /api/disputes` & `POST /api/disputes/:disputeId/evidence`), run `disputeAgent.js` for AI mediation analysis, and support peer-accepted settlements (`FULL_REFUND`, `PARTIAL_SPLIT`, `MUTUAL_CANCEL`, or `RESUME_WORK`).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router v7, Lucide Icons |
| **Backend** | Node.js (ESM), Express 5, `ws` WebSocket Server, Zod, JWT, `bcryptjs`, `multer`, `pdfkit`, `nodemailer`, Helmet, CORS |
| **Database & ORM** | PostgreSQL, Prisma 6 (`schema.prisma` + versioned SQL migrations) |
| **AI & Hybrid ML** | Google Gemini API, OpenAI API (optional), shared low-latency `llmClient` + `mlClient` bridge, Python FastAPI ML microservice (`scikit-learn`, optional `sentence-transformers` & `lightgbm`), deterministic local engines across all 5 AI domains |

---

## Project Structure

```text
VerifyLog/
├── app/                             # Python FastAPI Hybrid ML microservice (port 8001)
│   ├── config.py                    # ML host, port, embedding backend & confidence threshold
│   ├── main.py                      # /health, /v1/intent/*, /v1/matching/rank, /v1/team/predict, /v1/verification/triage
│   └── models/                      # embeddings, intent_router, semantic_matcher, team_estimator, verification_triage
├── backend/
│   ├── prisma/
│   │   ├── migrations/              # Versioned PostgreSQL migrations
│   │   └── schema.prisma            # Users, briefs, team roles, matches, chat, team chat, contracts, milestones, escrow, reviews, disputes
│   └── src/
│       ├── config/env.js            # Environment config (.env)
│       ├── lib/                     # Prisma, attachments, mailer, pdfGenerator, WebSocket pub/sub & chatService
│       ├── middleware/auth.js       # JWT, verification & role guards
│       ├── routes/                  # auth, profiles, dashboard, ideas, matching, chat, contracts, milestones, financials, reviews, disputes, uploads
│       ├── services/ai/             # orchestrator, llmClient, mlClient, geminiClient, teamPlanner, freelancerMatcher, contractAgent, verificationAgent, disputeAgent
│       ├── scripts/                 # Seeder (30 profiles) and automated end-to-end verification suites (phases 1–9)
│       ├── app.js                   # Express app wiring
│       └── server.js                # HTTP + WebSocket server entrypoint (port 5000)
├── frontend/
│   └── src/
│       ├── components/              # Workspaces, AttachmentList & UI subviews
│       ├── context/AuthContext.tsx  # Session, email & Google OAuth state
│       ├── lib/                     # API/upload/download client, avatar helpers & chatSocket WebSocket wrapper
│       ├── pages/                   # Home, Auth (Login/Signup/Verify/Reset), PublicProfilePage, Role Selection, Profile Setup, Dashboards
│       └── types/                   # Shared TypeScript interfaces
├── tests/                           # Pytest suite for the Python ML microservice
├── pyproject.toml                   # Python ML dependencies & pytest config
├── .env.example                     # Root environment template
├── SETUP.md                         # Team database & environment setup notes
└── README.md
```

---

## API & WebSocket Surface

- `GET /api/health` — Backend service health check
- `/api/auth` — Registration, login, Google OAuth, email verification, forgot/reset password, role selection, session config (`/config`, `/me`)
- `/api/profiles` — Client & freelancer profile setup/updates, custom avatars/covers, and unauthenticated public profiles (`GET /public/:idOrSlug`)
- `/api/dashboard` — Client & freelancer metrics, earnings summaries, review aggregates, audit logs
- `/api/ideas` — AI Idea Explainer sessions, multi-turn discovery chat, brief approval, and Brief PDF export (`GET /:id/pdf`)
- `/api/matching` — Freelancer directory, AI matching (`run`, `run-all`), team planning (`team/plan`, `team`), role assignment, invitations, and rate quotes/proposals
- `/api/chat` & `ws /api/chat/ws` — 1-on-1 conversations, Project Team Rooms (`team-channels`), real-time messages with attachments, typing indicators, and read receipts
- `/api/contracts` — AI contract drafting (`generate`, `generate-team`), conversational refinement, change requests, dual e-signing, cancellation, and Contract PDF export (`GET /:contractId/pdf`)
- `/api/milestones` — Milestone start, work logs, AI pre-check, proof submission, AI verification, client approval/revision
- `/api/financials` — Escrow funding, transaction ledger, CSV statement export, and Escrow Receipt PDF export (`GET /contracts/:contractId/receipt.pdf`)
- `/api/reviews` — Verified post-completion ratings & profile review summaries
- `/api/disputes` — Dispute opening, evidence attachment uploads (`POST /:disputeId/evidence`), AI mediation recommendations, settlement proposals, peer responses
- `/api/uploads` — Context-validated file uploads (`POST /`) and access-controlled streaming/downloads (`GET /:fileId`)

---

## Setup & Running Locally

### Prerequisites
- **Node.js** 20+
- **PostgreSQL** running locally (configured via `backend/.env`)
- **Python 3.11+** (optional, for the local FastAPI ML microservice that accelerates intent routing, semantic candidate ranking, team mode prediction, and milestone triage)
- Optional AI keys (`GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_SEARCH_GROUNDING`, and/or `OPENAI_API_KEY`) and ML bridge settings (`ML_SERVICE_URL=http://127.0.0.1:8001`, `ML_SERVICE_ENABLED=true`) in `backend/.env` — deterministic local fallbacks run automatically when API keys or the ML service are unavailable.
- Optional OAuth & Email settings in `backend/.env` (`GOOGLE_CLIENT_ID`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `REQUIRE_EMAIL_VERIFICATION`). Without `SMTP_HOST` in development, verification and reset links are logged to the backend console and surfaced as `previewUrl`s.

### 1. Backend Setup (`backend/`)

```powershell
cd backend
Copy-Item .env.example .env
# Edit DATABASE_URL (and optional GEMINI_API_KEY / OPENAI_API_KEY) in backend/.env
npm install
npx prisma migrate deploy
npx prisma generate
npm run seed:freelancers
npm run dev
```

Backend API & WebSocket server starts at `http://localhost:5000` (health check: `GET /api/health`).

### 2. Frontend Setup (`frontend/`)

```powershell
cd frontend
npm install
npm run dev
```

Frontend Vite dev server starts at `http://localhost:5173` (proxying `/api` requests and `/api/chat/ws` to port `5000`).

### 3. Hybrid Python ML Microservice (Optional Latency Accelerator)

From the repository root:

```powershell
pip install -e ".[dev]"
# Optional neural embeddings + LightGBM ranker:
# pip install -e ".[ml,dev]"
python -m uvicorn app.main:app --host 127.0.0.1 --port 8001
```

The ML service starts at `http://127.0.0.1:8001` (`GET /health`) and handles routine Idea Explainer intent gating (`POST /v1/intent/classify`), semantic freelancer ranking (`POST /v1/matching/rank`), team staffing mode prediction (`POST /v1/team/predict`), and milestone verification pre-triage (`POST /v1/verification/triage`). If it is offline, the Node.js backend automatically falls back via `mlClient.js`'s circuit breaker.

---

## Verification & Build Commands

Run Python ML microservice tests (repository root):

```powershell
python -m pytest -v tests/test_ml_service.py
```

Run backend verification suites against your configured PostgreSQL database (`backend/`):

```powershell
npm run check          # Node syntax check
npm run verify:phase1  # Auth, roles, profiles, and dashboard stats E2E
npm run verify:phase2  # AI Idea Explainer scoping and approval E2E
npm run verify:phase4  # AI Contracts drafting, revisions, and dual e-sign E2E
npm run verify:phase5  # Milestone execution, AI verification, and approval E2E
npm run verify:phase6  # Escrow ledger, payout release, and verified reviews E2E
npm run verify:phase7  # Disputes, cancellations, AI mediation, and escrow refunds E2E
npm run verify:phase8  # Project team builder, squad roster, team chat, and batch contracts E2E
npm run verify:phase9  # Uploads, auth completeness, PDFs, proposals, and public profiles E2E
```

Run frontend typecheck and production build (`frontend/`):

```powershell
npm run build
```
