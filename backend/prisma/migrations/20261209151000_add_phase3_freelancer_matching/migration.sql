-- CreateEnum
CREATE TYPE "MatchStatus" AS ENUM ('SUGGESTED', 'SHORTLISTED', 'INVITED', 'DISMISSED');

-- CreateTable
CREATE TABLE "FreelancerMatch" (
    "id" TEXT NOT NULL,
    "ideaSessionId" TEXT NOT NULL,
    "freelancerProfileId" TEXT NOT NULL,
    "freelancerUserId" TEXT NOT NULL,
    "matchScore" INTEGER NOT NULL,
    "skillScore" INTEGER NOT NULL,
    "rateFitScore" INTEGER NOT NULL,
    "availabilityScore" INTEGER NOT NULL,
    "matchedSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "missingSkills" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "explanation" TEXT NOT NULL,
    "fitHighlights" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rateFitSummary" TEXT NOT NULL,
    "availabilitySummary" TEXT NOT NULL,
    "aiProvider" TEXT NOT NULL DEFAULT 'verifylog-matcher',
    "status" "MatchStatus" NOT NULL DEFAULT 'SUGGESTED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FreelancerMatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FreelancerMatch_ideaSessionId_matchScore_idx" ON "FreelancerMatch"("ideaSessionId", "matchScore");

-- CreateIndex
CREATE INDEX "FreelancerMatch_freelancerUserId_status_idx" ON "FreelancerMatch"("freelancerUserId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "FreelancerMatch_ideaSessionId_freelancerProfileId_key" ON "FreelancerMatch"("ideaSessionId", "freelancerProfileId");

-- AddForeignKey
ALTER TABLE "FreelancerMatch" ADD CONSTRAINT "FreelancerMatch_ideaSessionId_fkey" FOREIGN KEY ("ideaSessionId") REFERENCES "IdeaSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreelancerMatch" ADD CONSTRAINT "FreelancerMatch_freelancerProfileId_fkey" FOREIGN KEY ("freelancerProfileId") REFERENCES "FreelancerProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FreelancerMatch" ADD CONSTRAINT "FreelancerMatch_freelancerUserId_fkey" FOREIGN KEY ("freelancerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
