import type { AvailabilityStatus } from './auth';
import type { IdeaMilestoneDraft } from './idea';

export type MatchStatus =
  | 'SUGGESTED'
  | 'SHORTLISTED'
  | 'INVITED'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'DISMISSED';

export interface DirectoryFreelancer {
  id: string;
  userId: string;
  fullName: string;
  headline: string | null;
  bio: string | null;
  skills: string[];
  experienceYears: number | null;
  hourlyRateMin: number | null;
  hourlyRateMax: number | null;
  currency: string;
  availabilityStatus: AvailabilityStatus;
  weeklyHours: number | null;
  portfolioUrl: string | null;
  githubUsername: string | null;
  githubUrl: string | null;
  avatarUrl: string | null;
  backgroundImageUrl: string | null;
  location: string | null;
  completedProjectsCount?: number;
  ratingAvg?: number | null;
  reviewCount?: number;
  isCompleted: boolean;
  updatedAt: string;
}

export interface ApprovedBriefSummary {
  id: string;
  title: string;
  projectTitle: string;
  summary: string;
  problemStatement: string | null;
  platforms: string[];
  recommendedSkills: string[];
  coreFeatures: string[];
  clientTargetBudget: string | null;
  estimatedBudgetRange: string | null;
  estimatedTimeline: string | null;
  status: string;
  approvedAt: string | null;
  updatedAt: string;
  matchCount?: number;
  shortlistedCount?: number;
  invitedCount?: number;
  acceptedCount?: number;
}

export interface FreelancerMatchRecord {
  id: string;
  ideaSessionId: string;
  freelancerProfileId: string;
  freelancerUserId: string;
  matchScore: number;
  skillScore: number;
  rateFitScore: number;
  availabilityScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  explanation: string;
  fitHighlights: string[];
  rateFitSummary: string;
  availabilitySummary: string;
  aiProvider: string;
  status: MatchStatus;
  conversationId?: string | null;
  updatedAt: string;
  freelancer: DirectoryFreelancer | null;
}

export interface FreelancerMatchedJob {
  matchId: string;
  status: MatchStatus;
  conversationId?: string | null;
  matchScore: number;
  skillScore?: number;
  rateFitScore?: number;
  availabilityScore?: number;
  matchedSkills: string[];
  missingSkills: string[];
  explanation: string;
  fitHighlights?: string[];
  rateFitSummary: string;
  availabilitySummary?: string;
  createdAt?: string;
  updatedAt: string;
  project: {
    id: string;
    title: string;
    summary: string;
    problemStatement?: string | null;
    platforms: string[];
    targetUsers?: string[];
    coreFeatures?: string[];
    recommendedSkills: string[];
    suggestedMilestones?: IdeaMilestoneDraft[];
    clientTargetBudget: string | null;
    estimatedBudgetRange?: string | null;
    estimatedTimeline: string | null;
    openQuestions?: string[];
    clarityScore?: number | null;
    category?: string | null;
    approvedAt?: string | null;
    clientName: string;
    companyName: string | null;
    clientType?: string | null;
    clientCountry?: string | null;
    clientIndustry?: string | null;
  };
}
