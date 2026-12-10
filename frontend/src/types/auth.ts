export type RoleType = 'CLIENT' | 'FREELANCER';

export type ClientType = 'INDIVIDUAL' | 'STARTUP' | 'BUSINESS' | 'ORGANIZATION';

export type AvailabilityStatus = 'AVAILABLE' | 'PARTIALLY_AVAILABLE' | 'UNAVAILABLE';

export interface UserSummary {
  id: string;
  email: string;
  fullName: string;
  primaryRole: RoleType | null;
  roles: RoleType[];
  isProfileCompleted: boolean;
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
  isCompleted: boolean;
}

export interface AuditActivity {
  id: string;
  action: string;
  entityType: string;
  createdAt: string;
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
  };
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
  };
  recentActivity: AuditActivity[];
}
