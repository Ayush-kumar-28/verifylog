import type { ContractMilestoneStatus, ContractStatus } from './contract';

export type RoleType = 'CLIENT' | 'FREELANCER';

export type ClientType = 'INDIVIDUAL' | 'STARTUP' | 'BUSINESS' | 'ORGANIZATION';

export type AvailabilityStatus = 'AVAILABLE' | 'PARTIALLY_AVAILABLE' | 'UNAVAILABLE';

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  primaryRole: RoleType | null;
  roles: RoleType[];
  isProfileCompleted: boolean;
  emailVerified?: boolean;
  emailVerifiedAt?: string | null;
  hasPassword?: boolean;
  createdAt: string;
}

export interface ClientProfile {
  id: string;
  userId: string;
  clientType: ClientType;
  companyName: string | null;
  industry: string | null;
  website: string | null;
  country: string | null;
  bio: string | null;
  preferredBudgetRange: string | null;
  projectPreferencesNote: string | null;
  isCompleted: boolean;
}

export interface FreelancerProfile {
  id: string;
  userId: string;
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
}

export interface AuditActivity {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
}

export interface DashboardContractSummary {
  id: string;
  contractCode: string;
  title: string;
  projectTitle: string;
  status: ContractStatus;
  totalAmount: number;
  currency: string;
  estimatedTimeline: string;
  conversationId: string | null;
  counterpartyName: string;
  counterpartySubtitle: string;
  counterpartyAvatarUrl: string | null;
  milestoneCount: number;
  clientSignedAt: string | null;
  freelancerSignedAt: string | null;
  updatedAt: string;
}

export interface DashboardMilestoneSummary {
  id: string;
  contractId: string;
  contractCode: string;
  contractTitle: string;
  contractStatus: ContractStatus;
  projectTitle: string;
  counterpartyName: string;
  orderIndex: number;
  title: string;
  description: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  amount: number;
  currency: string;
  estimatedDuration: string;
  status: ContractMilestoneStatus;
}

export interface DashboardIdeaSummary {
  id: string;
  title: string;
  status: string;
  clarityScore: number | null;
  platforms: string[];
  matchesCount: number;
  updatedAt: string;
}

export interface ClientDashboardOverview {
  committedContractValue: number;
  pipelineContractValue: number;
  totalMilestones: number;
  milestoneStatusCounts: Record<ContractMilestoneStatus, number>;
  ideaStatusCounts: {
    IN_DISCOVERY: number;
    BRIEF_READY: number;
    APPROVED: number;
  };
  contractStatusCounts: {
    DRAFT: number;
    SENT_FOR_REVIEW: number;
    CHANGES_REQUESTED: number;
    SIGNED_ACTIVE: number;
    COMPLETED: number;
    CANCELLED?: number;
  };
  contractValueByStatus: {
    SIGNED_ACTIVE: number;
    SENT_FOR_REVIEW: number;
    CHANGES_REQUESTED: number;
    DRAFT: number;
    COMPLETED?: number;
    CANCELLED?: number;
  };
  averageClarityScore: number | null;
  averageMatchScore: number | null;
  recentIdeas: DashboardIdeaSummary[];
  contractRows: DashboardContractSummary[];
  milestones: DashboardMilestoneSummary[];
}

export interface MonthlyEarningPoint {
  monthKey: string;
  label: string;
  amount: number;
}

export interface FreelancerReviewSummary {
  id: string;
  contractId: string;
  contractCode: string;
  contractTitle: string;
  reviewerName: string;
  rating: number;
  communicationRating: number;
  qualityRating: number;
  timelinessRating: number;
  comment: string;
  createdAt: string;
}

export interface FreelancerReviewStats {
  ratingAvg: number | null;
  reviewCount: number;
  communicationAvg: number | null;
  qualityAvg: number | null;
  timelinessAvg: number | null;
  completedProjectsCount: number;
}

export interface FreelancerDashboardOverview {
  activeContractValue: number;
  pendingReviewValue: number;
  earnedThisMonth?: number;
  earnedLastMonth?: number;
  totalEarned?: number;
  escrowHeldBalance?: number;
  pendingApprovalEarnings?: number;
  monthlyEarnings?: MonthlyEarningPoint[];
  reviewStats?: FreelancerReviewStats;
  reviews?: FreelancerReviewSummary[];
  totalMilestones: number;
  milestoneStatusCounts: Record<ContractMilestoneStatus, number>;
  matchStatusCounts: {
    SUGGESTED: number;
    SHORTLISTED: number;
    INVITED: number;
    ACCEPTED: number;
    DECLINED: number;
  };
  contractStatusCounts: {
    SENT_FOR_REVIEW: number;
    CHANGES_REQUESTED: number;
    SIGNED_ACTIVE: number;
    COMPLETED: number;
    CANCELLED?: number;
  };
  contractValueByStatus: {
    SIGNED_ACTIVE: number;
    SENT_FOR_REVIEW: number;
    CHANGES_REQUESTED: number;
    COMPLETED: number;
    CANCELLED?: number;
  };
  averageMatchScore: number | null;
  contractRows: DashboardContractSummary[];
  milestones: DashboardMilestoneSummary[];
}

export interface ClientDashboardData {
  role: 'CLIENT';
  profileCompleted: boolean;
  profile: ClientProfile | null;
  stats: {
    totalFreelancers?: number;
    activeProjects: number;
    pendingAgreements: number;
    milestonesAwaitingReview: number;
    totalIdeas?: number;
    approvedIdeas?: number;
    shortlistedCount?: number;
    invitedCount?: number;
    acceptedCount?: number;
    unreadMessages?: number;
    openDisputes?: number;
    earnedThisMonth?: number;
    totalEarned?: number;
    ratingAvg?: number | null;
    reviewCount?: number;
  };
  overview?: ClientDashboardOverview;
  recentActivity: AuditActivity[];
}

export interface FreelancerDashboardData {
  role: 'FREELANCER';
  profileCompleted: boolean;
  profile: FreelancerProfile | null;
  stats: {
    matchedJobs: number;
    activeApplications: number;
    activeMilestones: number;
    pendingInvitations?: number;
    acceptedProjects?: number;
    pendingContracts?: number;
    unreadMessages?: number;
    openDisputes?: number;
    earnedThisMonth?: number;
    totalEarned?: number;
    ratingAvg?: number | null;
    reviewCount?: number;
  };
  overview?: FreelancerDashboardOverview;
  recentActivity: AuditActivity[];
}
