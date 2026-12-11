-- CreateEnum
CREATE TYPE "ContractStatus" AS ENUM ('DRAFT', 'SENT_FOR_REVIEW', 'CHANGES_REQUESTED', 'SIGNED_ACTIVE', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ContractMessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "ContractMilestoneStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED');

-- CreateTable
CREATE TABLE "Contract" (
    "id" TEXT NOT NULL,
    "contractCode" TEXT NOT NULL,
    "ideaSessionId" TEXT NOT NULL,
    "freelancerMatchId" TEXT NOT NULL,
    "conversationId" TEXT,
    "clientUserId" TEXT NOT NULL,
    "freelancerUserId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "scopeOfWork" TEXT NOT NULL,
    "deliverables" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "totalAmount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "paymentStructure" TEXT NOT NULL,
    "estimatedTimeline" TEXT NOT NULL,
    "revisionPolicy" TEXT NOT NULL,
    "ipOwnershipClause" TEXT NOT NULL,
    "confidentialityClause" TEXT NOT NULL,
    "terminationClause" TEXT NOT NULL,
    "customClauses" JSONB,
    "status" "ContractStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "aiProvider" TEXT NOT NULL DEFAULT 'verifylog-contract-agent',
    "clientSignedAt" TIMESTAMP(3),
    "freelancerSignedAt" TIMESTAMP(3),
    "clientSignatureName" TEXT,
    "freelancerSignatureName" TEXT,
    "changeRequestNote" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Contract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractMilestone" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "orderIndex" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "deliverables" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "acceptanceCriteria" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "amount" INTEGER NOT NULL,
    "estimatedDuration" TEXT NOT NULL,
    "status" "ContractMilestoneStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractMilestone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractMessage" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "senderUserId" TEXT,
    "senderRole" "RoleType",
    "role" "ContractMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "contractSnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Contract_contractCode_key" ON "Contract"("contractCode");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_freelancerMatchId_key" ON "Contract"("freelancerMatchId");

-- CreateIndex
CREATE UNIQUE INDEX "Contract_conversationId_key" ON "Contract"("conversationId");

-- CreateIndex
CREATE INDEX "Contract_clientUserId_updatedAt_idx" ON "Contract"("clientUserId", "updatedAt");

-- CreateIndex
CREATE INDEX "Contract_freelancerUserId_updatedAt_idx" ON "Contract"("freelancerUserId", "updatedAt");

-- CreateIndex
CREATE INDEX "Contract_status_idx" ON "Contract"("status");

-- CreateIndex
CREATE INDEX "ContractMilestone_contractId_orderIndex_idx" ON "ContractMilestone"("contractId", "orderIndex");

-- CreateIndex
CREATE INDEX "ContractMessage_contractId_createdAt_idx" ON "ContractMessage"("contractId", "createdAt");

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_ideaSessionId_fkey" FOREIGN KEY ("ideaSessionId") REFERENCES "IdeaSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_freelancerMatchId_fkey" FOREIGN KEY ("freelancerMatchId") REFERENCES "FreelancerMatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_clientUserId_fkey" FOREIGN KEY ("clientUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Contract" ADD CONSTRAINT "Contract_freelancerUserId_fkey" FOREIGN KEY ("freelancerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractMilestone" ADD CONSTRAINT "ContractMilestone_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractMessage" ADD CONSTRAINT "ContractMessage_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractMessage" ADD CONSTRAINT "ContractMessage_senderUserId_fkey" FOREIGN KEY ("senderUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
