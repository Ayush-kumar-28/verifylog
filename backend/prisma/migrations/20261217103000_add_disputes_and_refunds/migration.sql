-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'PROPOSAL_PENDING', 'RESOLVED_REFUND', 'RESOLVED_SPLIT', 'RESOLVED_RESUME', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "DisputeReason" AS ENUM ('SCOPE_MISMATCH', 'MISSED_DEADLINE', 'QUALITY_ISSUE', 'UNRESPONSIVE', 'MUTUAL_CANCELLATION', 'OTHER');

-- CreateEnum
CREATE TYPE "DisputeProposalAction" AS ENUM ('FULL_REFUND', 'PARTIAL_SPLIT', 'RESUME_WORK', 'MUTUAL_CANCEL');

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "cancellationReason" TEXT,
ADD COLUMN     "cancelledAt" TIMESTAMP(3),
ADD COLUMN     "escrowRefundedAmount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ContractDispute" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "openedByUserId" TEXT NOT NULL,
    "openedByRole" "RoleType" NOT NULL,
    "reason" "DisputeReason" NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "evidenceNotes" TEXT,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "proposedOutcome" "DisputeProposalAction",
    "proposedRefundAmount" INTEGER,
    "proposedReleaseAmount" INTEGER,
    "proposedByUserId" TEXT,
    "proposalNote" TEXT,
    "aiMediationSummary" TEXT,
    "aiRecommendedOutcome" "DisputeProposalAction",
    "aiSuggestedRefundAmount" INTEGER,
    "aiProvider" TEXT,
    "resolutionNote" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractDispute_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContractDispute_contractId_createdAt_idx" ON "ContractDispute"("contractId", "createdAt");

-- CreateIndex
CREATE INDEX "ContractDispute_status_updatedAt_idx" ON "ContractDispute"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "ContractDispute_openedByUserId_idx" ON "ContractDispute"("openedByUserId");

-- AddForeignKey
ALTER TABLE "ContractDispute" ADD CONSTRAINT "ContractDispute_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractDispute" ADD CONSTRAINT "ContractDispute_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "ContractMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractDispute" ADD CONSTRAINT "ContractDispute_openedByUserId_fkey" FOREIGN KEY ("openedByUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractDispute" ADD CONSTRAINT "ContractDispute_proposedByUserId_fkey" FOREIGN KEY ("proposedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
