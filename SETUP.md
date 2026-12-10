# VerifyLog Full-Stack Team Setup Guide

Follow these steps after cloning or pulling from GitHub so your local PostgreSQL database has all Phase 1, Phase 2, and Phase 3 tables plus the 30 sample freelancer profiles.

## 1. Backend Setup (`backend/`)

1. Copy the environment template and configure your PostgreSQL URL and optional AI keys:
   ```powershell
   cd backend
   Copy-Item .env.example .env
   ```
   Update `DATABASE_URL` in `backend/.env` to match your local PostgreSQL credentials.

2. Install dependencies, apply Prisma migrations, generate the client, and seed the 30 freelancer profiles:
   ```powershell
   npm install
   npx prisma migrate deploy
   npx prisma generate
   npm run seed:freelancers
   ```
   > `npx prisma db seed` also runs `src/scripts/seed-freelancers.js`. In addition, when the backend starts up, it automatically checks for any missing sample profiles and seeds all 30 fake freelancer profiles without overwriting your own test accounts.

3. Start the backend API:
   ```powershell
   npm run dev
   ```

## 2. Frontend Setup (`frontend/`)

1. Install dependencies and start the Vite dev server:
   ```powershell
   cd ..\frontend
   npm install
   npm run dev
   ```

2. Open `http://localhost:5173/`.

## 3. Verifying Phase 3 (Find Freelancers)

- **All Freelancers Directory:** Sign in as a **Client** and click **Find Freelancers** in the left sidebar (`Tools` section) to view and filter all 30 seeded freelancer profiles.
- **AI Freelancer Matching:** Scope and approve a brief in **Idea Explain**, then click **Find Freelancers** next to **Brief Approved** (or pick the approved brief from the dropdown in **Find Freelancers**) to switch between **Find Freelancers (AI Match)** and **All Freelancer Profiles**.
