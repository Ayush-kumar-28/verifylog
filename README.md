# VerifiedLog

**Ideas to Delivery. Every Step Verified.**

AI-Powered Freelancing & Project Collaboration Platform.

## Phase 1 Foundation (Implemented)

- **Backend (`backend/`)**: Node.js, Express, TypeScript, Prisma ORM, PostgreSQL schema (`User`, `UserRole`, `ClientProfile`, `FreelancerProfile`, `AuditLog`), JWT auth, bcrypt password hashing, RBAC middleware, and role-specific profile/dashboard endpoints.
- **Frontend (`frontend/`)**: React, Vite, Tailwind CSS with signup/login, single-role selection (`CLIENT` or `FREELANCER` in v1), role-specific profile completion, and separate Client & Freelancer dashboard shells.

## Local Setup

1. Configure `backend/.env` from `backend/.env.example` with a PostgreSQL `DATABASE_URL` and `JWT_SECRET`.
2. Run Prisma migrations:
   ```bash
   cd backend
   npm run prisma:generate
   npm run prisma:migrate
   ```
3. Start backend & frontend:
   ```bash
   cd backend && npm run dev
   cd frontend && npm run dev
   ```
