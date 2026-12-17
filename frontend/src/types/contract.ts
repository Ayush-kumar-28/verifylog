import type { RoleType } from './auth';

export type ContractStatus =
  | 'DRAFT'
  | 'SENT_FOR_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'SIGNED_ACTIVE'
  | 'COMPLETED'
  | 'CANCELLED';

export type ContractMilestoneStatus =
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'SUBMITTED'
  | 'APPROVED';

export interface ContractMilestone {
  id: string;
  orderIndex: number;
  title: string;
  description: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  amount: number;
  estimatedDuration: string;
  status: ContractMilestoneStatus;
}

export interface ContractCustomClause {
  title: string;
  body: string;
}

export interface ContractMessage {
  id: string;
  contractId: string;
  senderUserId: string | null;
  senderName: string | null;
  senderRole: RoleType | null;
  role: 'USER' | 'ASSISTANT' | 'SYSTEM';
  content: string;
  contractSnapshot?: {
    version?: number;
    suggestedPrompts?: string[];
    suggestedChangeRequestNote?: string | null;
  } | null;
  createdAt: string;
}

export interface ContractRecord {
  id: string;
  contractCode: string;
  ideaSessionId: string;
  freelancerMatchId: string;
  conversationId: string | null;
  clientUserId: string;
  freelancerUserId: string;
  title: string;
  summary: string;
  scopeOfWork: string;
  deliverables: string[];
  totalAmount: number;
  currency: string;
  paymentStructure: string;
  estimatedTimeline: string;
  revisionPolicy: string;
  ipOwnershipClause: string;
  confidentialityClause: string;
  terminationClause: string;
  customClauses: ContractCustomClause[];
  status: ContractStatus;
  version: number;
  aiProvider: string;
  clientSignedAt: string | null;
  freelancerSignedAt: string | null;
  clientSignatureName: string | null;
  freelancerSignatureName: string | null;
  changeRequestNote: string | null;
  sentAt: string | null;
  escrowFundedAmount?: number;
  escrowReleasedAmount?: number;
  escrowRefundedAmount?: number;
  escrowFundedAt?: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  activeDispute?: {
    id: string;
    status: string;
    reason: string;
    title: string;
    createdAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
  permissions: {
    viewerRole: RoleType;
    canEdit: boolean;
    canSend: boolean;
    canSign: boolean;
    canRequestChanges: boolean;
    canCancel?: boolean;
    canDispute?: boolean;
  };
  project: {
    id: string;
    title: string;
    category: string | null;
    hiringMode?: 'SINGLE' | 'TEAM';
  };
  roleTitle?: string | null;
  teamRole?: {
    id: string;
    title: string;
    budgetSharePct: number;
    allocatedBudget: number | null;
  } | null;
  client: {
    id: string;
    fullName: string;
    companyName: string | null;
    clientType: string | null;
    country: string | null;
    industry: string | null;
  };
  freelancer: {
    id: string;
    fullName: string;
    headline: string;
    avatarUrl: string | null;
    location: string | null;
    hourlyRateMin: number | null;
    hourlyRateMax: number | null;
    currency: string;
  };
  milestones: ContractMilestone[];
  messages: ContractMessage[];
}

export interface EligibleContractMatch {
  matchId: string;
  ideaSessionId: string;
  projectTitle: string;
  hiringMode?: 'SINGLE' | 'TEAM';
  teamRoleId?: string | null;
  clientTargetBudget: string | null;
  estimatedBudgetRange: string | null;
  estimatedTimeline: string | null;
  roleTitle?: string | null;
  allocatedBudget?: number | null;
  budgetSharePct?: number | null;
  conversationId: string | null;
  freelancer: {
    id: string;
    fullName: string;
    headline: string;
    avatarUrl: string | null;
    hourlyRateMin: number | null;
    hourlyRateMax: number | null;
    currency: string;
  };
  existingContract: {
    id: string;
    contractCode: string;
    status: ContractStatus;
  } | null;
}
