import type { RoleType } from './auth';
import type { ContractMilestoneStatus, ContractStatus } from './contract';

export type EscrowTransactionType = 'CONTRACT_FUNDED' | 'MILESTONE_RELEASED' | 'REFUND';
export type EscrowTransactionStatus = 'HELD' | 'RELEASED' | 'REFUNDED';

export interface EscrowLedgerSummary {
  totalCommittedValue: number;
  escrowFundedTotal: number;
  escrowReleasedTotal: number;
  escrowRefundedTotal?: number;
  escrowHeldTotal: number;
  pendingApprovalValue: number;
  transactionCount: number;
}

export interface EscrowContractMilestoneRow {
  id: string;
  orderIndex: number;
  title: string;
  amount: number;
  status: ContractMilestoneStatus;
  approvedAt: string | null;
}

export interface EscrowContractRow {
  id: string;
  contractCode: string;
  title: string;
  status: ContractStatus;
  totalAmount: number;
  currency: string;
  estimatedTimeline: string;
  escrowFundedAmount: number;
  escrowReleasedAmount: number;
  escrowRefundedAmount?: number;
  escrowHeldAmount: number;
  escrowFundedAt: string | null;
  cancelledAt?: string | null;
  cancellationReason?: string | null;
  hasActiveDispute?: boolean;
  counterpartyName: string;
  milestones: EscrowContractMilestoneRow[];
  updatedAt: string;
}

export interface EscrowTransactionRecord {
  id: string;
  referenceCode: string;
  contractId: string;
  contractCode: string;
  contractTitle: string;
  milestoneId: string | null;
  milestoneOrderIndex: number | null;
  milestoneTitle: string | null;
  counterpartyName: string;
  type: EscrowTransactionType;
  status: EscrowTransactionStatus;
  amount: number;
  currency: string;
  note: string;
  createdAt: string;
}

export interface EscrowLedgerResponse {
  summary: EscrowLedgerSummary;
  contracts: EscrowContractRow[];
  transactions: EscrowTransactionRecord[];
}

export interface ProjectReviewItem {
  id: string;
  contractId: string;
  reviewerUserId: string;
  revieweeUserId: string;
  reviewerRole: RoleType;
  rating: number;
  communicationRating: number;
  qualityRating: number;
  timelinessRating: number;
  comment: string;
  verifiedCompleted: boolean;
  createdAt: string;
}

export interface PendingReviewContract {
  contractId: string;
  contractCode: string;
  projectTitle: string;
  totalAmount: number;
  currency: string;
  completedAt: string;
  counterpartyUserId: string;
  counterpartyName: string;
  myReview: ProjectReviewItem | null;
  counterpartyReview: (ProjectReviewItem & { reviewer?: { id: string; fullName: string } }) | null;
}
