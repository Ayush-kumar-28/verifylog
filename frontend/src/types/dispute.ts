import type { RoleType } from './auth';
import type { UploadedAttachment } from '../lib/api';
import type { ContractMilestoneStatus, ContractStatus } from './contract';
import type { VerificationVerdict } from './milestone';

export type DisputeStatus =
  | 'OPEN'
  | 'UNDER_REVIEW'
  | 'PROPOSAL_PENDING'
  | 'RESOLVED_REFUND'
  | 'RESOLVED_SPLIT'
  | 'RESOLVED_RESUME'
  | 'WITHDRAWN';

export type DisputeReason =
  | 'SCOPE_MISMATCH'
  | 'MISSED_DEADLINE'
  | 'QUALITY_ISSUE'
  | 'UNRESPONSIVE'
  | 'MUTUAL_CANCELLATION'
  | 'OTHER';

export type DisputeProposalAction =
  | 'FULL_REFUND'
  | 'PARTIAL_SPLIT'
  | 'RESUME_WORK'
  | 'MUTUAL_CANCEL';

export interface ContractDisputeRecord {
  id: string;
  contractId: string;
  milestoneId: string | null;
  openedByUserId: string;
  openedByName: string | null;
  openedByRole: RoleType;
  reason: DisputeReason;
  title: string;
  description: string;
  evidenceNotes: string | null;
  attachments?: UploadedAttachment[];
  status: DisputeStatus;
  proposedOutcome: DisputeProposalAction | null;
  proposedRefundAmount: number | null;
  proposedReleaseAmount: number | null;
  proposedByUserId: string | null;
  proposedByName: string | null;
  proposalNote: string | null;
  aiMediationSummary: string | null;
  aiRecommendedOutcome: DisputeProposalAction | null;
  aiSuggestedRefundAmount: number | null;
  aiProvider: string | null;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  remainingHeldEscrow: number;
  contract: {
    id: string;
    contractCode: string;
    title: string;
    currency: string;
    totalAmount: number;
    status: ContractStatus;
    escrowFundedAmount: number;
    escrowReleasedAmount: number;
    escrowRefundedAmount: number;
    client: { id: string; fullName: string };
    freelancer: { id: string; fullName: string };
  };
  milestone: {
    id: string;
    orderIndex: number;
    title: string;
    amount: number;
    status: ContractMilestoneStatus;
    latestAiScore: number | null;
    latestAiVerdict: VerificationVerdict | null;
  } | null;
  permissions: {
    viewerRole: RoleType;
    canPropose: boolean;
    canRespond: boolean;
    canWithdraw: boolean;
  };
}

export interface DisputesListResponse {
  disputes: ContractDisputeRecord[];
  summary: {
    total: number;
    openCount: number;
    resolvedCount: number;
  };
}
