import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ExternalLink,
  FileSignature,
  Link2,
  Loader2,
  MessageSquare,
  Paperclip,
  Play,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  apiRequest,
  uploadContextFiles,
  validateUploadSelection,
  type UploadedAttachment,
} from '../lib/api';
import { AttachmentList, PendingFilesStrip } from './AttachmentList';
import { createChatWebSocket } from '../lib/chatSocket';
import type { RoleType } from '../types/auth';
import type { ContractMilestoneStatus } from '../types/contract';
import type {
  ExecutionMilestoneRecord,
  MilestoneSubmissionRecord,
  MilestoneSummaryStats,
  SubmissionAction,
  VerificationReport,
  VerificationVerdict,
} from '../types/milestone';

interface MilestonesWorkspaceProps {
  role: RoleType;
  searchQuery: string;
  initialMilestoneId?: string | null;
  initialContractId?: string | null;
  onOpenContract: (contractId: string) => void;
  onOpenChat?: (conversationId?: string | null) => void;
  onDashboardRefresh?: () => void;
}

const STATUS_BADGE: Record<ContractMilestoneStatus, string> = {
  PENDING: 'bg-indigo-600/15 text-indigo-200 border-indigo-500/40',
  IN_PROGRESS: 'bg-[#00CFE8]/15 text-[#4CE4F7] border-[#00CFE8]/40',
  SUBMITTED: 'bg-[#FF9F43]/15 text-[#FFB976] border-[#FF9F43]/40',
  APPROVED: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/40',
};

const VERDICT_BADGE: Record<VerificationVerdict, string> = {
  PASS: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/45',
  NEEDS_REVISION: 'bg-[#FF9F43]/15 text-[#FFB976] border-[#FF9F43]/45',
  INCOMPLETE: 'bg-[#EA5455]/15 text-[#FF9B9C] border-[#EA5455]/45',
};

const ACTION_LABEL: Record<SubmissionAction, string> = {
  WORK_LOG: 'Progress Work Log',
  SUBMISSION: 'Submitted for Verification',
  CLIENT_APPROVED: 'Approved & Released',
  CLIENT_REVISION_REQUESTED: 'Revision Requested',
};

const EXECUTION_STAGES: Array<{ key: ContractMilestoneStatus; label: string }> = [
  { key: 'PENDING', label: 'Pending' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'SUBMITTED', label: 'Submitted' },
  { key: 'APPROVED', label: 'Approved' },
];

function getStageIndex(status: ContractMilestoneStatus): number {
  const idx = EXECUTION_STAGES.findIndex((s) => s.key === status);
  return idx >= 0 ? idx : 0;
}

function formatDateTime(value: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function toSubmissionReport(sub: MilestoneSubmissionRecord | undefined): VerificationReport | null {
  if (!sub || sub.aiVerificationScore === null || !sub.aiVerdict) return null;
  return {
    score: sub.aiVerificationScore,
    verdict: sub.aiVerdict,
    summary: sub.aiSummary ?? '',
    checklist: sub.checklistMatched ?? [],
    strengths: sub.aiStrengths ?? [],
    gaps: sub.aiGaps ?? [],
    aiProvider: sub.aiProvider ?? 'verifylog-verifier',
  };
}

export function MilestonesWorkspace({
  role,
  searchQuery,
  initialMilestoneId,
  initialContractId,
  onOpenContract,
  onOpenChat,
  onDashboardRefresh,
}: MilestonesWorkspaceProps) {
  const isClient = role === 'CLIENT';
  const [milestones, setMilestones] = useState<ExecutionMilestoneRecord[]>([]);
  const [summary, setSummary] = useState<MilestoneSummaryStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<'ALL' | ContractMilestoneStatus>('ALL');
  const [contractFilter, setContractFilter] = useState<string>(initialContractId ?? 'ALL');
  const [selectedId, setSelectedId] = useState<string | null>(initialMilestoneId ?? null);

  // Freelancer submission/work-log composer state
  const [workSummary, setWorkSummary] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [deliverableLinkInput, setDeliverableLinkInput] = useState('');
  const [deliverableLinks, setDeliverableLinks] = useState<string[]>([]);
  const [evidenceFiles, setEvidenceFiles] = useState<File[]>([]);
  const evidenceFileInputRef = useRef<HTMLInputElement>(null);

  // Verification & Client review state
  const [previewVerification, setPreviewVerification] = useState<VerificationReport | null>(null);
  const [revisionNoteInput, setRevisionNoteInput] = useState('');
  const [approvalNoteInput, setApprovalNoteInput] = useState('');
  const [showRevisionForm, setShowRevisionForm] = useState(false);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const lastSelectionRef = useRef<string | null>(null);

  useEffect(() => {
    setContractFilter(initialContractId ?? 'ALL');
  }, [initialContractId]);

  useEffect(() => {
    if (initialMilestoneId) {
      setSelectedId(initialMilestoneId);
    }
  }, [initialMilestoneId]);

  const loadMilestones = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await apiRequest<{
        milestones: ExecutionMilestoneRecord[];
        summary: MilestoneSummaryStats;
      }>('/milestones');
      setMilestones(res.milestones ?? []);
      setSummary(res.summary ?? null);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load milestones');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMilestones(false);
  }, [loadMilestones]);

  useEffect(() => {
    const ws = createChatWebSocket({
      onEvent: (event) => {
        if (
          event.type === 'milestone_updated' ||
          event.type === 'contract_updated' ||
          event.type === 'dispute_updated'
        ) {
          void loadMilestones(true);
          onDashboardRefresh?.();
        }
      },
    });
    return () => ws.close();
  }, [loadMilestones, onDashboardRefresh]);

  const contractOptions = useMemo(() => {
    const map = new Map<string, { id: string; code: string; title: string; status: string }>();
    for (const ms of milestones) {
      if (!map.has(ms.contract.id)) {
        map.set(ms.contract.id, {
          id: ms.contract.id,
          code: ms.contract.contractCode,
          title: ms.contract.title,
          status: ms.contract.status,
        });
      }
    }
    return Array.from(map.values());
  }, [milestones]);

  const q = searchQuery.trim().toLowerCase();

  const filteredMilestones = useMemo(() => {
    return milestones.filter((m) => {
      if (contractFilter !== 'ALL' && m.contractId !== contractFilter) return false;
      if (statusFilter !== 'ALL' && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.contract.title.toLowerCase().includes(q) ||
        m.contract.contractCode.toLowerCase().includes(q) ||
        m.contract.counterpartyName.toLowerCase().includes(q)
      );
    });
  }, [milestones, contractFilter, statusFilter, q]);

  const selectedMilestone = useMemo(() => {
    if (selectedId) {
      const exact = filteredMilestones.find((m) => m.id === selectedId);
      if (exact) return exact;
    }
    return filteredMilestones[0] ?? null;
  }, [filteredMilestones, selectedId]);

  useEffect(() => {
    const currentId = selectedMilestone?.id ?? null;
    if (lastSelectionRef.current === currentId) return;
    lastSelectionRef.current = currentId;

    setWorkSummary('');
    setEvidenceNotes('');
    setDeliverableLinkInput('');
    setDeliverableLinks([]);
    setEvidenceFiles([]);
    setPreviewVerification(null);
    setRevisionNoteInput('');
    setApprovalNoteInput('');
    setShowRevisionForm(false);
  }, [selectedMilestone?.id]);

  function handleSelectMilestone(id: string) {
    setSelectedId(id);
    setNotice(null);
    setError(null);
  }

  function resolveLinksForSubmission(): string[] | null {
    const pending = deliverableLinkInput.trim();
    if (!pending) return deliverableLinks;

    try {
      const parsed = new URL(pending);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError('Deliverable link must begin with http:// or https://');
        return null;
      }
    } catch {
      setError('Please enter a valid deliverable URL (e.g., https://github.com/org/repo/pull/42).');
      return null;
    }

    if (deliverableLinks.includes(pending)) {
      setDeliverableLinkInput('');
      return deliverableLinks;
    }
    if (deliverableLinks.length >= 10) {
      setError('Up to 10 deliverable links can be attached per submission.');
      return null;
    }

    const nextLinks = [...deliverableLinks, pending];
    setDeliverableLinks(nextLinks);
    setDeliverableLinkInput('');
    return nextLinks;
  }

  function upsertMilestoneInState(updated: ExecutionMilestoneRecord) {
    setMilestones((prev) => {
      const exists = prev.some((m) => m.id === updated.id);
      const next = exists ? prev.map((m) => (m.id === updated.id ? updated : m)) : [updated, ...prev];
      return next;
    });
    setSelectedId(updated.id);
    onDashboardRefresh?.();
    void loadMilestones(true);
  }

  function handleAddLink() {
    const trimmed = deliverableLinkInput.trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        setError('Deliverable link must begin with http:// or https://');
        return;
      }
    } catch {
      setError('Please enter a valid deliverable URL (e.g., https://github.com/org/repo/pull/42).');
      return;
    }

    if (deliverableLinks.includes(trimmed)) {
      setDeliverableLinkInput('');
      return;
    }
    if (deliverableLinks.length >= 10) {
      setError('Up to 10 deliverable links can be attached per submission.');
      return;
    }
    setDeliverableLinks((prev) => [...prev, trimmed]);
    setDeliverableLinkInput('');
    setError(null);
  }

  const uploadedFilesCacheRef = useRef<Map<string, UploadedAttachment[]>>(new Map());

  function getFilesCacheKey(milestoneId: string, files: File[]) {
    return `${milestoneId}:${files.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|')}`;
  }

  async function ensureMilestoneFilesUploaded(milestoneId: string): Promise<UploadedAttachment[]> {
    if (evidenceFiles.length === 0) return [];
    const key = getFilesCacheKey(milestoneId, evidenceFiles);
    const cached = uploadedFilesCacheRef.current.get(key);
    if (cached) return cached;
    const uploaded = await uploadContextFiles('MILESTONE', milestoneId, evidenceFiles);
    uploadedFilesCacheRef.current.set(key, uploaded);
    return uploaded;
  }

  function handleSelectEvidenceFiles(e: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (picked.length === 0) return;
    const check = validateUploadSelection([...evidenceFiles, ...picked]);
    if (check.error) {
      setError(check.error);
      return;
    }
    setError(null);
    setEvidenceFiles(check.files);
  }

  async function handleStartMilestone(ms: ExecutionMilestoneRecord) {
    setBusyAction('start');
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ milestone: ExecutionMilestoneRecord }>(
        `/milestones/${ms.id}/start`,
        { method: 'POST' },
      );
      upsertMilestoneInState(res.milestone);
      setNotice('Milestone started and moved to In Progress.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start milestone');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleLogProgress(ms: ExecutionMilestoneRecord) {
    if (workSummary.trim().length < 5) {
      setError('Please enter at least 5 characters summarizing your progress update.');
      return;
    }
    const linksToSend = resolveLinksForSubmission();
    if (linksToSend === null) return;

    setBusyAction('log');
    setError(null);
    setNotice(null);
    try {
      const uploaded = await ensureMilestoneFilesUploaded(ms.id);
      const res = await apiRequest<{ milestone: ExecutionMilestoneRecord }>(
        `/milestones/${ms.id}/logs`,
        {
          method: 'POST',
          body: JSON.stringify({
            summary: workSummary.trim(),
            deliverableLinks: linksToSend,
            attachmentIds: uploaded.map((u) => u.fileId),
            evidenceNotes: evidenceNotes.trim(),
          }),
        },
      );
      upsertMilestoneInState(res.milestone);
      setWorkSummary('');
      setEvidenceNotes('');
      setDeliverableLinks([]);
      setEvidenceFiles([]);
      uploadedFilesCacheRef.current.clear();
      setPreviewVerification(null);
      setNotice('Progress work log recorded and shared on the audit timeline.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add progress log');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleVerifyPreview(ms: ExecutionMilestoneRecord, useSavedSubmission = false) {
    const linksToSend = useSavedSubmission ? [] : resolveLinksForSubmission();
    if (!useSavedSubmission && linksToSend === null) return;

    setBusyAction('verify');
    setError(null);
    setNotice(null);
    try {
      const uploaded = !useSavedSubmission ? await ensureMilestoneFilesUploaded(ms.id) : [];
      const body = useSavedSubmission
        ? {}
        : {
            summary: workSummary.trim(),
            deliverableLinks: linksToSend ?? [],
            attachmentIds: uploaded.map((u) => u.fileId),
            evidenceNotes: evidenceNotes.trim(),
          };
      const res = await apiRequest<{ verification: VerificationReport }>(
        `/milestones/${ms.id}/verify-preview`,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      );
      setPreviewVerification(res.verification);
      setNotice(
        `VerifyLog AI check complete: ${res.verification.score}% (${res.verification.verdict.replace(/_/g, ' ')}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to run AI verification check');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSubmitMilestone(ms: ExecutionMilestoneRecord) {
    if (workSummary.trim().length < 10) {
      setError('Please provide at least 10 characters describing what you completed for verification.');
      return;
    }
    const linksToSend = resolveLinksForSubmission();
    if (linksToSend === null) return;

    setBusyAction('submit');
    setError(null);
    setNotice(null);
    try {
      const uploaded = await ensureMilestoneFilesUploaded(ms.id);
      const res = await apiRequest<{
        milestone: ExecutionMilestoneRecord;
        verification: VerificationReport;
      }>(`/milestones/${ms.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          summary: workSummary.trim(),
          deliverableLinks: linksToSend,
          attachmentIds: uploaded.map((u) => u.fileId),
          evidenceNotes: evidenceNotes.trim(),
        }),
      });
      setPreviewVerification(null);
      upsertMilestoneInState(res.milestone);
      setWorkSummary('');
      setEvidenceNotes('');
      setDeliverableLinks([]);
      setEvidenceFiles([]);
      uploadedFilesCacheRef.current.clear();
      setNotice(
        `Milestone submitted for client approval — AI verification scored ${res.verification.score}%.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit milestone');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleReviewMilestone(
    ms: ExecutionMilestoneRecord,
    action: 'APPROVE' | 'REQUEST_REVISION',
  ) {
    if (action === 'REQUEST_REVISION' && revisionNoteInput.trim().length < 5) {
      setError('Please enter at least 5 characters explaining what needs revision.');
      return;
    }
    setBusyAction(action === 'APPROVE' ? 'approve' : 'revision');
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        milestone: ExecutionMilestoneRecord;
        contractCompleted: boolean;
      }>(`/milestones/${ms.id}/review`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          note:
            action === 'APPROVE'
              ? approvalNoteInput.trim()
              : revisionNoteInput.trim(),
        }),
      });
      upsertMilestoneInState(res.milestone);
      setShowRevisionForm(false);
      setRevisionNoteInput('');
      setApprovalNoteInput('');
      setNotice(
        action === 'APPROVE'
          ? res.contractCompleted
            ? 'Final milestone approved — contract has been marked Completed!'
            : 'Milestone approved and payout authorized.'
          : 'Revision requested — milestone returned to freelancer for updates.',
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit review');
    } finally {
      setBusyAction(null);
    }
  }

  const completionPct =
    summary && summary.totalMilestones > 0
      ? Math.round((summary.approvedCount / summary.totalMilestones) * 100)
      : 0;

  const latestSubmission = selectedMilestone?.submissions.find((s) => s.action === 'SUBMISSION');
  const activeVerificationReport =
    previewVerification ?? toSubmissionReport(latestSubmission);

  const canFreelancerWork =
    !isClient &&
    selectedMilestone !== null &&
    selectedMilestone.contract.status === 'SIGNED_ACTIVE' &&
    !selectedMilestone.contract.hasActiveDispute &&
    (selectedMilestone.status === 'PENDING' || selectedMilestone.status === 'IN_PROGRESS');

  const canClientReview =
    isClient &&
    selectedMilestone !== null &&
    selectedMilestone.contract.status === 'SIGNED_ACTIVE' &&
    !selectedMilestone.contract.hasActiveDispute &&
    selectedMilestone.status === 'SUBMITTED';

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131622] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-sky-400">
            <ClipboardCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">
              Milestones &amp; Verification
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isClient
                ? 'Review submitted proof-of-work logs, check acceptance criteria, and approve milestone payouts.'
                : 'Log progress updates, check acceptance criteria, and submit completed deliverables.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {contractOptions.length > 0 && (
            <select
              value={contractFilter}
              onChange={(e) => setContractFilter(e.target.value)}
              className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-1.5 text-xs font-medium text-slate-300 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Contracts ({contractOptions.length})</option>
              {contractOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.code} · {c.title}
                </option>
              ))}
            </select>
          )}
          {(['ALL', 'PENDING', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                statusFilter === st
                  ? 'border-indigo-500 bg-indigo-600 text-white'
                  : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-indigo-500'
              }`}
            >
              {st === 'ALL' ? `All (${milestones.length})` : st.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Completion Rate</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-xl font-bold text-white tabular-nums">{completionPct}%</span>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {summary?.approvedCount ?? 0}/{summary?.totalMilestones ?? 0} approved
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full rounded-full bg-[#0E1019] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#7367F0] via-[#00CFE8] to-[#28C76F] transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] px-4 py-3.5">
          <div className="text-[11px] text-slate-400">
            {isClient ? 'Approved / Released' : 'Earned / Approved'}
          </div>
          <div className="text-xl font-bold text-[#55E392] mt-1 tabular-nums">
            ${(summary?.approvedValue ?? 0).toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            of ${(summary?.totalValue ?? 0).toLocaleString('en-US')} total scoped
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Awaiting Client Review</div>
          <div className="text-xl font-bold text-[#FFB976] mt-1 tabular-nums">
            {summary?.submittedCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            ${(summary?.pendingReviewValue ?? 0).toLocaleString('en-US')} in review
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] px-4 py-3.5">
          <div className="text-[11px] text-slate-400">Active In Progress</div>
          <div className="text-xl font-bold text-[#4CE4F7] mt-1 tabular-nums">
            {summary?.inProgressCount ?? 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            {summary?.pendingCount ?? 0} pending start
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EA5455]/50 bg-[#EA5455]/10 px-4 py-3 text-xs text-[#FF9B9C] flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#28C76F]/50 bg-[#28C76F]/10 px-4 py-3 text-xs text-[#55E392] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-12 text-center">
          <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mx-auto mb-2" />
          <p className="text-xs text-slate-400">Loading milestones and verification logs...</p>
        </div>
      ) : filteredMilestones.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 text-center space-y-3">
          <Clock className="w-9 h-9 text-[#00CFE8] mx-auto" />
          <h3 className="text-sm font-bold text-white">No Milestones Match Your View</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {milestones.length === 0
              ? 'Milestones appear here automatically once contracts are generated and dual-signed.'
              : 'Clear search or status filters to view your scoped contract milestones.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Milestone Queue */}
          <div className="lg:col-span-5 space-y-2.5 max-h-[780px] overflow-y-auto pr-1">
            {filteredMilestones.map((ms) => {
              const active = selectedMilestone?.id === ms.id;
              return (
                <button
                  key={ms.id}
                  type="button"
                  onClick={() => handleSelectMilestone(ms.id)}
                  className={`w-full text-left rounded-2xl border p-4 transition cursor-pointer ${
                    active
                      ? 'border-indigo-500 bg-[#2A2F4D] shadow-lg shadow-[#7367F0]/15'
                      : 'border-white/[0.08] bg-[#131622] hover:border-[#515987]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10.5px] font-semibold text-[#4CE4F7]">
                          {ms.contract.contractCode} · M{ms.orderIndex}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${STATUS_BADGE[ms.status]}`}
                        >
                          {ms.status.replace(/_/g, ' ')}
                        </span>
                        {ms.latestAiScore !== null && ms.latestAiVerdict && (
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${VERDICT_BADGE[ms.latestAiVerdict]}`}
                          >
                            AI {ms.latestAiScore}%
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-bold text-white mt-1.5 truncate">{ms.title}</h4>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                        {ms.contract.counterpartyName} · {ms.estimatedDuration}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold text-[#55E392] tabular-nums">
                        {ms.contract.currency} {ms.amount.toLocaleString('en-US')}
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {ms.submissions.length} log{ms.submissions.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  </div>

                  {ms.revisionNote && ms.status === 'IN_PROGRESS' && (
                    <div className="mt-2.5 rounded-lg border border-[#FF9F43]/40 bg-[#FF9F43]/10 px-2.5 py-1.5 text-[10.5px] text-[#FFB976] line-clamp-2">
                      Revision note: {ms.revisionNote}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Column: Active Milestone Execution & Verification Workspace */}
          {selectedMilestone && (
            <div className="lg:col-span-7 space-y-4">
              {/* Overview & Execution Stepper */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-[#4CE4F7]">
                        {selectedMilestone.contract.contractCode} · Milestone{' '}
                        {selectedMilestone.orderIndex}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${STATUS_BADGE[selectedMilestone.status]}`}
                      >
                        {selectedMilestone.status.replace(/_/g, ' ')}
                      </span>
                      <span className="rounded-full border border-white/[0.08] bg-[#0E1019] px-2.5 py-0.5 text-[10.5px] text-slate-300">
                        Contract: {selectedMilestone.contract.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-white mt-1.5">
                      {selectedMilestone.title}
                    </h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      {selectedMilestone.description}
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-lg font-bold text-[#55E392] tabular-nums">
                      {selectedMilestone.contract.currency}{' '}
                      {selectedMilestone.amount.toLocaleString('en-US')}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Est. {selectedMilestone.estimatedDuration}
                    </div>
                  </div>
                </div>

                {selectedMilestone.contract.hasActiveDispute && (
                  <div className="rounded-xl border border-[#EA5455]/45 bg-[#EA5455]/10 px-4 py-3 text-xs text-[#FCA5A5] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Milestone work logs, submissions, and approvals are paused while dispute{' '}
                      <strong>
                        {selectedMilestone.contract.activeDisputeTitle
                          ? `"${selectedMilestone.contract.activeDisputeTitle}"`
                          : 'mediation'}
                      </strong>{' '}
                      is open. Resolve it in the Disputes workspace.
                    </span>
                  </div>
                )}

                {/* 4-Stage Execution Stepper */}
                <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3">
                  <div className="grid grid-cols-4 gap-2">
                    {EXECUTION_STAGES.map((stage, idx) => {
                      const currentIdx = getStageIndex(selectedMilestone.status);
                      const reached = idx <= currentIdx;
                      const isCurrent = idx === currentIdx;
                      return (
                        <div key={stage.key} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full transition-all ${
                              reached
                                ? isCurrent && selectedMilestone.status !== 'APPROVED'
                                  ? 'bg-[#00CFE8]'
                                  : 'bg-[#28C76F]'
                                : 'bg-[#2C314E]'
                            }`}
                          />
                          <div
                            className={`text-[10.5px] font-semibold ${
                              isCurrent
                                ? 'text-white'
                                : reached
                                  ? 'text-[#55E392]'
                                  : 'text-[#777D9E]'
                            }`}
                          >
                            {stage.label}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Revision Note Alert */}
                {selectedMilestone.revisionNote && (
                  <div className="rounded-xl border border-[#FF9F43]/45 bg-[#FF9F43]/10 p-3.5 text-xs text-[#FFB976] space-y-1">
                    <div className="font-semibold flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5" />
                      Client Revision Feedback
                    </div>
                    <p className="text-[#FFE0B5] leading-relaxed">
                      {selectedMilestone.revisionNote}
                    </p>
                  </div>
                )}

                {/* Quick Links */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/[0.08]">
                  <div className="text-[11px] text-slate-400">
                    Counterparty: <span className="text-white font-medium">{selectedMilestone.contract.counterpartyName}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenContract(selectedMilestone.contractId)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 cursor-pointer"
                    >
                      <FileSignature className="w-3.5 h-3.5" />
                      View Contract
                    </button>
                    {selectedMilestone.contract.conversationId && onOpenChat && (
                      <button
                        type="button"
                        onClick={() => onOpenChat(selectedMilestone.contract.conversationId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E1019] hover:border-[#00CFE8] px-2.5 py-1.5 text-[11px] font-semibold text-[#4CE4F7] cursor-pointer"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        Project Chat
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Deliverables & Acceptance Criteria */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 grid sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Scoped Deliverables
                  </div>
                  {selectedMilestone.deliverables.length === 0 ? (
                    <p className="text-xs text-slate-400">Standard milestone deliverables apply.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedMilestone.deliverables.map((d, idx) => (
                        <li
                          key={`${d}-${idx}`}
                          className="rounded-lg bg-[#0E1019] border border-white/[0.08] px-3 py-2 text-xs text-slate-300"
                        >
                          {d}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Acceptance Criteria
                  </div>
                  {selectedMilestone.acceptanceCriteria.length === 0 ? (
                    <p className="text-xs text-slate-400">No separate criteria listed.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selectedMilestone.acceptanceCriteria.map((criterion, idx) => (
                        <li
                          key={`${criterion}-${idx}`}
                          className="rounded-lg bg-[#0E1019] border border-white/[0.08] px-3 py-2 text-xs text-slate-300"
                        >
                          {criterion}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Contract Not Active Notice */}
              {selectedMilestone.contract.status !== 'SIGNED_ACTIVE' &&
                selectedMilestone.status !== 'APPROVED' && (
                  <div className="rounded-2xl border border-white/[0.08] bg-[#1F233A] p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-300">
                      {selectedMilestone.contract.status === 'COMPLETED'
                        ? 'This contract is complete and all milestones have been approved.'
                        : selectedMilestone.contract.status === 'CANCELLED'
                          ? 'This contract has been cancelled. Remaining milestones are closed.'
                          : 'Execution and submissions unlock once both Client and Freelancer sign the contract.'}
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenContract(selectedMilestone.contractId)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                    >
                      Open Contract
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

              {/* Freelancer Action Composer */}
              {canFreelancerWork && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-[#00CFE8]" />
                        Work Log & Proof-of-Work Submission
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Log incremental milestones or run VerifyLog AI Pre-Check before submitting to the client.
                      </p>
                    </div>
                    {selectedMilestone.status === 'PENDING' && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleStartMilestone(selectedMilestone)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#00CFE8]/15 border border-[#00CFE8]/45 hover:bg-[#00CFE8]/25 px-3 py-1.5 text-xs font-semibold text-[#4CE4F7] cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === 'start' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5" />
                        )}
                        Start Milestone
                      </button>
                    )}
                  </div>

                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Work Completed Summary *
                      </label>
                      <textarea
                        rows={3}
                        value={workSummary}
                        onChange={(e) => setWorkSummary(e.target.value)}
                        placeholder="Describe implemented modules, features completed, endpoints wired, and verification steps..."
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5 text-xs text-white placeholder-[#6D7394] focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Deliverable Links (PRs, Staging URL, Figma, Loom, Docs)
                      </label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="url"
                            value={deliverableLinkInput}
                            onChange={(e) => setDeliverableLinkInput(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddLink();
                              }
                            }}
                            placeholder="https://github.com/org/repo/pull/12"
                            className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] pl-8 pr-3 py-2 text-xs text-white placeholder-[#6D7394] focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={handleAddLink}
                          className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#1F233A] hover:border-indigo-500 px-3 py-2 text-xs font-semibold text-indigo-200 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Link
                        </button>
                      </div>

                      {deliverableLinks.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {deliverableLinks.map((link) => (
                            <span
                              key={link}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2.5 py-1 text-[11px] text-[#4CE4F7]"
                            >
                              <span className="max-w-[240px] truncate">{link}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setDeliverableLinks((prev) => prev.filter((l) => l !== link))
                                }
                                className="text-slate-400 hover:text-[#FF9B9C] cursor-pointer"
                                aria-label="Remove deliverable link"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Deliverable Files &amp; Screenshots (Optional, up to 5 files · 10MB each)
                      </label>
                      <input
                        ref={evidenceFileInputRef}
                        type="file"
                        multiple
                        accept="image/*,.pdf,.txt,.csv,.md,.json,.zip,.doc,.docx,.xlsx,.pptx"
                        onChange={handleSelectEvidenceFiles}
                        className="hidden"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => evidenceFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#1F233A] hover:border-indigo-500 px-3 py-2 text-xs font-semibold text-indigo-200 cursor-pointer"
                        >
                          <Paperclip className="w-3.5 h-3.5" />
                          Attach Evidence Files
                        </button>
                        <span className="text-[11px] text-slate-400">
                          Screenshots, PDFs, test reports, or ZIP archives
                        </span>
                      </div>
                      <div className="mt-2">
                        <PendingFilesStrip
                          files={evidenceFiles}
                          onRemove={(idx) =>
                            setEvidenceFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        Test Results & Technical Evidence (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={evidenceNotes}
                        onChange={(e) => setEvidenceNotes(e.target.value)}
                        placeholder="Unit/E2E test results, API verification output, deployment notes, or acceptance checklist confirmation..."
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2 text-xs text-white placeholder-[#6D7394] focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleLogProgress(selectedMilestone)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-[#00CFE8] px-3.5 py-2 text-xs font-semibold text-slate-300 cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'log' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      Log Progress
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleVerifyPreview(selectedMilestone, false)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-500/55 bg-indigo-600/15 hover:bg-indigo-600/25 px-3.5 py-2 text-xs font-semibold text-indigo-200 cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'verify' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Bot className="w-3.5 h-3.5" />
                      )}
                      AI Pre-Check
                    </button>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleSubmitMilestone(selectedMilestone)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7367F0] to-[#00CFE8] hover:opacity-95 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#7367F0]/25 cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'submit' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      Submit for Verification & Review
                    </button>
                  </div>
                </div>
              )}

              {/* Client Review Panel */}
              {canClientReview && latestSubmission && (
                <div className="rounded-2xl border border-[#FF9F43]/45 bg-[#131622] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-[#FFB976]" />
                        Client Deliverable Review
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Submitted {formatDateTime(selectedMilestone.submittedAt)} · Verify proof against criteria before releasing payout.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => handleVerifyPreview(selectedMilestone, true)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/50 bg-indigo-600/15 hover:bg-indigo-600/25 px-3 py-1.5 text-[11px] font-semibold text-indigo-200 cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'verify' ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Bot className="w-3 h-3" />
                      )}
                      Re-Run AI Audit
                    </button>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3.5 space-y-2.5">
                    <div className="text-xs text-slate-300 leading-relaxed">
                      {latestSubmission.summary}
                    </div>
                    {latestSubmission.evidenceNotes && (
                      <div className="text-[11px] text-slate-300 border-t border-[#2A2F49] pt-2">
                        <span className="font-semibold text-slate-400">Evidence Notes: </span>
                        {latestSubmission.evidenceNotes}
                      </div>
                    )}
                    {latestSubmission.deliverableLinks.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {latestSubmission.deliverableLinks.map((url) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#00CFE8]/40 bg-[#00CFE8]/10 hover:bg-[#00CFE8]/20 px-2.5 py-1 text-[11px] font-medium text-[#4CE4F7]"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span className="max-w-[260px] truncate">{url}</span>
                          </a>
                        ))}
                      </div>
                    )}
                    <AttachmentList attachments={latestSubmission.attachments} />
                  </div>

                  <div className="space-y-3">
                    <input
                      type="text"
                      value={approvalNoteInput}
                      onChange={(e) => setApprovalNoteInput(e.target.value)}
                      placeholder="Optional approval note for the audit record..."
                      className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2 text-xs text-white placeholder-[#6D7394] focus:outline-none focus:border-[#28C76F]"
                    />

                    {showRevisionForm && (
                      <div className="space-y-2 rounded-xl border border-[#FF9F43]/40 bg-[#0E1019] p-3">
                        <label className="block text-[11px] font-semibold text-[#FFB976]">
                          Revision Instructions *
                        </label>
                        <textarea
                          rows={2}
                          value={revisionNoteInput}
                          onChange={(e) => setRevisionNoteInput(e.target.value)}
                          placeholder="Specify which acceptance criterion needs fixes or additional proof..."
                          className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white placeholder-[#6D7394] focus:outline-none focus:border-[#FF9F43]"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2.5">
                      {!showRevisionForm ? (
                        <button
                          type="button"
                          onClick={() => setShowRevisionForm(true)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF9F43]/50 bg-[#FF9F43]/10 hover:bg-[#FF9F43]/20 px-3.5 py-2 text-xs font-semibold text-[#FFB976] cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Request Revision
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setShowRevisionForm(false)}
                            className="rounded-xl border border-white/[0.08] px-3 py-2 text-xs font-semibold text-slate-300 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() =>
                              handleReviewMilestone(selectedMilestone, 'REQUEST_REVISION')
                            }
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF9F43] hover:bg-[#EA8E32] px-3.5 py-2 text-xs font-semibold text-[#141624] cursor-pointer disabled:opacity-50"
                          >
                            {busyAction === 'revision' && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            Send Revision Request
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => handleReviewMilestone(selectedMilestone, 'APPROVE')}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#28C76F] hover:bg-[#22B363] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#28C76F]/25 cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === 'approve' ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        )}
                        Approve & Release Milestone
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* VerifyLog AI Verification Report Card */}
              {activeVerificationReport && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center">
                        <Bot className="w-4 h-4 text-[#B8B2FF]" />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-white">
                          VerifyLog AI Verification Report
                        </h4>
                        <div className="text-[10.5px] text-slate-400">
                          {previewVerification ? 'Live Check Preview' : 'Latest Submission Audit'} · Engine:{' '}
                          <span className="font-mono text-slate-300">
                            {activeVerificationReport.aiProvider}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold text-white tabular-nums">
                        {activeVerificationReport.score}%
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${VERDICT_BADGE[activeVerificationReport.verdict]}`}
                      >
                        {activeVerificationReport.verdict.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">
                    {activeVerificationReport.summary}
                  </p>

                  {activeVerificationReport.checklist.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Criteria Verification Checklist
                      </div>
                      <div className="space-y-1.5">
                        {activeVerificationReport.checklist.map((item, idx) => (
                          <div
                            key={`${item.criterion}-${idx}`}
                            className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3 flex items-start gap-2.5"
                          >
                            {item.met ? (
                              <CheckCircle2 className="w-4 h-4 text-[#55E392] shrink-0 mt-0.5" />
                            ) : (
                              <AlertTriangle className="w-4 h-4 text-[#FFB976] shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-white">
                                {item.criterion}
                              </div>
                              <div className="text-[11px] text-slate-400 mt-0.5">
                                {item.evidence}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {(activeVerificationReport.strengths.length > 0 ||
                    activeVerificationReport.gaps.length > 0) && (
                    <div className="grid sm:grid-cols-2 gap-3 pt-1">
                      {activeVerificationReport.strengths.length > 0 && (
                        <div className="rounded-xl border border-[#28C76F]/30 bg-[#28C76F]/5 p-3 space-y-1">
                          <div className="text-[11px] font-semibold text-[#55E392]">
                            Verified Strengths
                          </div>
                          {activeVerificationReport.strengths.map((s, idx) => (
                            <div key={`${s}-${idx}`} className="text-[11px] text-[#D8F8E7]">
                              • {s}
                            </div>
                          ))}
                        </div>
                      )}
                      {activeVerificationReport.gaps.length > 0 && (
                        <div className="rounded-xl border border-[#FF9F43]/30 bg-[#FF9F43]/5 p-3 space-y-1">
                          <div className="text-[11px] font-semibold text-[#FFB976]">
                            Remaining Gaps / Recommendations
                          </div>
                          {activeVerificationReport.gaps.map((g, idx) => (
                            <div key={`${g}-${idx}`} className="text-[11px] text-[#FFE0B5]">
                              • {g}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Audit & Submission History */}
              <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-3">
                <h4 className="text-sm font-bold text-white">
                  Work Log & Verification Audit Trail ({selectedMilestone.submissions.length})
                </h4>
                {selectedMilestone.submissions.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No work logs or submissions recorded yet for this milestone.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedMilestone.submissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3.5 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[11px] font-semibold text-indigo-200">
                              {ACTION_LABEL[sub.action]}
                            </span>
                            <span className="text-[10.5px] text-slate-400">
                              by {sub.authorName}
                            </span>
                            {sub.aiVerificationScore !== null && sub.aiVerdict && (
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${VERDICT_BADGE[sub.aiVerdict]}`}
                              >
                                AI {sub.aiVerificationScore}% · {sub.aiVerdict.replace(/_/g, ' ')}
                              </span>
                            )}
                          </div>
                          <span className="text-[10.5px] text-slate-400">
                            {formatDateTime(sub.createdAt)}
                          </span>
                        </div>

                        <p className="text-xs text-slate-300 leading-relaxed">{sub.summary}</p>

                        {sub.evidenceNotes && (
                          <p className="text-[11px] text-slate-400">{sub.evidenceNotes}</p>
                        )}

                        {sub.deliverableLinks.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {sub.deliverableLinks.map((url) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-[#4CE4F7] hover:underline"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span className="max-w-[260px] truncate">{url}</span>
                              </a>
                            ))}
                          </div>
                        )}

                        <AttachmentList attachments={sub.attachments} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
