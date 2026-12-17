import type { RoleType } from './auth';
import type { UploadedAttachment } from '../lib/api';
import type { ContractMilestoneStatus, ContractStatus } from './contract';

export type VerificationVerdict = 'PASS' | 'NEEDS_REVISION' | 'INCOMPLETE';

export type SubmissionAction =
  | 'WORK_LOG'
  | 'SUBMISSION'
  | 'CLIENT_APPROVED'
  | 'CLIENT_REVISION_REQUESTED';

export interface VerificationChecklistItem {
  criterion: string;
  met: boolean;
  evidence: string;
}

export interface VerificationReport {
  score: number;
  verdict: VerificationVerdict;
  summary: string;
  checklist: VerificationChecklistItem[];
  strengths: string[];
  gaps: string[];
  aiProvider: string;
}

export interface MilestoneSubmissionRecord {
  id: string;
  milestoneId: string;
  authorUserId: string;
  authorName: string;
  authorRole: RoleType | null;
  action: SubmissionAction;
  summary: string;
  deliverableLinks: string[];
  attachments?: UploadedAttachment[];
  evidenceNotes: string;
  checklistMatched: VerificationChecklistItem[];
  aiVerificationScore: number | null;
  aiVerdict: VerificationVerdict | null;
  aiSummary: string | null;
  aiStrengths: string[];
  aiGaps: string[];
  aiProvider: string | null;
  createdAt: string;
}

export interface ExecutionMilestoneRecord {
  id: string;
  contractId: string;
  orderIndex: number;
  title: string;
  description: string;
  deliverables: string[];
  acceptanceCriteria: string[];
  amount: number;
  estimatedDuration: string;
  status: ContractMilestoneStatus;
  startedAt: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  revisionNote: string | null;
  latestAiScore: number | null;
  latestAiVerdict: VerificationVerdict | null;
  createdAt: string;
  updatedAt: string;
  contract: {
    id: string;
    contractCode: string;
    title: string;
    scopeOfWork: string;
    status: ContractStatus;
    currency: string;
    totalAmount: number;
    estimatedTimeline: string;
    conversationId: string | null;
    clientName: string;
    freelancerName: string;
    counterpartyName: string;
    hasActiveDispute?: boolean;
    activeDisputeTitle?: string | null;
  };
  submissions: MilestoneSubmissionRecord[];
}

export interface MilestoneSummaryStats {
  totalMilestones: number;
  approvedCount: number;
  submittedCount: number;
  inProgressCount: number;
  pendingCount: number;
  totalValue: number;
  approvedValue: number;
  pendingReviewValue: number;
}
