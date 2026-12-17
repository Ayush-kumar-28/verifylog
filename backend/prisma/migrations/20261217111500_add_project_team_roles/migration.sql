-- CreateEnum
CREATE TYPE "HiringMode" AS ENUM ('SINGLE', 'TEAM');

-- AlterTable
ALTER TABLE "IdeaSession" ADD COLUMN     "hiringMode" "HiringMode" NOT NULL DEFAULT 'SINGLE';

-- AlterTable
ALTER TABLE "FreelancerMatch" ADD COLUMN     "roleTitle" TEXT,
ADD COLUMN     "teamRoleId" TEXT;

-- CreateTable
CREATE TABLE "ProjectTeamRole" (
    "id" TEXT NOT NULL,
    "ideaSessionId" TEXT NOT NULL,
    "roleKey" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "responsibilities" TEXT NOT NULL,
    "requiredSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "budgetSharePct" INTEGER NOT NULL,
    "allocatedBudget" INTEGER,
    "estimatedDuration" TEXT,
    "headcount" INTEGER NOT NULL DEFAULT 1,
    "orderIndex" INTEGER NOT NULL DEFAULT 1,
    "aiGenerated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectTeamRole_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FreelancerMatch_ideaSessionId_teamRoleId_matchScore_idx" ON "FreelancerMatch"("ideaSessionId", "teamRoleId", "matchScore");

-- CreateIndex
CREATE INDEX "ProjectTeamRole_ideaSessionId_orderIndex_idx" ON "ProjectTeamRole"("ideaSessionId", "orderIndex");

-- AddForeignKey
ALTER TABLE "ProjectTeamRole" ADD CONSTRAINT "ProjectTeamRole_ideaSessionId_fkey" FOREIGN KEY ("ideaSessionId") REFERENCES "IdeaSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreelancerMatch" ADD CONSTRAINT "FreelancerMatch_teamRoleId_fkey" FOREIGN KEY ("teamRoleId") REFERENCES "ProjectTeamRole"("id") ON DELETE SET NULL ON UPDATE CASCADE;
