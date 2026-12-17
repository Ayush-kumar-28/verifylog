-- CreateEnum
CREATE TYPE "UploadContextType" AS ENUM ('MILESTONE', 'CHAT_DIRECT', 'CHAT_TEAM', 'DISPUTE');

-- AlterTable
ALTER TABLE "User"
ALTER COLUMN "passwordHash" DROP NOT NULL,
ADD COLUMN "googleId" TEXT,
ADD COLUMN "avatarUrl" TEXT,
ADD COLUMN "emailVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN "emailVerificationTokenHash" TEXT,
ADD COLUMN "emailVerificationExpiresAt" TIMESTAMP(3),
ADD COLUMN "passwordResetTokenHash" TEXT,
ADD COLUMN "passwordResetExpiresAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "FreelancerProfile"
ADD COLUMN "publicSlug" TEXT;

-- AlterTable
ALTER TABLE "FreelancerMatch"
ADD COLUMN "proposedRate" INTEGER,
ADD COLUMN "proposalType" TEXT,
ADD COLUMN "proposedTimeline" TEXT,
ADD COLUMN "proposalNote" TEXT,
ADD COLUMN "proposalSubmittedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "ChatMessage"
ADD COLUMN "attachments" JSONB;

-- AlterTable
ALTER TABLE "MilestoneSubmission"
ADD COLUMN "attachments" JSONB;

-- AlterTable
ALTER TABLE "ContractDispute"
ADD COLUMN "attachments" JSONB;

-- AlterTable
ALTER TABLE "TeamMessage"
ADD COLUMN "attachments" JSONB;

-- CreateTable
CREATE TABLE "UploadedFile" (
    "id" TEXT NOT NULL,
    "uploaderUserId" TEXT NOT NULL,
    "contextType" "UploadContextType" NOT NULL,
    "contextId" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UploadedFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");

-- CreateIndex
CREATE UNIQUE INDEX "FreelancerProfile_publicSlug_key" ON "FreelancerProfile"("publicSlug");

-- CreateIndex
CREATE UNIQUE INDEX "UploadedFile_storageKey_key" ON "UploadedFile"("storageKey");

-- CreateIndex
CREATE INDEX "UploadedFile_contextType_contextId_idx" ON "UploadedFile"("contextType", "contextId");

-- CreateIndex
CREATE INDEX "UploadedFile_uploaderUserId_createdAt_idx" ON "UploadedFile"("uploaderUserId", "createdAt");

-- AddForeignKey
ALTER TABLE "UploadedFile" ADD CONSTRAINT "UploadedFile_uploaderUserId_fkey" FOREIGN KEY ("uploaderUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
