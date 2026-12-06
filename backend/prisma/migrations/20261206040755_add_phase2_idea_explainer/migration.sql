-- CreateEnum
CREATE TYPE "IdeaStatus" AS ENUM ('DRAFT', 'IN_DISCOVERY', 'READY_FOR_MATCHING', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "IdeaMessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateTable
CREATE TABLE "IdeaSession" (
    "id" TEXT NOT NULL,
    "clientUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "rawIdea" TEXT NOT NULL,
    "category" TEXT,
    "budgetHint" TEXT,
    "timelineHint" TEXT,
    "status" "IdeaStatus" NOT NULL DEFAULT 'IN_DISCOVERY',
    "structuredBrief" JSONB,
    "aiProvider" TEXT NOT NULL DEFAULT 'verifylog-scoper',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IdeaSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdeaMessage" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" "IdeaMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "suggestedQuestions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "briefSnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdeaMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "IdeaSession_clientUserId_updatedAt_idx" ON "IdeaSession"("clientUserId", "updatedAt");

-- CreateIndex
CREATE INDEX "IdeaSession_status_idx" ON "IdeaSession"("status");

-- CreateIndex
CREATE INDEX "IdeaMessage_sessionId_createdAt_idx" ON "IdeaMessage"("sessionId", "createdAt");

-- AddForeignKey
ALTER TABLE "IdeaSession" ADD CONSTRAINT "IdeaSession_clientUserId_fkey" FOREIGN KEY ("clientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IdeaMessage" ADD CONSTRAINT "IdeaMessage_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "IdeaSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
