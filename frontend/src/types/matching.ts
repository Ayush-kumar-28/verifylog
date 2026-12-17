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
  publicSlug?: string | null;
  isCompleted: boolean;
  updatedAt: string;
}

export type HiringMode = 'SINGLE' | 'TEAM';

export interface ProjectTeamRole {
  id: string;
  ideaSessionId: string;
  roleKey: string;
  title: string;
  responsibilities: string;
  requiredSkills: string[];
  budgetSharePct: number;
  allocatedBudget: number | null;
  estimatedDuration: string | null;
  headcount: number;
  orderIndex: number;
  aiGenerated: boolean;
  shortlistedCount?: number;
  invitedCount?: number;
  acceptedCount?: number;
  openSeats?: number;
}

export interface TeamRosterRoleSummary {
  roleId: string;
  roleTitle: string;
  headcount: number;
  budgetSharePct: number;
  allocatedBudget: number | null;
  openSeats: number;
  acceptedMembers: Array<{
    userId: string;
    fullName: string;
    isSelf: boolean;
  }>;
}

export interface ProjectTeamMemberRecord extends FreelancerMatchRecord {
  contract?: {
    id: string;
    contractCode: string;
    status: string;
    totalAmount: number;
  } | null;
}

export interface ProjectTeamRoleWithMembers extends ProjectTeamRole {
  members: ProjectTeamMemberRecord[];
}

export interface ProjectTeamDetailResponse {
  project: {
    id: string;
    title: string;
    hiringMode: HiringMode;
    clientTargetBudget: string | null;
    estimatedBudgetRange: string | null;
    estimatedTimeline: string | null;
    clientName: string;
    companyName: string | null;
  };
  teamSummary: {
    totalRoles: number;
    totalSeats: number;
    filledSeats: number;
    invitedSeats: number;
    acceptedTotal: number;
    openRolesCount: number;
    allocatedBudgetTotal: number;
    targetBudgetNumeric: number | null;
  };
  roles: ProjectTeamRoleWithMembers[];
  unassignedMembers: ProjectTeamMemberRecord[];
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
  hiringMode?: HiringMode;
  teamRoles?: ProjectTeamRole[];
  approvedAt: string | null;
  updatedAt: string;
  matchCount?: number;
  shortlistedCount?: number;
  invitedCount?: number;
  acceptedCount?: number;
  openSeats?: number;
}

export interface TeamRosterRoleSummary {
  roleId: string;
  roleTitle: string;
  headcount: number;
  budgetSharePct: number;
  allocatedBudget: number | null;
  openSeats: number;
  acceptedMembers: Array<{
    userId: string;
    fullName: string;
    isSelf: boolean;
  }>;
}

export interface ProjectTeamMemberRecord extends FreelancerMatchRecord {
  contract?: {
    id: string;
    contractCode: string;
    status: string;
    totalAmount: number;
  } | null;
}

export interface ProjectTeamRoleWithMembers extends ProjectTeamRole {
  members: ProjectTeamMemberRecord[];
}

export interface ProjectTeamDetailResponse {
  project: {
    id: string;
    title: string;
    hiringMode: HiringMode;
    clientTargetBudget: string | null;
    estimatedBudgetRange: string | null;
    estimatedTimeline: string | null;
    clientName: string;
    companyName: string | null;
  };
  teamSummary: {
    totalRoles: number;
    totalSeats: number;
    filledSeats: number;
    invitedSeats: number;
    acceptedTotal: number;
    openRolesCount: number;
    allocatedBudgetTotal: number;
    targetBudgetNumeric: number | null;
  };
  roles: ProjectTeamRoleWithMembers[];
  unassignedMembers: ProjectTeamMemberRecord[];
}

export interface FreelancerMatchRecord {
  id: string;
  ideaSessionId: string;
  teamRoleId?: string | null;
  roleTitle?: string | null;
  teamRole?: {
    id: string;
    title: string;
    budgetSharePct: number;
    allocatedBudget: number | null;
    requiredSkills: string[];
  } | null;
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
  proposal?: {
    proposedRate: number | null;
    proposalType: 'FIXED' | 'HOURLY' | string;
    proposedTimeline: string | null;
    proposalNote: string | null;
    submittedAt: string | null;
  } | null;
  conversationId?: string | null;
  updatedAt: string;
  freelancer: DirectoryFreelancer | null;
}

export interface FreelancerMatchedJob {
  matchId: string;
  status: MatchStatus;
  proposal?: {
    proposedRate: number | null;
    proposalType: 'FIXED' | 'HOURLY' | string;
    proposedTimeline: string | null;
    proposalNote: string | null;
    submittedAt: string | null;
  } | null;
  teamRoleId?: string | null;
  roleTitle?: string | null;
  hiringMode?: HiringMode;
  teamRoster?: TeamRosterRoleSummary[];
  teamRole?: {
    id: string;
    title: string;
    responsibilities: string;
    requiredSkills: string[];
    budgetSharePct: number;
    allocatedBudget: number | null;
    estimatedDuration: string | null;
  } | null;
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
