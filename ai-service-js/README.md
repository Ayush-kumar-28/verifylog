# VerifiedLog AI Service (Node.js / Express)

JavaScript port of the VerifiedLog AI microservice containing both:
1. **Project Understanding Agent** (`/api/v1/understanding/*`)
2. **GitHub & Milestone Verification Agent** (`/api/v1/verification/*`)

Uses Node.js built-in `fetch`, `node:sqlite`, `node:test`, Express 5, and Zod — with zero Python dependencies.

## Setup & Run

```powershell
cd D:\Verifylog\ai-service-js
Copy-Item .env.example .env
# Add your GEMINI_API_KEY or OPENAI_API_KEY in .env
npm install
npm run dev
```

- Health check: `http://localhost:8001/api/v1/health`
- Run automated tests (offline, no API key required):
  ```powershell
  npm test
  ```

## API Endpoints

### Project Understanding Agent
- `POST /api/v1/understanding/sessions`
- `GET /api/v1/understanding/sessions/:sessionId`
- `POST /api/v1/understanding/sessions/:sessionId/message`
- `POST /api/v1/understanding/sessions/:sessionId/generate-brief`
- `POST /api/v1/understanding/sessions/:sessionId/approve`
- `GET /api/v1/understanding/sessions/:sessionId/approved-brief`

### GitHub & Milestone Verification Agent
- `POST /api/v1/verification/milestones`
- `GET /api/v1/verification/reports/:reportId`
