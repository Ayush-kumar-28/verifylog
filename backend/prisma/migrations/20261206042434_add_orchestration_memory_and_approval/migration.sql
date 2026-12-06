-- CreateEnum
CREATE TYPE "IdeaResponseType" AS ENUM ('NEXT_QUESTION', 'PROJECT_BRIEF');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "IdeaStatus" ADD VALUE 'BRIEF_READY';
ALTER TYPE "IdeaStatus" ADD VALUE 'APPROVED';

-- AlterTable
ALTER TABLE "IdeaMessage" ADD COLUMN     "memorySnapshot" JSONB,
ADD COLUMN     "questionKey" TEXT,
ADD COLUMN     "responseType" "IdeaResponseType";

-- AlterTable
ALTER TABLE "IdeaSession" ADD COLUMN     "approvedAt" TIMESTAMP(3),
ADD COLUMN     "approvedBrief" JSONB,
ADD COLUMN     "lastQuestionKey" TEXT,
ADD COLUMN     "projectMemory" JSONB;
