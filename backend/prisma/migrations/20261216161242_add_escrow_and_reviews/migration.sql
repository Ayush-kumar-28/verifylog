-- CreateEnum
CREATE TYPE "EscrowTransactionType" AS ENUM ('CONTRACT_FUNDED', 'MILESTONE_RELEASED', 'REFUND');

-- CreateEnum
CREATE TYPE "EscrowTransactionStatus" AS ENUM ('HELD', 'RELEASED', 'REFUNDED');

-- AlterTable
ALTER TABLE "Contract" ADD COLUMN     "escrowFundedAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "escrowFundedAt" TIMESTAMP(3),
ADD COLUMN     "escrowReleasedAmount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "FreelancerProfile" ADD COLUMN     "completedProjectsCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "ratingAvg" DOUBLE PRECISION,
ADD COLUMN     "reviewCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "EscrowTransaction" (
    "id" TEXT NOT NULL,
    "referenceCode" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "clientUserId" TEXT NOT NULL,
    "freelancerUserId" TEXT NOT NULL,
    "type" "EscrowTransactionType" NOT NULL,
    "status" "EscrowTransactionStatus" NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EscrowTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectReview" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "reviewerUserId" TEXT NOT NULL,
    "revieweeUserId" TEXT NOT NULL,
    "reviewerRole" "RoleType" NOT NULL,
    "rating" INTEGER NOT NULL,
    "communicationRating" INTEGER NOT NULL,
    "qualityRating" INTEGER NOT NULL,
    "timelinessRating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "verifiedCompleted" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EscrowTransaction_referenceCode_key" ON "EscrowTransaction"("referenceCode");

-- CreateIndex
CREATE UNIQUE INDEX "EscrowTransaction_milestoneId_key" ON "EscrowTransaction"("milestoneId");

-- CreateIndex
CREATE INDEX "EscrowTransaction_contractId_createdAt_idx" ON "EscrowTransaction"("contractId", "createdAt");

-- CreateIndex
CREATE INDEX "EscrowTransaction_clientUserId_createdAt_idx" ON "EscrowTransaction"("clientUserId", "createdAt");

-- CreateIndex
CREATE INDEX "EscrowTransaction_freelancerUserId_createdAt_idx" ON "EscrowTransaction"("freelancerUserId", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectReview_revieweeUserId_createdAt_idx" ON "ProjectReview"("revieweeUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectReview_contractId_reviewerUserId_key" ON "ProjectReview"("contractId", "reviewerUserId");

-- AddForeignKey
ALTER TABLE "EscrowTransaction" ADD CONSTRAINT "EscrowTransaction_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EscrowTransaction" ADD CONSTRAINT "EscrowTransaction_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "ContractMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EscrowTransaction" ADD CONSTRAINT "EscrowTransaction_clientUserId_fkey" FOREIGN KEY ("clientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EscrowTransaction" ADD CONSTRAINT "EscrowTransaction_freelancerUserId_fkey" FOREIGN KEY ("freelancerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReview" ADD CONSTRAINT "ProjectReview_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReview" ADD CONSTRAINT "ProjectReview_reviewerUserId_fkey" FOREIGN KEY ("reviewerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectReview" ADD CONSTRAINT "ProjectReview_revieweeUserId_fkey" FOREIGN KEY ("revieweeUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
