# VerifyLog

Full-stack AI-powered freelancing, milestone execution, deliverable verification, and escrow collaboration platform built with **React + TypeScript + Tailwind CSS**, **Node.js + Express**, **PostgreSQL + Prisma**, **WebSockets**, and **Google Gemini / OpenAI** AI agents (with deterministic local fallbacks).

---

## Platform Capabilities

1. **Authentication, Profiles & Live Dashboards** (`/api/auth`, `/api/profiles`, `/api/dashboard`)
   - JWT authentication with `CLIENT` and `FREELANCER` onboarding, editable company/freelancer profiles, custom avatar and cover media, and real-time WebSocket-backed metric dashboards.

2. **AI Idea Explainer & Project Scoper** (`/api/ideas`)
   - Multi-turn discovery agent that extracts structured project context, scopes features, platforms, and milestones without fabricating missing budgets or timelines, and locks a client-approved Project Brief for matching.

3. **AI Freelancer Matching, Talent Directory & Real-Time Chat** (`/api/matching`, `/api/chat`, `ws /api/chat/ws`)
   - Ranks eligible freelancers by skill match, rate alignment, and availability alongside a searchable directory of 30 auto-seeded sample freelancer profiles, shortlist/invitation management, and persistent real-time project messaging.

4. **AI Contracts Studio & Dual E-Signatures** (`/api/contracts`)
   - Drafts milestone-backed contracts grounded in the approved brief, profiles, and chat history; supports interactive AI contract Q&A and refinement, freelancer change requests, and transaction-safe dual e-signatures (`SIGNED_ACTIVE`).

5. **Milestone Execution, Proof-of-Work Logs & AI Verification Agent** (`/api/milestones`)
   - Freelancers start milestones, post timestamped progress logs with deliverable URLs and evidence notes, run live AI Pre-Checks against acceptance criteria, and submit proof for verification.
   - VerifyLog's Verification Agent (`backend/src/services/ai/verificationAgent.js`) evaluates submitted work against every milestone deliverable and acceptance criterion (`PASS`, `NEEDS_REVISION`, or `INCOMPLETE`). Clients approve deliverables or request revisions, automatically completing the contract once all milestones are approved.

6. **Escrow Payout Ledger & Verified Completion Reviews** (`/api/financials`, `/api/reviews`)
   - Clients fund contract escrow (`CONTRACT_FUNDED`), milestone approvals automatically release payouts (`MILESTONE_RELEASED`), and both parties can export transaction statements to CSV and publish verified post-completion star ratings (`rating`, communication, quality, timeliness) reflected on freelancer profiles.

7. **Disputes, Contract Cancellations & Escrow Refunds** (`/api/disputes`, `/api/contracts/:contractId/cancel`)
   - Both parties can cancel contracts pre-payout with automatic full escrow refund (`REFUND` / `REFUNDED`), or open disputes on active contracts that pause milestone payouts, run AI mediation recommendations (`backend/src/services/ai/disputeAgent.js`), and execute peer-approved settlements (`FULL_REFUND`, `PARTIAL_SPLIT`, `MUTUAL_CANCEL`, or `RESUME_WORK`).

---

## Project Structure

```text
VerifyLog/
├── backend/
│   ├── prisma/
│   │   ├── migrations/              # PostgreSQL schema migrations
│   │   └── schema.prisma            # Users, briefs, matches, chat, contracts, milestones, escrow, reviews, disputes
│   └── src/
│       ├── config/env.js            # Environment config (.env)
│       ├── lib/                     # Prisma client, JWT/audit helpers, WebSocket pub/sub
│       ├── middleware/auth.js       # JWT & role guards
│       ├── routes/                  # auth, profiles, dashboard, ideas, matching, chat, contracts, milestones, financials, reviews, disputes
│       ├── services/ai/             # Scoper, Matcher, Contract Agent, Verification Agent, Dispute Mediator
│       ├── scripts/                 # Seeder and automated end-to-end verification suites
│       ├── app.js                   # Express app wiring
│       └── server.js                # HTTP + WebSocket server entrypoint (port 5000)
├── frontend/
│   └── src/
│       ├── components/              # Dashboards, Workspaces (Idea, Matching, Chat, Contracts, Milestones, Financials, Disputes)
│       ├── context/AuthContext.tsx  # Session & auth state
│       ├── lib/                     # API client & chatSocket WebSocket wrapper
│       ├── pages/                   # Home, Auth, Role Selection, Profile Setup, Client & Freelancer Dashboards
│       └── types/                   # Shared TypeScript interfaces
├── SETUP.md                         # Team database & environment setup notes
└── README.md
```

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
```

Run frontend typecheck and production build (`frontend/`):

```powershell
npm run build
```
