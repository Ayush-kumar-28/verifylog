import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Gavel,
  Loader2,
  Paperclip,
  Plus,
  Scale,
  ShieldAlert,
  Sparkles,
  Undo2,
  XCircle,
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
import type { ContractRecord } from '../types/contract';
import type {
  ContractDisputeRecord,
  DisputeProposalAction,
  DisputeReason,
  DisputesListResponse,
  DisputeStatus,
} from '../types/dispute';

interface DisputesWorkspaceProps {
  role: RoleType;
  searchQuery?: string;
  initialContractId?: string | null;
  onOpenContract: (contractId: string) => void;
  onDashboardRefresh?: () => void;
}

const DISPUTE_STATUS_BADGE: Record<DisputeStatus, { label: string; className: string }> = {
  OPEN: {
    label: 'Open Dispute',
    className: 'bg-[#EA5455]/15 text-[#FCA5A5] border-[#EA5455]/45',
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    className: 'bg-[#FF9F43]/15 text-[#FFB976] border-[#FF9F43]/45',
  },
  PROPOSAL_PENDING: {
    label: 'Proposal Pending',
    className: 'bg-[#00CFE8]/15 text-[#4CE4F7] border-[#00CFE8]/45',
  },
  RESOLVED_REFUND: {
    label: 'Resolved · Refunded',
    className: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/45',
  },
  RESOLVED_SPLIT: {
    label: 'Resolved · Split',
    className: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/45',
  },
  RESOLVED_RESUME: {
    label: 'Resolved · Resumed',
    className: 'bg-indigo-600/20 text-indigo-200 border-indigo-500/45',
  },
  WITHDRAWN: {
    label: 'Withdrawn',
    className: 'bg-[#353A5B]/50 text-slate-300 border-white/[0.08]',
  },
};

const REASON_OPTIONS: Array<{ value: DisputeReason; label: string }> = [
  { value: 'MUTUAL_CANCELLATION', label: 'Mutual Cancellation Request' },
  { value: 'SCOPE_MISMATCH', label: 'Scope or Requirements Mismatch' },
  { value: 'QUALITY_ISSUE', label: 'Deliverable Quality Issue' },
  { value: 'MISSED_DEADLINE', label: 'Missed Milestone Deadline' },
  { value: 'UNRESPONSIVE', label: 'Counterparty Unresponsive' },
  { value: 'OTHER', label: 'Other Contract Issue' },
];

const OUTCOME_LABELS: Record<DisputeProposalAction, string> = {
  FULL_REFUND: 'Full Escrow Refund & Cancel Contract',
  PARTIAL_SPLIT: 'Partial Escrow Split & Close Contract',
  RESUME_WORK: 'Resume Active Work (Keep Escrow Held)',
  MUTUAL_CANCEL: 'Mutual Cancellation & Refund Held Balance',
};

function isActiveDisputeStatus(status: DisputeStatus): boolean {
  return status === 'OPEN' || status === 'UNDER_REVIEW' || status === 'PROPOSAL_PENDING';
}

export function DisputesWorkspace({
  role,
  searchQuery = '',
  initialContractId = null,
  onOpenContract,
  onDashboardRefresh,
}: DisputesWorkspaceProps) {
  const [disputes, setDisputes] = useState<ContractDisputeRecord[]>([]);
  const [summary, setSummary] = useState<DisputesListResponse['summary']>({
    total: 0,
    openCount: 0,
    resolvedCount: 0,
  });
  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'ALL' | 'ACTIVE' | 'RESOLVED'>('ALL');
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New dispute form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [formContractId, setFormContractId] = useState<string>(initialContractId ?? '');
  const [formMilestoneId, setFormMilestoneId] = useState<string>('');
  const [formReason, setFormReason] = useState<DisputeReason>('MUTUAL_CANCELLATION');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formEvidenceNotes, setFormEvidenceNotes] = useState('');
  const [formEvidenceFiles, setFormEvidenceFiles] = useState<File[]>([]);
  const uploadedCreateCacheRef = useRef<Map<string, UploadedAttachment[]>>(new Map());
  const createEvidenceInputRef = useRef<HTMLInputElement>(null);
  const appendEvidenceInputRef = useRef<HTMLInputElement>(null);

  // Proposal form
  const [proposalOutcome, setProposalOutcome] = useState<DisputeProposalAction>('FULL_REFUND');
  const [proposalRefundAmount, setProposalRefundAmount] = useState<string>('0');
  const [proposalNote, setProposalNote] = useState('');
  const [responseNote, setResponseNote] = useState('');

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [disputeRes, contractRes] = await Promise.all([
        apiRequest<DisputesListResponse>('/disputes'),
        apiRequest<{ contracts: ContractRecord[] }>('/contracts'),
      ]);
      setDisputes(disputeRes.disputes ?? []);
      setSummary(disputeRes.summary ?? { total: 0, openCount: 0, resolvedCount: 0 });
      setContracts(contractRes.contracts ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load disputes workspace');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    if (!initialContractId || loading) return;
    const existingDispute = disputes.find(
      (d) => d.contract.id === initialContractId && isActiveDisputeStatus(d.status),
    );
    if (existingDispute) {
      setSelectedId(existingDispute.id);
      setShowCreateForm(false);
    } else {
      setFormContractId(initialContractId);
      setShowCreateForm(true);
    }
  }, [initialContractId, disputes, loading]);

  useEffect(() => {
    const ws = createChatWebSocket({
      onEvent: (event) => {
        if (
          event.type === 'dispute_updated' ||
          event.type === 'contract_updated' ||
          event.type === 'escrow_updated'
        ) {
          void loadData(true);
          onDashboardRefresh?.();
        }
      },
    });
    return () => ws.close();
  }, [loadData, onDashboardRefresh]);

  const disputableContracts = useMemo(
    () =>
      contracts.filter(
        (c) => c.status === 'SIGNED_ACTIVE' && !c.activeDispute && (c.permissions?.canDispute ?? true),
      ),
    [contracts],
  );

  useEffect(() => {
    if (disputableContracts.length === 0) {
      if (formContractId) setFormContractId('');
      return;
    }
    if (!formContractId || !disputableContracts.some((c) => c.id === formContractId)) {
      setFormContractId(disputableContracts[0].id);
      setFormMilestoneId('');
    }
  }, [formContractId, disputableContracts]);

  const selectedFormContract = useMemo(
    () => disputableContracts.find((c) => c.id === formContractId) ?? null,
    [disputableContracts, formContractId],
  );

  const q = searchQuery.trim().toLowerCase();
  const filteredDisputes = useMemo(() => {
    return disputes.filter((d) => {
      if (filterTab === 'ACTIVE' && !isActiveDisputeStatus(d.status)) return false;
      if (filterTab === 'RESOLVED' && isActiveDisputeStatus(d.status)) return false;
      if (!q) return true;
      return (
        d.title.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.contract.title.toLowerCase().includes(q) ||
        d.contract.contractCode.toLowerCase().includes(q)
      );
    });
  }, [disputes, filterTab, q]);

  const activeDispute = useMemo(() => {
    if (selectedId) {
      const match = filteredDisputes.find((d) => d.id === selectedId);
      if (match) return match;
    }
    return filteredDisputes[0] ?? null;
  }, [filteredDisputes, selectedId]);

  useEffect(() => {
    if (!activeDispute) return;
    const held = activeDispute.remainingHeldEscrow;
    const suggestedOutcome = activeDispute.aiRecommendedOutcome ?? 'FULL_REFUND';
    setProposalOutcome(suggestedOutcome);
    if (suggestedOutcome === 'RESUME_WORK') {
      setProposalRefundAmount('0');
    } else if (suggestedOutcome === 'PARTIAL_SPLIT' && held >= 2) {
      const suggested =
        typeof activeDispute.aiSuggestedRefundAmount === 'number' &&
        activeDispute.aiSuggestedRefundAmount >= 1 &&
        activeDispute.aiSuggestedRefundAmount < held
          ? activeDispute.aiSuggestedRefundAmount
          : Math.round(held / 2);
      setProposalRefundAmount(String(suggested));
    } else {
      setProposalRefundAmount(String(held));
    }
    setProposalNote('');
    setResponseNote('');
  }, [activeDispute?.id]);

  async function handleOpenDispute() {
    if (!formContractId) {
      setError('Select an active contract to file a dispute.');
      return;
    }
    if (formTitle.trim().length < 4) {
      setError('Please enter a dispute title of at least 4 characters.');
      return;
    }
    if (formDescription.trim().length < 12) {
      setError('Please describe the dispute issue in at least 12 characters.');
      return;
    }
    setActing(true);
    setError(null);
    setNotice(null);
    try {
      let uploaded: UploadedAttachment[] = [];
      if (formEvidenceFiles.length > 0) {
        const cacheKey = `${formContractId}:${formEvidenceFiles.map((f) => `${f.name}:${f.size}:${f.lastModified}`).join('|')}`;
        const cached = uploadedCreateCacheRef.current.get(cacheKey);
        if (cached) {
          uploaded = cached;
        } else {
          uploaded = await uploadContextFiles('DISPUTE', formContractId, formEvidenceFiles);
          uploadedCreateCacheRef.current.set(cacheKey, uploaded);
        }
      }
      const res = await apiRequest<{ dispute: ContractDisputeRecord }>('/disputes', {
        method: 'POST',
        body: JSON.stringify({
          contractId: formContractId,
          milestoneId: formMilestoneId || null,
          reason: formReason,
          title: formTitle.trim(),
          description: formDescription.trim(),
          evidenceNotes: formEvidenceNotes.trim() || null,
          attachmentIds: uploaded.map((u) => u.fileId),
        }),
      });
      setSelectedId(res.dispute.id);
      setShowCreateForm(false);
      setFormTitle('');
      setFormDescription('');
      setFormEvidenceNotes('');
      setFormEvidenceFiles([]);
      uploadedCreateCacheRef.current.clear();
      setFormMilestoneId('');
      setNotice('Dispute opened and AI mediation assessment generated.');
      await loadData(true);
      onDashboardRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to open dispute');
    } finally {
      setActing(false);
    }
  }

  async function handleAppendDisputeEvidence(e: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!activeDispute || picked.length === 0) return;

    const check = validateUploadSelection(picked);
    if (check.error) {
      setError(check.error);
      return;
    }

    setActing(true);
    setError(null);
    setNotice(null);
    try {
      const uploaded = await uploadContextFiles('DISPUTE', activeDispute.id, check.files);
      const res = await apiRequest<{ dispute: ContractDisputeRecord }>(
        `/disputes/${activeDispute.id}/evidence`,
        {
          method: 'POST',
          body: JSON.stringify({ attachmentIds: uploaded.map((u) => u.fileId) }),
        },
      );
      setDisputes((prev) => prev.map((d) => (d.id === res.dispute.id ? res.dispute : d)));
      setNotice(`${uploaded.length} evidence file(s) attached to dispute.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload dispute evidence');
    } finally {
      setActing(false);
    }
  }

  async function handleSubmitProposal() {
    if (!activeDispute) return;
    setActing(true);
    setError(null);
    setNotice(null);
    try {
      const parsedRefund = Number(proposalRefundAmount || 0);
      await apiRequest(`/disputes/${activeDispute.id}/propose`, {
        method: 'POST',
        body: JSON.stringify({
          outcome: proposalOutcome,
          ...(proposalOutcome === 'PARTIAL_SPLIT' ? { refundAmount: Math.round(parsedRefund) } : {}),
          note: proposalNote.trim() || null,
        }),
      });
      setProposalNote('');
      setNotice('Settlement proposal sent to counterparty for approval.');
      await loadData(true);
      onDashboardRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit settlement proposal');
    } finally {
      setActing(false);
    }
  }

  async function handleRespondProposal(decision: 'ACCEPT' | 'REJECT') {
    if (!activeDispute) return;
    setActing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{ dispute: ContractDisputeRecord }>(
        `/disputes/${activeDispute.id}/respond`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision,
            note: responseNote.trim() || null,
          }),
        },
      );
      setResponseNote('');
      setNotice(
        decision === 'ACCEPT'
          ? `Settlement accepted (${res.dispute.status.replace(/_/g, ' ')}). Ledger & contract updated.`
          : 'Settlement proposal declined. Dispute remains under review.',
      );
      await loadData(true);
      onDashboardRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to respond to proposal');
    } finally {
      setActing(false);
    }
  }

  async function handleWithdrawDispute() {
    if (!activeDispute) return;
    setActing(true);
    setError(null);
    setNotice(null);
    try {
      await apiRequest(`/disputes/${activeDispute.id}/withdraw`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setNotice('Dispute withdrawn. Contract milestones are unlocked.');
      await loadData(true);
      onDashboardRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to withdraw dispute');
    } finally {
      setActing(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-[#FF9F43]/15 border border-[#FF9F43]/40 flex items-center justify-center">
            <Scale className="w-5 h-5 text-[#FFB976]" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">
              Disputes, Cancellations &amp; Escrow Mediation
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {role === 'CLIENT'
                ? 'Resolve delivery disagreements, split held escrow fairly, or cancel active contracts with verified audit trails.'
                : 'Respond to client claims, propose milestone splits, and protect verified earnings with AI mediation.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {showCreateForm ? 'Close Dispute Form' : 'File Dispute / Mutual Cancel'}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-4">
          <div className="text-[11px] text-slate-400">Open / Active Disputes</div>
          <div className="text-xl font-bold text-[#FFB976] mt-1 tabular-nums">
            {summary.openCount}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-4">
          <div className="text-[11px] text-slate-400">Resolved / Settled</div>
          <div className="text-xl font-bold text-[#55E392] mt-1 tabular-nums">
            {summary.resolvedCount}
          </div>
        </div>
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-4">
          <div className="text-[11px] text-slate-400">Total Cases Logged</div>
          <div className="text-xl font-bold text-white mt-1 tabular-nums">{summary.total}</div>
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

      {/* Open Dispute Form */}
      {showCreateForm && (
        <div className="rounded-2xl border border-[#FF9F43]/40 bg-[#0E1019] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#FFB976]" />
              <h3 className="text-sm font-bold text-white">
                Open Contract Dispute or Mutual Cancellation
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Opening a dispute pauses milestone approvals &amp; payouts until settled
            </span>
          </div>

          {disputableContracts.length === 0 ? (
            <p className="text-xs text-slate-400">
              No active contracts are eligible for a new dispute right now (contracts must be
              Signed &amp; Active without an existing open dispute).
            </p>
          ) : (
            <div className="grid md:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">Active Contract</span>
                <select
                  value={formContractId}
                  onChange={(e) => {
                    setFormContractId(e.target.value);
                    setFormMilestoneId('');
                  }}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                >
                  {disputableContracts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.contractCode} · {c.title} ({c.currency}{' '}
                      {c.totalAmount.toLocaleString('en-US')})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">
                  Specific Milestone (Optional)
                </span>
                <select
                  value={formMilestoneId}
                  onChange={(e) => setFormMilestoneId(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                >
                  <option value="">Entire Contract / General Escrow</option>
                  {(selectedFormContract?.milestones ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      Milestone {m.orderIndex}: {m.title} ({m.status})
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">Dispute Reason</span>
                <select
                  value={formReason}
                  onChange={(e) => setFormReason(e.target.value as DisputeReason)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                >
                  {REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1">
                <span className="text-[11px] font-semibold text-slate-300">Case Title</span>
                <input
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g. Mutual scope closeout or missed API milestone deadline"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="space-y-1 md:col-span-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  Detailed Description (min 12 chars)
                </span>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Describe what happened, agreed expectations, and your desired resolution..."
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <label className="space-y-1 md:col-span-2">
                <span className="text-[11px] font-semibold text-slate-300">
                  Evidence / Supporting Notes (Optional)
                </span>
                <input
                  type="text"
                  value={formEvidenceNotes}
                  onChange={(e) => setFormEvidenceNotes(e.target.value)}
                  placeholder="PR links, chat date references, or handover notes..."
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                />
              </label>

              <div className="md:col-span-2 space-y-2">
                <span className="block text-[11px] font-semibold text-slate-300">
                  Evidence Files (Screenshots, PDFs, Logs · max 5 files)
                </span>
                <input
                  ref={createEvidenceInputRef}
                  type="file"
                  multiple
                  accept="image/*,.pdf,.txt,.csv,.md,.json,.zip,.doc,.docx,.xlsx,.pptx"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (picked.length === 0) return;
                    const check = validateUploadSelection([...formEvidenceFiles, ...picked]);
                    if (check.error) {
                      setError(check.error);
                      return;
                    }
                    setError(null);
                    setFormEvidenceFiles(check.files);
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => createEvidenceInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#141728] hover:border-indigo-500 px-3 py-2 text-xs font-semibold text-indigo-200 cursor-pointer"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  Attach Evidence Files
                </button>
                <PendingFilesStrip
                  files={formEvidenceFiles}
                  onRemove={(idx) =>
                    setFormEvidenceFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                />
              </div>

              <div className="md:col-span-2 flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="rounded-xl px-3.5 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={acting}
                  onClick={() => void handleOpenDispute()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF9F43] hover:bg-[#F08E32] disabled:opacity-50 px-4 py-2 text-xs font-bold text-[#1A1205] cursor-pointer"
                >
                  {acting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Gavel className="w-3.5 h-3.5" />
                  )}
                  Submit Dispute for AI Mediation
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-12 text-center">
          <Loader2 className="w-7 h-7 text-indigo-400 animate-spin mx-auto mb-2" />
          <p className="text-xs text-slate-400">Loading dispute cases and escrow mediation...</p>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Left Case List */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1019] p-1">
              {(['ALL', 'ACTIVE', 'RESOLVED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilterTab(tab)}
                  className={`flex-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    filterTab === tab
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'ACTIVE' ? 'Open / Active' : 'Settled'}
                </button>
              ))}
            </div>

            {filteredDisputes.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-8 text-center">
                <Scale className="w-8 h-8 text-indigo-400 mx-auto mb-2 opacity-80" />
                <div className="text-sm font-semibold text-white">No Disputes Logged</div>
                <p className="text-xs text-slate-400 mt-1">
                  All contracts are running smoothly, or file a case above when mediation is needed.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredDisputes.map((d) => {
                  const badge = DISPUTE_STATUS_BADGE[d.status];
                  const selected = activeDispute?.id === d.id;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedId(d.id)}
                      className={`w-full text-left rounded-2xl border p-4 transition cursor-pointer ${
                        selected
                          ? 'border-indigo-500 bg-[#272B45]'
                          : 'border-white/[0.08] bg-[#131622] hover:border-[#4D5380]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-[11px] text-[#4CE4F7]">
                          {d.contract.contractCode}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </div>
                      <div className="text-xs font-bold text-white mt-1.5">{d.title}</div>
                      <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">
                        {d.contract.title} · Held: {d.contract.currency}{' '}
                        {d.remainingHeldEscrow.toLocaleString('en-US')}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Case Detail */}
          <div className="lg:col-span-7">
            {!activeDispute ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 text-center text-xs text-slate-400">
                Select a dispute case to inspect AI mediation analysis and propose or accept a
                settlement.
              </div>
            ) : (
              <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] text-[#4CE4F7]">
                        {activeDispute.contract.contractCode}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                          DISPUTE_STATUS_BADGE[activeDispute.status].className
                        }`}
                      >
                        {DISPUTE_STATUS_BADGE[activeDispute.status].label}
                      </span>
                      <span className="rounded-full border border-white/[0.08] bg-[#0E1019] px-2.5 py-0.5 text-[10px] text-slate-300">
                        {activeDispute.reason.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-white mt-1.5">{activeDispute.title}</h3>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Opened by {activeDispute.openedByName ?? activeDispute.openedByRole} (
                      {activeDispute.openedByRole}) ·{' '}
                      {new Date(activeDispute.createdAt).toLocaleDateString()}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenContract(activeDispute.contractId)}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    View Contract
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                {/* Escrow Breakdown */}
                <div className="grid grid-cols-4 gap-2.5 rounded-xl border border-white/[0.08] bg-[#0E1019] p-3 text-center">
                  <div>
                    <div className="text-[10px] text-slate-400">Funded</div>
                    <div className="text-xs font-bold text-white tabular-nums mt-0.5">
                      {activeDispute.contract.currency}{' '}
                      {activeDispute.contract.escrowFundedAmount.toLocaleString('en-US')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Released</div>
                    <div className="text-xs font-bold text-[#55E392] tabular-nums mt-0.5">
                      {activeDispute.contract.currency}{' '}
                      {activeDispute.contract.escrowReleasedAmount.toLocaleString('en-US')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Refunded</div>
                    <div className="text-xs font-bold text-[#FFB976] tabular-nums mt-0.5">
                      {activeDispute.contract.currency}{' '}
                      {activeDispute.contract.escrowRefundedAmount.toLocaleString('en-US')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-400">Remaining Held</div>
                    <div className="text-xs font-bold text-[#4CE4F7] tabular-nums mt-0.5">
                      {activeDispute.contract.currency}{' '}
                      {activeDispute.remainingHeldEscrow.toLocaleString('en-US')}
                    </div>
                  </div>
                </div>

                {/* Claim Narrative */}
                <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3.5 space-y-2 text-xs">
                  <div className="text-slate-300 leading-relaxed">{activeDispute.description}</div>
                  {activeDispute.evidenceNotes && (
                    <div className="text-[11px] text-slate-400">
                      <span className="font-semibold text-white">Evidence: </span>
                      {activeDispute.evidenceNotes}
                    </div>
                  )}
                  {activeDispute.milestone && (
                    <div className="text-[11px] text-[#A9AEE0]">
                      <span className="font-semibold text-white">Milestone: </span>#
                      {activeDispute.milestone.orderIndex} {activeDispute.milestone.title} (
                      {activeDispute.milestone.status}
                      {activeDispute.milestone.latestAiScore !== null
                        ? ` · AI score ${activeDispute.milestone.latestAiScore}%`
                        : ''}
                      )
                    </div>
                  )}
                  <AttachmentList attachments={activeDispute.attachments} />
                  {isActiveDisputeStatus(activeDispute.status) && (
                    <div className="pt-1">
                      <input
                        ref={appendEvidenceInputRef}
                        type="file"
                        multiple
                        accept="image/*,.pdf,.txt,.csv,.md,.json,.zip,.doc,.docx,.xlsx,.pptx"
                        onChange={(e) => void handleAppendDisputeEvidence(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => appendEvidenceInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#141728] hover:border-indigo-400 disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 cursor-pointer"
                      >
                        <Paperclip className="w-3 h-3" />
                        Add Evidence File
                      </button>
                    </div>
                  )}
                </div>

                {/* AI Mediation Analysis */}
                {activeDispute.aiMediationSummary && (
                  <div className="rounded-xl border border-indigo-500/45 bg-[#1B1E34] p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-indigo-200">
                        <Bot className="w-3.5 h-3.5 text-[#00CFE8]" />
                        VerifyLog AI Mediation Recommendation
                      </div>
                      <span className="inline-flex items-center gap-1 text-[10px] text-slate-400">
                        <Sparkles className="w-3 h-3 text-indigo-400" />
                        {activeDispute.aiProvider || 'verifylog-mediator'}
                      </span>
                    </div>
                    <p className="text-xs text-[#E4E7F5] leading-relaxed">
                      {activeDispute.aiMediationSummary}
                    </p>
                    {activeDispute.aiRecommendedOutcome && (
                      <div className="text-[11px] text-[#4CE4F7] font-semibold">
                        Recommended: {OUTCOME_LABELS[activeDispute.aiRecommendedOutcome]}
                        {typeof activeDispute.aiSuggestedRefundAmount === 'number'
                          ? ` · Suggested refund: ${activeDispute.contract.currency} ${activeDispute.aiSuggestedRefundAmount.toLocaleString('en-US')}`
                          : ''}
                      </div>
                    )}
                  </div>
                )}

                {/* Pending Proposal Banner */}
                {activeDispute.status === 'PROPOSAL_PENDING' && activeDispute.proposedOutcome && (
                  <div className="rounded-xl border border-[#00CFE8]/45 bg-[#00CFE8]/10 p-4 space-y-3">
                    <div className="text-xs font-bold text-[#4CE4F7]">
                      Pending Proposal from {activeDispute.proposedByName ?? 'Counterparty'}
                    </div>
                    <div className="text-xs text-white">
                      Outcome:{' '}
                      <span className="font-semibold">
                        {OUTCOME_LABELS[activeDispute.proposedOutcome]}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 tabular-nums">
                      Refund to Client: {activeDispute.contract.currency}{' '}
                      {(activeDispute.proposedRefundAmount ?? 0).toLocaleString('en-US')} · Release
                      to Freelancer: {activeDispute.contract.currency}{' '}
                      {(activeDispute.proposedReleaseAmount ?? 0).toLocaleString('en-US')}
                    </div>
                    {activeDispute.proposalNote && (
                      <div className="text-[11px] text-[#D4D8F0] italic">
                        "{activeDispute.proposalNote}"
                      </div>
                    )}

                    {activeDispute.permissions.canRespond ? (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={responseNote}
                          onChange={(e) => setResponseNote(e.target.value)}
                          placeholder="Optional settlement note..."
                          className="w-full rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-1.5 text-xs text-white focus:border-[#00CFE8] focus:outline-none"
                        />
                        <div className="flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => void handleRespondProposal('REJECT')}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#EA5455]/45 bg-[#EA5455]/15 hover:bg-[#EA5455]/25 px-3 py-1.5 text-xs font-semibold text-[#FCA5A5] cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Reject Proposal
                          </button>
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => void handleRespondProposal('ACCEPT')}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#28C76F] hover:bg-[#22B362] px-3.5 py-1.5 text-xs font-bold text-[#0B1E13] cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Accept &amp; Execute Settlement
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        Waiting for the counterparty to accept or reject your proposal.
                      </div>
                    )}
                  </div>
                )}

                {/* Propose Resolution Form */}
                {activeDispute.permissions.canPropose && (
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-4 space-y-3">
                    <div className="text-xs font-bold text-white">
                      {activeDispute.status === 'PROPOSAL_PENDING'
                        ? 'Update Settlement Proposal'
                        : 'Propose Settlement'}
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <label className="space-y-1">
                        <span className="text-[11px] text-slate-400">Settlement Action</span>
                        <select
                          value={proposalOutcome}
                          onChange={(e) => {
                            const next = e.target.value as DisputeProposalAction;
                            setProposalOutcome(next);
                            const held = activeDispute.remainingHeldEscrow;
                            if (next === 'RESUME_WORK') setProposalRefundAmount('0');
                            else if (next === 'PARTIAL_SPLIT' && held >= 2) {
                              setProposalRefundAmount(String(Math.round(held / 2)));
                            } else {
                              setProposalRefundAmount(String(held));
                            }
                          }}
                          className="w-full rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="FULL_REFUND">Full Refund &amp; Cancel</option>
                          {activeDispute.remainingHeldEscrow >= 2 && (
                            <option value="PARTIAL_SPLIT">Partial Escrow Split</option>
                          )}
                          <option value="MUTUAL_CANCEL">Mutual Cancel &amp; Refund</option>
                          <option value="RESUME_WORK">Resume Active Work</option>
                        </select>
                      </label>

                      {proposalOutcome === 'PARTIAL_SPLIT' && (
                        <label className="space-y-1">
                          <span className="text-[11px] text-slate-400">
                            Client Refund ({activeDispute.contract.currency}, max{' '}
                            {Math.max(1, activeDispute.remainingHeldEscrow - 1)})
                          </span>
                          <input
                            type="number"
                            min={1}
                            max={Math.max(1, activeDispute.remainingHeldEscrow - 1)}
                            value={proposalRefundAmount}
                            onChange={(e) => setProposalRefundAmount(e.target.value)}
                            className="w-full rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-white tabular-nums focus:border-indigo-500 focus:outline-none"
                          />
                        </label>
                      )}
                    </div>

                    <input
                      type="text"
                      value={proposalNote}
                      onChange={(e) => setProposalNote(e.target.value)}
                      placeholder="Explain your proposed settlement terms..."
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        {activeDispute.permissions.canWithdraw && (
                          <button
                            type="button"
                            disabled={acting}
                            onClick={() => void handleWithdrawDispute()}
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#131622] hover:border-[#FF9F43] px-3 py-1.5 text-[11px] font-semibold text-slate-300 cursor-pointer"
                          >
                            <Undo2 className="w-3 h-3" />
                            Withdraw Dispute
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void handleSubmitProposal()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        {acting ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Scale className="w-3.5 h-3.5" />
                        )}
                        Send Settlement Proposal
                      </button>
                    </div>
                  </div>
                )}

                {/* Closed Resolution Summary */}
                {!isActiveDisputeStatus(activeDispute.status) && activeDispute.resolutionNote && (
                  <div className="rounded-xl border border-[#28C76F]/35 bg-[#28C76F]/10 p-3.5 text-xs text-[#D4F7E2]">
                    <span className="font-bold">Resolution: </span>
                    {activeDispute.resolutionNote}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
