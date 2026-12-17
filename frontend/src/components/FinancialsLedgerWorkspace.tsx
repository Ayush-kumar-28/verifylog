import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  DollarSign,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  Receipt,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { createChatWebSocket } from '../lib/chatSocket';
import type { RoleType } from '../types/auth';
import type {
  EscrowContractRow,
  EscrowLedgerResponse,
  EscrowTransactionRecord,
  EscrowTransactionType,
  PendingReviewContract,
} from '../types/financials';

interface FinancialsLedgerWorkspaceProps {
  role: RoleType;
  searchQuery: string;
  initialTab?: 'ledger' | 'reviews';
  onOpenContract: (contractId: string) => void;
  onOpenMilestones?: (contractId: string) => void;
  onDashboardRefresh?: () => void;
}

const TX_BADGE: Record<EscrowTransactionType, { label: string; className: string }> = {
  CONTRACT_FUNDED: {
    label: 'Escrow Funded',
    className: 'bg-[#00CFE8]/15 text-[#4CE4F7] border-[#00CFE8]/45',
  },
  MILESTONE_RELEASED: {
    label: 'Payout Released',
    className: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/45',
  },
  REFUND: {
    label: 'Refunded',
    className: 'bg-[#FF9F43]/15 text-[#FFB976] border-[#FF9F43]/45',
  },
};

function StarSelector({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#323652] bg-[#181B2C] px-3 py-2">
      <span className="text-[11px] font-medium text-[#CBD0EC]">{label}</span>
      <div className="flex items-center gap-1">
        {[1, 2, 3, 4, 5].map((score) => (
          <button
            key={score}
            type="button"
            onClick={() => onChange(score)}
            className="p-0.5 transition hover:scale-110 cursor-pointer"
            aria-label={`Rate ${label} ${score} out of 5`}
          >
            <Star
              className={`w-4 h-4 ${
                score <= value
                  ? 'fill-[#FF9F43] text-[#FF9F43]'
                  : 'text-[#4C5278]'
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function FinancialsLedgerWorkspace({
  role,
  searchQuery,
  initialTab = 'ledger',
  onOpenContract,
  onOpenMilestones,
  onDashboardRefresh,
}: FinancialsLedgerWorkspaceProps) {
  const isClient = role === 'CLIENT';
  const [activeTab, setActiveTab] = useState<'ledger' | 'reviews'>(initialTab);
  const [ledger, setLedger] = useState<EscrowLedgerResponse | null>(null);
  const [reviewContracts, setReviewContracts] = useState<PendingReviewContract[]>([]);
  const [loading, setLoading] = useState(true);
  const [fundingContractId, setFundingContractId] = useState<string | null>(null);
  const [submittingReviewId, setSubmittingReviewId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Per-contract review composer drafts keyed by contractId
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        rating: number;
        communicationRating: number;
        qualityRating: number;
        timelinessRating: number;
        comment: string;
      }
    >
  >({});

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [ledgerRes, reviewsRes] = await Promise.all([
        apiRequest<EscrowLedgerResponse>('/financials/ledger'),
        apiRequest<{ items: PendingReviewContract[] }>('/reviews/pending'),
      ]);
      setLedger(ledgerRes);
      setReviewContracts(reviewsRes.items ?? []);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load financial records');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  useEffect(() => {
    const ws = createChatWebSocket({
      onEvent: (event) => {
        if (
          event.type === 'escrow_updated' ||
          event.type === 'milestone_updated' ||
          event.type === 'contract_updated' ||
          event.type === 'review_submitted'
        ) {
          void loadData(true);
          onDashboardRefresh?.();
        }
      },
    });
    return () => ws.close();
  }, [loadData, onDashboardRefresh]);

  const q = searchQuery.trim().toLowerCase();

  const filteredContracts = useMemo<EscrowContractRow[]>(() => {
    const rows = ledger?.contracts ?? [];
    if (!q) return rows;
    return rows.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.contractCode.toLowerCase().includes(q) ||
        c.counterpartyName.toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q),
    );
  }, [ledger?.contracts, q]);

  const filteredTransactions = useMemo<EscrowTransactionRecord[]>(() => {
    const txs = ledger?.transactions ?? [];
    if (!q) return txs;
    return txs.filter(
      (tx) =>
        tx.referenceCode.toLowerCase().includes(q) ||
        tx.contractCode.toLowerCase().includes(q) ||
        tx.contractTitle.toLowerCase().includes(q) ||
        tx.counterpartyName.toLowerCase().includes(q) ||
        (tx.milestoneTitle ?? '').toLowerCase().includes(q),
    );
  }, [ledger?.transactions, q]);

  const filteredReviews = useMemo<PendingReviewContract[]>(() => {
    if (!q) return reviewContracts;
    return reviewContracts.filter(
      (r) =>
        r.projectTitle.toLowerCase().includes(q) ||
        r.contractCode.toLowerCase().includes(q) ||
        r.counterpartyName.toLowerCase().includes(q),
    );
  }, [reviewContracts, q]);

  const pendingReviewsCount = reviewContracts.filter((r) => !r.myReview).length;

  function getDraft(contractId: string) {
    return (
      drafts[contractId] ?? {
        rating: 5,
        communicationRating: 5,
        qualityRating: 5,
        timelinessRating: 5,
        comment: '',
      }
    );
  }

  function updateDraft(
    contractId: string,
    patch: Partial<{
      rating: number;
      communicationRating: number;
      qualityRating: number;
      timelinessRating: number;
      comment: string;
    }>,
  ) {
    setDrafts((prev) => ({
      ...prev,
      [contractId]: {
        ...(prev[contractId] ?? {
          rating: 5,
          communicationRating: 5,
          qualityRating: 5,
          timelinessRating: 5,
          comment: '',
        }),
        ...patch,
      },
    }));
  }

  async function handleFundEscrow(contract: EscrowContractRow) {
    setFundingContractId(contract.id);
    setError(null);
    setNotice(null);
    try {
      const res = await apiRequest<{
        transaction: { referenceCode: string };
        escrowFundedAmount: number;
      }>(`/financials/contracts/${contract.id}/fund`, {
        method: 'POST',
      });
      setNotice(
        `Escrow funded (${res.transaction.referenceCode}) for ${contract.currency} ${res.escrowFundedAmount.toLocaleString('en-US')}.`,
      );
      await loadData(true);
      onDashboardRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fund escrow');
    } finally {
      setFundingContractId(null);
    }
  }

  async function handleSubmitReview(item: PendingReviewContract) {
    const draft = getDraft(item.contractId);
    if (draft.comment.trim().length < 10) {
      setError('Please write at least 10 characters in your completion review.');
      return;
    }

    setSubmittingReviewId(item.contractId);
    setError(null);
    setNotice(null);
    try {
      await apiRequest('/reviews', {
        method: 'POST',
        body: JSON.stringify({
          contractId: item.contractId,
          rating: draft.rating,
          communicationRating: draft.communicationRating,
          qualityRating: draft.qualityRating,
          timelinessRating: draft.timelinessRating,
          comment: draft.comment.trim(),
        }),
      });
      setNotice(`Verified completion review published for ${item.projectTitle}.`);
      await loadData(true);
      onDashboardRefresh?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit review');
    } finally {
      setSubmittingReviewId(null);
    }
  }

  function handleExportCsv() {
    const rows = filteredTransactions;
    if (rows.length === 0) return;

    const header = [
      'Reference',
      'Date',
      'Type',
      'Status',
      'Contract Code',
      'Project',
      'Milestone',
      'Counterparty',
      'Currency',
      'Amount',
      'Note',
    ];
    const lines = [
      header.map(escapeCsvCell).join(','),
      ...rows.map((tx) =>
        [
          tx.referenceCode,
          new Date(tx.createdAt).toISOString(),
          tx.type,
          tx.status,
          tx.contractCode,
          tx.contractTitle,
          tx.milestoneTitle ?? '',
          tx.counterpartyName,
          tx.currency,
          tx.amount,
          tx.note,
        ]
          .map(escapeCsvCell)
          .join(','),
      ),
    ];

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `verifylog-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const summary = ledger?.summary;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="rounded-2xl border border-[#3B4063] bg-gradient-to-r from-[#23263D] via-[#272B47] to-[#1D243C] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#28C76F] to-[#00CFE8] flex items-center justify-center shadow-lg shadow-[#28C76F]/20">
            <DollarSign className="w-5 h-5 text-white" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              {isClient
                ? 'Escrow Ledger, Payouts & Verified Reviews'
                : 'Earnings Ledger, Escrow Releases & Client Reviews'}
            </h2>
            <p className="text-xs text-[#B6BBD6] mt-0.5">
              Track contract escrow funding, automatic milestone payout releases, and verified completion ratings.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab('ledger');
              setError(null);
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'ledger'
                ? 'border-[#7367F0] bg-[#7367F0] text-white'
                : 'border-[#3B4063] bg-[#1A1D30] text-[#B6BBD6] hover:border-[#7367F0]'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            Escrow Ledger
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('reviews');
              setError(null);
              setNotice(null);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              activeTab === 'reviews'
                ? 'border-[#7367F0] bg-[#7367F0] text-white'
                : 'border-[#3B4063] bg-[#1A1D30] text-[#B6BBD6] hover:border-[#7367F0]'
            }`}
          >
            <Award className="w-3.5 h-3.5" />
            Completion Reviews
            {pendingReviewsCount > 0 && (
              <span className="rounded-full bg-[#FF9F43] text-[#141624] px-1.5 py-0.2 text-[10px] font-bold tabular-nums">
                {pendingReviewsCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-4">
          <div className="text-[11px] text-[#8E93B4]">
            {isClient ? 'Total Committed Volume' : 'Active & Completed Value'}
          </div>
          <div className="text-xl font-bold text-white mt-1 tabular-nums">
            ${(summary?.totalCommittedValue ?? 0).toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-[#9AA0C2] mt-1">
            Dual-signed &amp; completed contracts
          </div>
        </div>

        <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-4">
          <div className="text-[11px] text-[#8E93B4]">Escrow Held Balance</div>
          <div className="text-xl font-bold text-[#4CE4F7] mt-1 tabular-nums">
            ${(summary?.escrowHeldTotal ?? 0).toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-[#9AA0C2] mt-1 tabular-nums">
            ${(summary?.escrowFundedTotal ?? 0).toLocaleString('en-US')} funded · $
            {(summary?.escrowRefundedTotal ?? 0).toLocaleString('en-US')} refunded
          </div>
        </div>

        <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-4">
          <div className="text-[11px] text-[#8E93B4]">
            {isClient ? 'Released Milestone Payouts' : 'Released Earnings'}
          </div>
          <div className="text-xl font-bold text-[#55E392] mt-1 tabular-nums">
            ${(summary?.escrowReleasedTotal ?? 0).toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-[#9AA0C2] mt-1">
            Released on client approval
          </div>
        </div>

        <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-4">
          <div className="text-[11px] text-[#8E93B4]">Awaiting Release Approval</div>
          <div className="text-xl font-bold text-[#FFB976] mt-1 tabular-nums">
            ${(summary?.pendingApprovalValue ?? 0).toLocaleString('en-US')}
          </div>
          <div className="text-[11px] text-[#9AA0C2] mt-1">
            Submitted milestones in review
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
        <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-12 text-center">
          <Loader2 className="w-7 h-7 text-[#7367F0] animate-spin mx-auto mb-2" />
          <p className="text-xs text-[#A2A6C3]">Loading escrow balances and payout ledger...</p>
        </div>
      ) : activeTab === 'ledger' ? (
        <div className="space-y-5">
          {/* Contracts Escrow Table */}
          <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-white">
                Contract Escrow Summary ({filteredContracts.length})
              </h3>
            </div>

            {filteredContracts.length === 0 ? (
              <p className="text-xs text-[#9AA0C2]">
                {ledger?.contracts.length === 0
                  ? 'No contracts available yet. Generate or accept a contract to manage escrow here.'
                  : 'No contracts match your current search query.'}
              </p>
            ) : (
              <div className="space-y-3">
                {filteredContracts.map((c) => {
                  const canFund =
                    isClient &&
                    c.status === 'SIGNED_ACTIVE' &&
                    !c.hasActiveDispute &&
                    c.escrowFundedAmount === 0 &&
                    c.escrowReleasedAmount === 0;
                  const releasePct =
                    c.totalAmount > 0
                      ? Math.min(100, Math.round((c.escrowReleasedAmount / c.totalAmount) * 100))
                      : 0;
                  return (
                    <div
                      key={c.id}
                      className="rounded-xl border border-[#323652] bg-[#1A1D30] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white">{c.title}</span>
                            <span className="font-mono text-[11px] text-[#4CE4F7]">
                              ({c.contractCode})
                            </span>
                            <span className="rounded-full border border-[#3B4063] bg-[#24273E] px-2 py-0.5 text-[10px] text-[#CBD0EC]">
                              {c.status.replace(/_/g, ' ')}
                            </span>
                            {c.escrowFundedAmount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#00CFE8]/40 bg-[#00CFE8]/15 px-2 py-0.5 text-[10px] font-semibold text-[#4CE4F7]">
                                <Lock className="w-2.5 h-2.5" />
                                Escrow Funded
                              </span>
                            )}
                            {(c.escrowRefundedAmount ?? 0) > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#FF9F43]/40 bg-[#FF9F43]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FFB976]">
                                Refunded: {c.currency}{' '}
                                {(c.escrowRefundedAmount ?? 0).toLocaleString('en-US')}
                              </span>
                            )}
                            {c.hasActiveDispute && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[#EA5455]/45 bg-[#EA5455]/15 px-2 py-0.5 text-[10px] font-semibold text-[#FCA5A5]">
                                Dispute Open
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-[#9AA0C2] mt-1">
                            {c.counterpartyName} · {c.milestones.length} milestones · {c.estimatedTimeline}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          <div className="text-right mr-1">
                            <div className="text-sm font-bold text-[#55E392] tabular-nums">
                              {c.currency} {c.totalAmount.toLocaleString('en-US')}
                            </div>
                            <div className="text-[10.5px] text-[#9AA0C2] tabular-nums">
                              Released: {c.currency} {c.escrowReleasedAmount.toLocaleString('en-US')} ({releasePct}%)
                            </div>
                          </div>

                          {canFund && (
                            <button
                              type="button"
                              disabled={fundingContractId === c.id}
                              onClick={() => handleFundEscrow(c)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#00CFE8] hover:bg-[#00B8D0] px-3 py-1.5 text-[11px] font-semibold text-[#111525] cursor-pointer disabled:opacity-50"
                            >
                              {fundingContractId === c.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Lock className="w-3 h-3" />
                              )}
                              Fund Escrow
                            </button>
                          )}

                          {onOpenMilestones &&
                            (c.status === 'SIGNED_ACTIVE' || c.status === 'COMPLETED') && (
                              <button
                                type="button"
                                onClick={() => onOpenMilestones(c.id)}
                                className="rounded-lg border border-[#28C76F]/45 bg-[#28C76F]/15 hover:bg-[#28C76F]/25 px-3 py-1.5 text-[11px] font-semibold text-[#55E392] cursor-pointer"
                              >
                                Milestones
                              </button>
                            )}

                          <button
                            type="button"
                            onClick={() => onOpenContract(c.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#454B73] bg-[#24273E] hover:border-[#7367F0] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            Contract
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Escrow payout progress bar */}
                      <div className="h-1.5 w-full rounded-full bg-[#262B45] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#00CFE8] to-[#28C76F] transition-all duration-300"
                          style={{ width: `${releasePct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Transaction Ledger */}
          <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Escrow Transaction Ledger ({filteredTransactions.length})
                </h3>
                <p className="text-[11px] text-[#9AA0C2] mt-0.5">
                  Immutable log of escrow deposits and milestone-verified payouts.
                </p>
              </div>
              <button
                type="button"
                disabled={filteredTransactions.length === 0}
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#3B4063] bg-[#1A1D30] hover:border-[#7367F0] px-3 py-1.5 text-xs font-semibold text-[#E6E8F6] cursor-pointer disabled:opacity-40"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
            </div>

            {filteredTransactions.length === 0 ? (
              <p className="text-xs text-[#9AA0C2]">
                No escrow transactions recorded yet. Transactions appear when contracts are funded or milestones are approved.
              </p>
            ) : (
              <div className="space-y-2">
                {filteredTransactions.map((tx) => {
                  const badge = TX_BADGE[tx.type];
                  return (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-[#323652] bg-[#1A1D30] px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#D3CEFF]">
                            {tx.referenceCode}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                          <span className="text-[11px] text-[#8E93B4]">
                            {tx.contractCode}
                            {tx.milestoneOrderIndex ? ` · M${tx.milestoneOrderIndex}` : ''}
                          </span>
                        </div>
                        <div className="text-xs text-[#E6E8F6] mt-1 truncate">
                          {tx.note || tx.contractTitle}
                        </div>
                        <div className="text-[10.5px] text-[#8E93B4] mt-0.5">
                          {tx.counterpartyName} ·{' '}
                          {new Date(tx.createdAt).toLocaleString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                            hour: 'numeric',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`text-sm font-bold tabular-nums ${
                            tx.type === 'MILESTONE_RELEASED'
                              ? 'text-[#55E392]'
                              : 'text-[#4CE4F7]'
                          }`}
                        >
                          {tx.currency} {tx.amount.toLocaleString('en-US')}
                        </div>
                        <div className="text-[10.5px] text-[#9AA0C2]">{tx.status}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Completion Reviews Tab */
        <div className="rounded-2xl border border-[#353A5B] bg-[#24273E] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#55E392]" />
              Verified Project Completion Reviews ({filteredReviews.length})
            </h3>
            <p className="text-xs text-[#9AA0C2] mt-0.5">
              Reviews unlock automatically once every milestone in a contract has been approved and completed.
            </p>
          </div>

          {filteredReviews.length === 0 ? (
            <div className="rounded-xl border border-[#323652] bg-[#1A1D30] p-8 text-center space-y-2">
              <Award className="w-8 h-8 text-[#7367F0] mx-auto" />
              <div className="text-xs font-semibold text-white">
                No Completed Contracts Ready for Review Yet
              </div>
              <p className="text-[11px] text-[#9AA0C2] max-w-md mx-auto">
                Once all milestones on an active contract are approved, both Client and Freelancer can publish verified reviews here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredReviews.map((item) => {
                const draft = getDraft(item.contractId);
                return (
                  <div
                    key={item.contractId}
                    className="rounded-xl border border-[#323652] bg-[#1A1D30] p-4 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {item.projectTitle}
                          </span>
                          <span className="font-mono text-[11px] text-[#4CE4F7]">
                            ({item.contractCode})
                          </span>
                          <span className="rounded-full border border-[#28C76F]/45 bg-[#28C76F]/15 px-2 py-0.5 text-[10px] font-semibold text-[#55E392]">
                            COMPLETED
                          </span>
                        </div>
                        <div className="text-[11px] text-[#9AA0C2] mt-0.5">
                          Counterparty: <span className="text-white">{item.counterpartyName}</span> ·{' '}
                          {item.currency} {item.totalAmount.toLocaleString('en-US')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenContract(item.contractId)}
                        className="rounded-lg border border-[#3B4063] bg-[#24273E] hover:border-[#7367F0] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        View Contract
                      </button>
                    </div>

                    {item.myReview ? (
                      <div className="rounded-xl border border-[#28C76F]/35 bg-[#28C76F]/5 p-3.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#55E392]">
                            Your Published Review
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#FF9F43] tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-[#FF9F43] text-[#FF9F43]" />
                            {item.myReview.rating}.0 / 5.0
                          </span>
                        </div>
                        <p className="text-xs text-[#E6E8F6] leading-relaxed">
                          {item.myReview.comment}
                        </p>
                        <div className="text-[10.5px] text-[#9AA0C2] flex flex-wrap gap-3">
                          <span>Communication: {item.myReview.communicationRating}/5</span>
                          <span>Quality: {item.myReview.qualityRating}/5</span>
                          <span>Timeliness: {item.myReview.timelinessRating}/5</span>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#3B4063] bg-[#21253D] p-4 space-y-3">
                        <div className="text-xs font-semibold text-white">
                          Rate {item.counterpartyName}
                        </div>
                        <div className="grid sm:grid-cols-2 gap-2.5">
                          <StarSelector
                            label="Overall Rating"
                            value={draft.rating}
                            onChange={(v) => updateDraft(item.contractId, { rating: v })}
                          />
                          <StarSelector
                            label="Communication"
                            value={draft.communicationRating}
                            onChange={(v) =>
                              updateDraft(item.contractId, { communicationRating: v })
                            }
                          />
                          <StarSelector
                            label="Work Quality"
                            value={draft.qualityRating}
                            onChange={(v) => updateDraft(item.contractId, { qualityRating: v })}
                          />
                          <StarSelector
                            label="Timeliness"
                            value={draft.timelinessRating}
                            onChange={(v) =>
                              updateDraft(item.contractId, { timelinessRating: v })
                            }
                          />
                        </div>

                        <textarea
                          rows={3}
                          value={draft.comment}
                          onChange={(e) =>
                            updateDraft(item.contractId, { comment: e.target.value })
                          }
                          placeholder={`Share verified feedback on working with ${item.counterpartyName}...`}
                          className="w-full rounded-xl border border-[#3B4063] bg-[#181B2C] px-3.5 py-2.5 text-xs text-white placeholder-[#6D7394] focus:outline-none focus:border-[#7367F0]"
                        />

                        <div className="flex justify-end">
                          <button
                            type="button"
                            disabled={submittingReviewId === item.contractId}
                            onClick={() => handleSubmitReview(item)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7367F0] to-[#00CFE8] hover:opacity-95 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
                          >
                            {submittingReviewId === item.contractId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Star className="w-3.5 h-3.5" />
                            )}
                            Publish Verified Review
                          </button>
                        </div>
                      </div>
                    )}

                    {item.counterpartyReview && (
                      <div className="rounded-xl border border-[#3B4063] bg-[#181B2C] p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#D3CEFF]">
                            Feedback from {item.counterpartyName}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#FF9F43] tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-[#FF9F43] text-[#FF9F43]" />
                            {item.counterpartyReview.rating}.0 / 5.0
                          </span>
                        </div>
                        <p className="text-xs text-[#CBD0EC] leading-relaxed">
                          {item.counterpartyReview.comment}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
