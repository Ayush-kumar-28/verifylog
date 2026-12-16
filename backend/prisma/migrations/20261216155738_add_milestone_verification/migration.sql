-- CreateEnum
CREATE TYPE "VerificationVerdict" AS ENUM ('PASS', 'NEEDS_REVISION', 'INCOMPLETE');

-- CreateEnum
CREATE TYPE "SubmissionAction" AS ENUM ('WORK_LOG', 'SUBMISSION', 'CLIENT_APPROVED', 'CLIENT_REVISION_REQUESTED');

-- AlterTable
ALTER TABLE "ContractMilestone" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "latestAiScore" INTEGER,
ADD COLUMN     "latestAiVerdict" "VerificationVerdict",
ADD COLUMN     "revisionNote" TEXT,
ADD COLUMN     "startedAt" TIMESTAMP(3),
ADD COLUMN     "submittedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MilestoneSubmission" (
    "id" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "action" "SubmissionAction" NOT NULL DEFAULT 'WORK_LOG',
    "summary" TEXT NOT NULL,
    "deliverableLinks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "evidenceNotes" TEXT,
    "checklistMatched" JSONB,
    "aiVerificationScore" INTEGER,
    "aiVerdict" "VerificationVerdict",
    "aiSummary" TEXT,
    "aiStrengths" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aiGaps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "aiProvider" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MilestoneSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MilestoneSubmission_milestoneId_createdAt_idx" ON "MilestoneSubmission"("milestoneId", "createdAt");

-- CreateIndex
CREATE INDEX "MilestoneSubmission_authorUserId_idx" ON "MilestoneSubmission"("authorUserId");

-- AddForeignKey
ALTER TABLE "MilestoneSubmission" ADD CONSTRAINT "MilestoneSubmission_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "ContractMilestone"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MilestoneSubmission" ADD CONSTRAINT "MilestoneSubmission_authorUserId_fkey" FOREIGN KEY ("authorUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
