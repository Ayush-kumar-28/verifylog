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
- **AI-Drafted Contracts with Dual E-Signatures:** Accepted engagements generate milestone-backed legal drafts grounded in the brief, role budget, and chat history. Both parties can inspect clauses with the AI Contract Agent, request revisions, and sign digitally (`SIGNED_ACTIVE`), including one-click batch drafting for full teams.
- **Proof-of-Work Logs & AI Deliverable Verification:** Freelancers log timestamped progress, attach deliverable links and evidence, run live AI Pre-Checks against milestone acceptance criteria, and submit proof for verification. VerifyLog's Verification Agent scores submissions (`PASS`, `NEEDS_REVISION`, `INCOMPLETE`) before client approval.
- **Escrow Ledger, Verified Reviews & AI Dispute Mediation:** Clients fund contract escrow upfront (`CONTRACT_FUNDED`), milestone approvals automatically release payouts (`MILESTONE_RELEASED`), completed contracts unlock verified multi-criteria reviews, and active-contract disputes pause payouts while an AI Mediator recommends fair settlements (`FULL_REFUND`, `PARTIAL_SPLIT`, `MUTUAL_CANCEL`, or `RESUME_WORK`).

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

1. **Authentication, Onboarding & Live Role Dashboards** (`/api/auth`, `/api/profiles`, `/api/dashboard`)
   - JWT-authenticated registration and login with `CLIENT` and `FREELANCER` role selection.
   - Dedicated Client and Freelancer profile setup and editing (company/industry/budget preferences for clients; skills, hourly rate range, availability, weekly hours, GitHub/portfolio links, and custom avatar/cover media for freelancers).
   - Live WebSocket-backed dashboards with earnings analytics, verified rating breakdowns, contract pipelines, readiness meters, notifications, and an immutable security/activity `AuditLog`.

2. **AI Idea Explainer & Project Scoper** (`/api/ideas`)
   - Multi-turn discovery chat powered by `orchestrator.js`, `intentClassifier.js`, `questionEngine.js`, `contextBuilder.js`, `learningEngine.js`, and `outputValidator.js`.
   - Extracts and persists `projectMemory` (platforms, confirmed facts, added/excluded features, learning state) and produces a live `structuredBrief` with clarity score, core features, recommended skills, suggested milestones, and separate **Market Estimate** vs. **Client Target Budget**.
   - Client approval (`POST /api/ideas/:id/approve`) locks the brief for matching and team planning.

3. **Project Team Builder & Squad Management** (`/api/matching/sessions/:sessionId/team*`)
   - Clients can decide per project whether to hire **1 Full-Stack Freelancer** (`SINGLE`) or **Make a Team** (`TEAM`).
   - `teamPlanner.js` recommends hiring mode and role structure based on platforms, scope breadth, and budget, or clients can customize roles manually with custom titles, required skills, responsibilities, **seat headcount (1–5)**, and **budget share %** (auto-normalized to `100%` with integer dollar allocations).
   - Clients can manage the squad directly inside **Projects** or **Find Freelancers**, run one-click matching across all team roles (`POST /api/matching/sessions/:sessionId/run-all`), assign/reassign candidates to role seats (`PATCH /api/matching/matches/:matchId/role`), and track filled vs. open seats.
   - Invited and accepted freelancers see the **Project Team Squad** roster (roles, seat availability, and accepted teammates) on their job cards.

4. **AI Freelancer Matching & Talent Directory** (`/api/matching`)
   - `freelancerMatcher.js` scores active, completed freelancer profiles across skill alignment, rate fit, and availability, producing transparent match scores, matched/missing skill chips, and grounded explanations.
   - Includes an unfiltered searchable directory of 30 auto-seeded sample freelancer profiles (`seed-freelancers.js`) alongside AI-matched rankings, shortlist/invite workflows, and temporary hide/dismiss controls.

5. **Real-Time 1-on-1 & Project Team Communication** (`/api/chat`, `ws /api/chat/ws`)
   - Accepting an invitation automatically unlocks a persistent 1-on-1 `Conversation` between client and freelancer with real-time WebSocket messaging, typing indicators, and read receipts (`✓` / `✓✓`).
   - Projects in `TEAM` mode also unlock a shared **Project Team Room** (`TeamMessage` + `TeamChatReadState`), allowing the client and all accepted team members to collaborate in one channel with role badges (`Project Client`, `Frontend Developer`, `Backend Developer`, etc.), live typing indicators, and per-user unread counts.

6. **AI Contracts Studio & Dual E-Signatures** (`/api/contracts`)
   - `contractAgent.js` drafts complete milestone-backed contracts grounded in the approved brief, team role allocation, user profiles, and chat history, ensuring milestone amounts sum exactly to `totalAmount`.
   - Clients can refine drafts conversationally with the AI Contract Agent or edit clauses manually; freelancers can review terms, ask the AI agent for clause analysis, or submit structured change requests (`CHANGES_REQUESTED`).
   - Supports **Draft All Team Contracts** (`POST /api/contracts/generate-team`) for multi-member teams and transaction-safe dual e-signatures (`SIGNED_ACTIVE`).

7. **Milestone Execution, Proof-of-Work Logs & AI Verification Agent** (`/api/milestones`)
   - Freelancers start milestones (`IN_PROGRESS`), post timestamped work logs (`WORK_LOG`) with deliverable URLs and evidence notes, and run non-destructive AI Pre-Checks before submitting proof (`SUBMITTED`).
   - `verificationAgent.js` evaluates submitted evidence against every milestone deliverable and acceptance criterion, generating a verification score, checklist match matrix, strengths, gaps, and verdict (`PASS`, `NEEDS_REVISION`, or `INCOMPLETE`).
   - Clients approve deliverables (`APPROVED`) or request revisions (`IN_PROGRESS` with revision note); approving all milestones automatically marks the contract `COMPLETED`.

8. **Escrow Payout Ledger, Verified Reviews & Dispute Mediation** (`/api/financials`, `/api/reviews`, `/api/disputes`)
   - Clients fund contract escrow (`CONTRACT_FUNDED` / `HELD`), and milestone approvals automatically release milestone payouts (`MILESTONE_RELEASED` / `RELEASED`) with CSV ledger export.
   - Completed contracts unlock verified peer reviews (`rating`, `communicationRating`, `qualityRating`, `timelinessRating`) that aggregate onto freelancer profiles.
   - Pre-payout cancellations (`POST /api/contracts/:contractId/cancel`) trigger automatic full escrow refunds (`REFUND` / `REFUNDED`). Active-contract disputes pause milestone execution/payouts, run `disputeAgent.js` for AI mediation analysis, and support peer-accepted settlements (`FULL_REFUND`, `PARTIAL_SPLIT`, `MUTUAL_CANCEL`, or `RESUME_WORK`).

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router v7, Lucide Icons |
| **Backend** | Node.js (ESM), Express 5, `ws` WebSocket Server, Zod, JWT, `bcryptjs`, Helmet, CORS |
| **Database & ORM** | PostgreSQL, Prisma 6 (`schema.prisma` + versioned SQL migrations) |
| **AI & Fallbacks** | Google Gemini API, OpenAI API (optional), deterministic local engines across all 5 AI domains |

---

## Project Structure

```text
VerifyLog/
├── backend/
│   ├── prisma/
│   │   ├── migrations/              # Versioned PostgreSQL migrations
│   │   └── schema.prisma            # Users, briefs, team roles, matches, chat, team chat, contracts, milestones, escrow, reviews, disputes
│   └── src/
│       ├── config/env.js            # Environment config (.env)
│       ├── lib/                     # Prisma client, JWT/audit helpers, WebSocket pub/sub & chatService
│       ├── middleware/auth.js       # JWT & role guards
│       ├── routes/                  # auth, profiles, dashboard, ideas, matching, chat, contracts, milestones, financials, reviews, disputes
│       ├── services/ai/             # Scoper orchestrator, teamPlanner, freelancerMatcher, contractAgent, verificationAgent, disputeAgent
│       ├── scripts/                 # Seeder (30 profiles) and automated end-to-end verification suites (phases 1–8)
│       ├── app.js                   # Express app wiring
│       └── server.js                # HTTP + WebSocket server entrypoint (port 5000)
├── frontend/
│   └── src/
│       ├── components/              # Workspaces (Idea, Client Projects & Team Builder, Matching, Chat, Contracts, Milestones, Financials, Disputes)
│       ├── context/AuthContext.tsx  # Session & auth state
│       ├── lib/                     # API client, avatar helpers & chatSocket WebSocket wrapper
│       ├── pages/                   # Home, Auth, Role Selection, Profile Setup, Client & Freelancer Dashboards
│       └── types/                   # Shared TypeScript interfaces
├── .env.example                     # Root environment template
├── SETUP.md                         # Team database & environment setup notes
└── README.md
```

---

## API & WebSocket Surface

- `GET /api/health` — Backend service health check
- `/api/auth` — Registration, login, role selection, current user session
- `/api/profiles` — Client & freelancer profile setup, updates, and media uploads
- `/api/dashboard` — Client & freelancer metrics, earnings summaries, review aggregates, audit logs
- `/api/ideas` — AI Idea Explainer sessions, multi-turn discovery chat, and brief approval
- `/api/matching` — Freelancer directory, AI matching (`run`, `run-all`), team planning (`team/plan`, `team`, `team` roster), role assignment, invitations
- `/api/chat` & `ws /api/chat/ws` — 1-on-1 conversations, Project Team Rooms (`team-channels`), real-time messages, typing indicators, and read receipts
- `/api/contracts` — AI contract drafting (`generate`, `generate-team`), conversational refinement, change requests, dual e-signing, cancellation
- `/api/milestones` — Milestone start, work logs, AI pre-check, proof submission, AI verification, client approval/revision
- `/api/financials` — Escrow funding, transaction ledger, CSV statement export
- `/api/reviews` — Verified post-completion ratings & profile review summaries
- `/api/disputes` — Dispute opening, AI mediation recommendations, settlement proposals, peer responses

---

## Setup & Running Locally

### Prerequisites
- **Node.js** 20+
- **PostgreSQL** running locally (configured via `backend/.env`)
- Optional AI keys (`GEMINI_API_KEY` and/or `OPENAI_API_KEY`) in `backend/.env` — deterministic local fallbacks run automatically when API keys are omitted or rate-limited.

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

---

## Verification & Build Commands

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
```

Run frontend typecheck and production build (`frontend/`):

```powershell
npm run build
```
