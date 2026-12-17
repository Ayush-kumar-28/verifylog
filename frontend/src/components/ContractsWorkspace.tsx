import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  FileCheck2,
  FileSignature,
  FileText,
  FolderKanban,
  Loader2,
  MessageSquare,
  RefreshCw,
  Scale,
  Send,
  ShieldCheck,
  Sparkles,
  Wand2,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest, downloadProtectedFile } from '../lib/api';
import { createChatWebSocket } from '../lib/chatSocket';
import type {
  ContractRecord,
  ContractStatus,
  EligibleContractMatch,
} from '../types/contract';
import { FreelancerAvatar } from './FreelancerAvatar';

interface ContractsWorkspaceProps {
  initialMatchId?: string | null;
  initialContractId?: string | null;
  searchQuery?: string;
  onOpenChat?: (conversationId?: string | null) => void;
  onOpenRelatedWorkspace?: () => void;
  onOpenMilestones?: (contractId: string) => void;
  onOpenDispute?: (contractId: string) => void;
  onContractsChanged?: () => void;
}

const CONTRACT_STATUS_BADGE: Record<
  ContractStatus,
  { label: string; className: string }
> = {
  DRAFT: {
    label: 'AI Draft',
    className: 'bg-indigo-600/20 text-indigo-200 border-indigo-500/45',
  },
  SENT_FOR_REVIEW: {
    label: 'Sent for Review',
    className: 'bg-[#00CFE8]/20 text-[#4CE4F7] border-[#00CFE8]/45',
  },
  CHANGES_REQUESTED: {
    label: 'Changes Requested',
    className: 'bg-[#FF9F43]/20 text-[#FFB976] border-[#FF9F43]/45',
  },
  SIGNED_ACTIVE: {
    label: 'Signed & Active',
    className: 'bg-[#28C76F]/20 text-[#55E392] border-[#28C76F]/45',
  },
  COMPLETED: {
    label: 'Completed',
    className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/45',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-[#EA5455]/20 text-[#FCA5A5] border-[#EA5455]/45',
  },
};

function formatCurrency(amount: number, currency: string): string {
  return `${currency} ${amount.toLocaleString('en-US')}`;
}

export function ContractsWorkspace({
  initialMatchId = null,
  initialContractId = null,
  searchQuery = '',
  onOpenChat,
  onOpenRelatedWorkspace,
  onOpenMilestones,
  onOpenDispute,
  onContractsChanged,
}: ContractsWorkspaceProps) {
  const { user } = useAuth();
  const isClient = user?.primaryRole === 'CLIENT';

  const [contracts, setContracts] = useState<ContractRecord[]>([]);
  const [eligibleMatches, setEligibleMatches] = useState<EligibleContractMatch[]>([]);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(initialContractId);
  const [loading, setLoading] = useState(true);
  const [generatingMatchId, setGeneratingMatchId] = useState<string | null>(null);
  const [generatingTeamSessionId, setGeneratingTeamSessionId] = useState<string | null>(null);
  const [customInstructions, setCustomInstructions] = useState('');
  const [aiInput, setAiInput] = useState('');
  const [sendingAi, setSendingAi] = useState(false);
  const [acting, setActing] = useState(false);

  const [isEditingManual, setIsEditingManual] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editTotalAmount, setEditTotalAmount] = useState('');
  const [editTimeline, setEditTimeline] = useState('');
  const [editScope, setEditScope] = useState('');
  const [editRevisionPolicy, setEditRevisionPolicy] = useState('');
  const [editIpClause, setEditIpClause] = useState('');
  const [editTerminationClause, setEditTerminationClause] = useState('');

  const [showSignBox, setShowSignBox] = useState(false);
  const [signatureName, setSignatureName] = useState(user?.fullName || '');
  const [showChangeRequestBox, setShowChangeRequestBox] = useState(false);
  const [changeRequestNote, setChangeRequestNote] = useState('');
  const [showCancelBox, setShowCancelBox] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const appliedInitialKeyRef = useRef<string | null>(null);
  const signatureTouchedRef = useRef(false);

  useEffect(() => {
    if (user?.fullName && !signatureTouchedRef.current) {
      setSignatureName(user.fullName);
    }
  }, [user?.fullName]);

  const loadWorkspaceData = useCallback(async () => {
    setError(null);
    try {
      const contractsPromise = apiRequest<{ contracts: ContractRecord[] }>('/contracts');
      const matchesPromise = isClient
        ? apiRequest<{ matches: EligibleContractMatch[] }>('/contracts/eligible-matches')
        : Promise.resolve({ matches: [] as EligibleContractMatch[] });

      const [contractsRes, matchesRes] = await Promise.all([contractsPromise, matchesPromise]);
      setContracts(contractsRes.contracts);
      setEligibleMatches(matchesRes.matches);

      const initialKey = `${initialContractId ?? ''}:${initialMatchId ?? ''}`;
      const shouldApplyInitial =
        Boolean(initialContractId || initialMatchId) &&
        appliedInitialKeyRef.current !== initialKey;

      setSelectedContractId((current) => {
        if (shouldApplyInitial) {
          if (
            initialContractId &&
            contractsRes.contracts.some((c) => c.id === initialContractId)
          ) {
            appliedInitialKeyRef.current = initialKey;
            return initialContractId;
          }
          if (initialMatchId) {
            const matchedContract = contractsRes.contracts.find(
              (c) => c.freelancerMatchId === initialMatchId,
            );
            if (matchedContract) {
              appliedInitialKeyRef.current = initialKey;
              return matchedContract.id;
            }
          }
        }
        if (current && contractsRes.contracts.some((c) => c.id === current)) {
          return current;
        }
        return contractsRes.contracts[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load contracts');
    } finally {
      setLoading(false);
    }
  }, [initialContractId, initialMatchId, isClient]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  useEffect(() => {
    const handle = createChatWebSocket({
      onEvent: (event) => {
        if (
          event.type === 'contract_updated' ||
          event.type === 'invitation_updated' ||
          event.type === 'dispute_updated'
        ) {
          void loadWorkspaceData();
          onContractsChanged?.();
        }
      },
    });
    return () => {
      handle.close();
    };
  }, [loadWorkspaceData, onContractsChanged]);

  const filteredContracts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return contracts;
    return contracts.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.contractCode.toLowerCase().includes(q) ||
        c.project.title.toLowerCase().includes(q) ||
        c.client.fullName.toLowerCase().includes(q) ||
        c.freelancer.fullName.toLowerCase().includes(q),
    );
  }, [contracts, searchQuery]);

  const activeContract = useMemo(
    () =>
      filteredContracts.find((c) => c.id === selectedContractId) ??
      contracts.find((c) => c.id === selectedContractId) ??
      filteredContracts[0] ??
      null,
    [filteredContracts, contracts, selectedContractId],
  );

  const pendingMatchesWithoutContract = useMemo(
    () => eligibleMatches.filter((m) => !m.existingContract),
    [eligibleMatches],
  );

  const pendingTeamProjects = useMemo(() => {
    const grouped = new Map<string, { ideaSessionId: string; projectTitle: string; count: number }>();
    for (const m of pendingMatchesWithoutContract) {
      if (m.hiringMode !== 'TEAM') continue;
      const existing = grouped.get(m.ideaSessionId);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(m.ideaSessionId, {
          ideaSessionId: m.ideaSessionId,
          projectTitle: m.projectTitle,
          count: 1,
        });
      }
    }
    return Array.from(grouped.values()).filter((g) => g.count >= 2);
  }, [pendingMatchesWithoutContract]);

  useEffect(() => {
    if (!activeContract) return;
    setEditTitle(activeContract.title);
    setEditTotalAmount(String(activeContract.totalAmount));
    setEditTimeline(activeContract.estimatedTimeline);
    setEditScope(activeContract.scopeOfWork);
    setEditRevisionPolicy(activeContract.revisionPolicy);
    setEditIpClause(activeContract.ipOwnershipClause);
    setEditTerminationClause(activeContract.terminationClause);
    setIsEditingManual(false);
    setShowSignBox(false);
    setShowChangeRequestBox(false);
    setChangeRequestNote('');
    setShowCancelBox(false);
    setCancelReason('');
  }, [activeContract?.id, activeContract?.version, activeContract?.status]);

  function replaceContractInList(updated: ContractRecord) {
    setContracts((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((c) => (c.id === updated.id ? updated : c));
    });
    setSelectedContractId(updated.id);
    onContractsChanged?.();
  }

  async function handleGenerateContract(matchId: string, regenerate = false) {
    setGeneratingMatchId(matchId);
    setError(null);
    try {
      const res = await apiRequest<{ contract: ContractRecord }>('/contracts/generate', {
        method: 'POST',
        body: JSON.stringify({
          matchId,
          customInstructions: customInstructions.trim() || undefined,
          regenerate,
        }),
      });
      setCustomInstructions('');
      replaceContractInList(res.contract);
      setEligibleMatches((prev) =>
        prev.map((m) =>
          m.matchId === matchId
            ? {
                ...m,
                existingContract: {
                  id: res.contract.id,
                  contractCode: res.contract.contractCode,
                  status: res.contract.status,
                },
              }
            : m,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate AI contract');
    } finally {
      setGeneratingMatchId(null);
    }
  }

  async function handleGenerateTeamContracts(ideaSessionId: string) {
    setGeneratingTeamSessionId(ideaSessionId);
    setError(null);
    try {
      const res = await apiRequest<{ createdCount: number; contracts: ContractRecord[] }>(
        '/contracts/generate-team',
        {
          method: 'POST',
          body: JSON.stringify({
            ideaSessionId,
            customInstructions: customInstructions.trim() || undefined,
          }),
        },
      );
      setCustomInstructions('');
      if (res.contracts.length > 0) {
        setContracts((prev) => {
          const map = new Map(prev.map((c) => [c.id, c]));
          for (const c of res.contracts) {
            map.set(c.id, c);
          }
          return Array.from(map.values());
        });
        setSelectedContractId(res.contracts[0].id);
        onContractsChanged?.();
      }
      await loadWorkspaceData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to draft team contracts');
    } finally {
      setGeneratingTeamSessionId(null);
    }
  }

  async function handleSendAiMessage(overrideText?: string) {
    if (!activeContract) return;
    const text = (overrideText ?? aiInput).trim();
    if (!text) return;

    setSendingAi(true);
    setError(null);
    if (!overrideText) setAiInput('');

    try {
      const res = await apiRequest<{
        contract: ContractRecord;
        suggestedChangeRequestNote?: string | null;
      }>(`/contracts/${activeContract.id}/ai-message`, {
        method: 'POST',
        body: JSON.stringify({ message: text }),
      });
      replaceContractInList(res.contract);
      if (res.suggestedChangeRequestNote && !changeRequestNote) {
        setChangeRequestNote(res.suggestedChangeRequestNote);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reach AI Contract Agent');
      if (!overrideText) setAiInput(text);
    } finally {
      setSendingAi(false);
    }
  }

  function handleAiKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSendAiMessage();
    }
  }

  async function handleSaveManualEdits() {
    if (!activeContract) return;
    const numericAmount = Math.round(Number(editTotalAmount));
    if (!Number.isFinite(numericAmount) || numericAmount < 100 || numericAmount > 5000000) {
      setError('Total amount must be between 100 and 5,000,000.');
      return;
    }

    setActing(true);
    setError(null);
    try {
      const res = await apiRequest<{ contract: ContractRecord }>(
        `/contracts/${activeContract.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            title: editTitle.trim(),
            totalAmount: numericAmount,
            estimatedTimeline: editTimeline.trim(),
            scopeOfWork: editScope.trim(),
            revisionPolicy: editRevisionPolicy.trim(),
            ipOwnershipClause: editIpClause.trim(),
            terminationClause: editTerminationClause.trim(),
          }),
        },
      );
      replaceContractInList(res.contract);
      setIsEditingManual(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save contract edits');
    } finally {
      setActing(false);
    }
  }

  async function handleSendForReview() {
    if (!activeContract) return;
    setActing(true);
    setError(null);
    try {
      const res = await apiRequest<{ contract: ContractRecord }>(
        `/contracts/${activeContract.id}/send`,
        { method: 'POST' },
      );
      replaceContractInList(res.contract);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send contract');
    } finally {
      setActing(false);
    }
  }

  async function handleRequestChanges() {
    if (!activeContract) return;
    const note = changeRequestNote.trim();
    if (note.length < 5) {
      setError('Please describe the changes you want requested (at least 5 characters).');
      return;
    }

    setActing(true);
    setError(null);
    try {
      const res = await apiRequest<{ contract: ContractRecord }>(
        `/contracts/${activeContract.id}/request-changes`,
        {
          method: 'POST',
          body: JSON.stringify({ note }),
        },
      );
      replaceContractInList(res.contract);
      setShowChangeRequestBox(false);
      setChangeRequestNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit change request');
    } finally {
      setActing(false);
    }
  }

  async function handleSignContract() {
    if (!activeContract) return;
    const name = signatureName.trim();
    if (name.length < 2) {
      setError('Please enter your full name to sign the contract.');
      return;
    }

    setActing(true);
    setError(null);
    try {
      const res = await apiRequest<{ contract: ContractRecord }>(
        `/contracts/${activeContract.id}/sign`,
        {
          method: 'POST',
          body: JSON.stringify({ signatureName: name }),
        },
      );
      replaceContractInList(res.contract);
      setShowSignBox(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to sign contract');
    } finally {
      setActing(false);
    }
  }

  async function handleCancelContract() {
    if (!activeContract || cancelReason.trim().length < 5) {
      setError('Please enter a cancellation reason (at least 5 characters).');
      return;
    }
    setActing(true);
    setError(null);
    try {
      const res = await apiRequest<{ contract: ContractRecord }>(
        `/contracts/${activeContract.id}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify({ reason: cancelReason.trim() }),
        },
      );
      replaceContractInList(res.contract);
      setShowCancelBox(false);
      setCancelReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel contract');
    } finally {
      setActing(false);
    }
  }

  async function handleCopyContractSummary() {
    if (!activeContract) return;
    const text = [
      `${activeContract.title} (${activeContract.contractCode} · v${activeContract.version})`,
      `Status: ${activeContract.status}`,
      `Client: ${activeContract.client.fullName}${activeContract.client.companyName ? ` (${activeContract.client.companyName})` : ''}`,
      `Freelancer: ${activeContract.freelancer.fullName}`,
      `Total: ${formatCurrency(activeContract.totalAmount, activeContract.currency)} | Timeline: ${activeContract.estimatedTimeline}`,
      '',
      `Scope of Work:\n${activeContract.scopeOfWork}`,
      '',
      'Milestones:',
      ...activeContract.milestones.map(
        (m, idx) =>
          `${idx + 1}. ${m.title} — ${formatCurrency(m.amount, activeContract.currency)} (${m.estimatedDuration})\n   Deliverables: ${m.deliverables.join(', ')}`,
      ),
      '',
      `Revisions: ${activeContract.revisionPolicy}`,
      `IP Ownership: ${activeContract.ipOwnershipClause}`,
      `Confidentiality: ${activeContract.confidentialityClause}`,
      `Termination: ${activeContract.terminationClause}`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 2200);
    } catch {
      // Ignore clipboard failures in restricted browsers
    }
  }

  const latestAssistantPrompts = useMemo(() => {
    if (!activeContract) return [];
    for (let i = activeContract.messages.length - 1; i >= 0; i -= 1) {
      const msg = activeContract.messages[i];
      if (msg.role === 'ASSISTANT' && msg.contractSnapshot?.suggestedPrompts?.length) {
        return msg.contractSnapshot.suggestedPrompts;
      }
    }
    return isClient
      ? ['Change total budget to $5,000', 'Split Milestone 2', 'Add a post-launch support clause']
      : ['Check revision & termination fairness', 'Summarize my milestone payouts'];
  }, [activeContract, isClient]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-12 flex items-center justify-center gap-3 text-xs text-slate-400">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
        Loading AI Contracts workspace...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131622] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-indigo-400">
            <FileSignature className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-white">Contracts</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {isClient
                ? 'Draft milestone-backed agreements from accepted matches, refine clauses, and complete dual signing.'
                : 'Review contract terms, request revisions, or approve and sign active agreements.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadWorkspaceData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3 py-2 text-xs font-semibold text-slate-300 transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#00CFE8]" />
            Refresh
          </button>
          {onOpenRelatedWorkspace && (
            <button
              type="button"
              onClick={onOpenRelatedWorkspace}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3 py-2 text-xs font-semibold text-slate-300 transition cursor-pointer"
            >
              <FolderKanban className="w-3.5 h-3.5 text-indigo-400" />
              {isClient ? 'Projects & Matches' : 'Matched Jobs'}
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EA5455]/50 bg-[#EA5455]/15 px-4 py-3 text-xs font-medium text-[#FFD0D0]">
          {error}
        </div>
      )}

      {/* Client: Accepted Matches Ready for AI Contract Drafting */}
      {isClient && pendingMatchesWithoutContract.length > 0 && (
        <div className="rounded-2xl border border-indigo-500/40 bg-[#131622] p-4 space-y-3 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#00CFE8]" />
              <h3 className="text-xs font-bold uppercase tracking-wide text-white">
                Accepted Matches Ready for AI Contract ({pendingMatchesWithoutContract.length})
              </h3>
              {pendingTeamProjects.map((tp) => (
                <button
                  key={tp.ideaSessionId}
                  type="button"
                  disabled={generatingTeamSessionId === tp.ideaSessionId}
                  onClick={() => void handleGenerateTeamContracts(tp.ideaSessionId)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#00CFE8]/45 bg-[#00CFE8]/15 hover:bg-[#00CFE8]/25 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold text-[#4CE4F7] transition cursor-pointer"
                >
                  {generatingTeamSessionId === tp.ideaSessionId ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Wand2 className="w-3 h-3" />
                  )}
                  Draft All Team Contracts · {tp.projectTitle} ({tp.count})
                </button>
              ))}
            </div>
            <input
              type="text"
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder="Optional AI note (e.g. 3 milestones, $4,500 budget, 2 revisions)"
              className="w-full sm:w-80 rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {pendingMatchesWithoutContract.map((match) => (
              <div
                key={match.matchId}
                className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FreelancerAvatar
                    name={match.freelancer.fullName}
                    avatarUrl={match.freelancer.avatarUrl}
                    fallbackSeed={match.freelancer.id}
                    sizeClassName="h-10 w-10"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {match.projectTitle}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {match.freelancer.fullName} · {match.freelancer.headline}
                    </div>
                    <div className="text-[10px] text-[#55E392] mt-0.5">
                      {match.roleTitle && (
                        <span className="text-[#4CE4F7] font-semibold mr-1.5">
                          [{match.roleTitle}]
                        </span>
                      )}
                      {match.allocatedBudget
                        ? `$${match.allocatedBudget.toLocaleString('en-US')} role budget`
                        : match.clientTargetBudget || match.estimatedBudgetRange || 'Rate-based estimate'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={generatingMatchId === match.matchId}
                  onClick={() => void handleGenerateContract(match.matchId)}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#7367F0] to-[#5E72E4] hover:opacity-95 disabled:opacity-50 px-3 py-2 text-[11px] font-bold text-white transition cursor-pointer"
                >
                  {generatingMatchId === match.matchId ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  Draft with AI
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Main Workspace */}
      {contracts.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 text-center space-y-3 shadow-[0_12px_32px_rgba(12,14,28,0.28)]">
          <FileText className="w-10 h-10 text-indigo-400 mx-auto" />
          <h3 className="text-base font-bold text-white">No Contracts Created Yet</h3>
          <p className="text-xs text-slate-400 max-w-lg mx-auto leading-relaxed">
            {isClient
              ? pendingMatchesWithoutContract.length > 0
                ? 'Click "Draft with AI" on any accepted match above to generate a complete milestone contract.'
                : 'Shortlist and invite a freelancer on a scoped project. Once they accept, you can generate an AI contract here.'
              : 'Once a client sends you an AI-drafted contract for an accepted project, it will appear here for review and e-signature.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Left Column: Contract Selector List */}
          <div className="xl:col-span-3 space-y-2.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 px-1">
              Contracts ({filteredContracts.length})
            </div>
            <div className="space-y-2 max-h-[720px] overflow-y-auto pr-1">
              {filteredContracts.map((contract) => {
                const badge = CONTRACT_STATUS_BADGE[contract.status];
                const isSelected = activeContract?.id === contract.id;
                const counterpartyName = isClient
                  ? contract.freelancer.fullName
                  : contract.client.companyName || contract.client.fullName;
                return (
                  <button
                    key={contract.id}
                    type="button"
                    onClick={() => setSelectedContractId(contract.id)}
                    className={`w-full text-left rounded-xl border p-3.5 transition space-y-2 cursor-pointer ${
                      isSelected
                        ? 'border-indigo-500 bg-[#2B2F4E] shadow-[0_6px_18px_rgba(115,103,240,0.22)]'
                        : 'border-white/[0.08] bg-[#131622] hover:border-[#494F7C]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono text-[#A9AEE0]">
                        {contract.contractCode} · v{contract.version}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white line-clamp-2">
                      {contract.project.title}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">{counterpartyName}</span>
                      <span className="font-semibold text-[#55E392] shrink-0">
                        {formatCurrency(contract.totalAmount, contract.currency)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center Column: Contract Document & Milestones */}
          {activeContract && (
            <div className="xl:col-span-5 rounded-2xl border border-white/[0.08] bg-[#23263D] flex flex-col max-h-[760px] shadow-sm">
              {/* Contract Header */}
              <div className="p-4 border-b border-white/[0.08] space-y-3 shrink-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[10px] font-mono text-[#00CFE8]">
                        {activeContract.contractCode} · v{activeContract.version}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
                          CONTRACT_STATUS_BADGE[activeContract.status].className
                        }`}
                      >
                        {CONTRACT_STATUS_BADGE[activeContract.status].label}
                      </span>
                      <span className="rounded-md bg-[#0E1019] border border-white/[0.08] px-2 py-0.5 text-[10px] text-[#A9AEE0]">
                        {activeContract.aiProvider}
                      </span>
                      {activeContract.roleTitle && (
                        <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/45 px-2.5 py-0.5 text-[10px] font-semibold text-[#4CE4F7]">
                          Role: {activeContract.roleTitle}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-white">{activeContract.title}</h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyContractSummary()}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#40466D] bg-[#0E1019] hover:border-indigo-500 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      {copiedSummary ? 'Copied' : 'Copy'}
                    </button>
                    {activeContract.conversationId && onOpenChat && (
                      <button
                        type="button"
                        onClick={() => onOpenChat(activeContract.conversationId)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#40466D] bg-[#0E1019] hover:border-[#00CFE8] px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition cursor-pointer"
                      >
                        <MessageSquare className="w-3 h-3 text-[#00CFE8]" />
                        Chat
                      </button>
                    )}
                    {onOpenMilestones &&
                      (activeContract.status === 'SIGNED_ACTIVE' ||
                        activeContract.status === 'COMPLETED') && (
                        <button
                          type="button"
                          onClick={() => onOpenMilestones(activeContract.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#28C76F]/50 bg-[#28C76F]/15 hover:bg-[#28C76F]/25 px-2.5 py-1.5 text-[11px] font-semibold text-[#55E392] transition cursor-pointer"
                        >
                          <ShieldCheck className="w-3 h-3" />
                          Track &amp; Verify
                        </button>
                      )}
                    <button
                      type="button"
                      onClick={() =>
                        void downloadProtectedFile(
                          `/contracts/${activeContract.id}/pdf`,
                          `verifylog-contract-${activeContract.contractCode}.pdf`,
                        ).catch((err) =>
                          setError(err instanceof Error ? err.message : 'Failed to download contract PDF'),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#0E1019] hover:border-indigo-400 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-indigo-300" />
                      PDF
                    </button>
                    {activeContract.permissions.canEdit && (
                      <button
                        type="button"
                        onClick={() => setIsEditingManual((v) => !v)}
                        className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/50 bg-indigo-600/15 hover:bg-indigo-600/25 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 transition cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        {isEditingManual ? 'Cancel Edit' : 'Edit'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Contract Lifecycle Stepper */}
                <div className="grid grid-cols-4 gap-1.5 text-[10px]">
                  {[
                    {
                      label: '1. AI Draft',
                      done: true,
                    },
                    {
                      label: '2. Sent',
                      done:
                        Boolean(activeContract.sentAt) ||
                        activeContract.status !== 'DRAFT',
                    },
                    {
                      label: '3. Dual E-Sign',
                      done:
                        Boolean(activeContract.clientSignedAt) &&
                        Boolean(activeContract.freelancerSignedAt),
                      partial:
                        Boolean(activeContract.clientSignedAt) ||
                        Boolean(activeContract.freelancerSignedAt),
                    },
                    {
                      label: '4. Active',
                      done:
                        activeContract.status === 'SIGNED_ACTIVE' ||
                        activeContract.status === 'COMPLETED',
                    },
                  ].map((step) => (
                    <div
                      key={step.label}
                      className={`rounded-lg border px-2 py-1 text-center font-semibold transition ${
                        step.done
                          ? 'border-[#28C76F]/45 bg-[#28C76F]/15 text-[#55E392]'
                          : step.partial
                            ? 'border-[#00CFE8]/45 bg-[#00CFE8]/15 text-[#4CE4F7]'
                            : 'border-white/[0.08] bg-[#0E1019] text-slate-400'
                      }`}
                    >
                      {step.label}
                    </div>
                  ))}
                </div>

                {/* Parties & Signatures */}
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-2.5">
                    <div className="text-[10px] text-slate-400">Client</div>
                    <div className="font-semibold text-white truncate">
                      {activeContract.client.fullName}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-[10px]">
                      {activeContract.clientSignedAt ? (
                        <span className="inline-flex items-center gap-1 text-[#55E392]">
                          <CheckCircle2 className="w-3 h-3" />
                          Signed ({activeContract.clientSignatureName})
                        </span>
                      ) : (
                        <span className="text-[#FFB976]">Signature pending</span>
                      )}
                    </div>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-2.5">
                    <div className="text-[10px] text-slate-400">Freelancer</div>
                    <div className="font-semibold text-white truncate">
                      {activeContract.freelancer.fullName}
                    </div>
                    <div className="mt-1 flex items-center gap-1 text-[10px]">
                      {activeContract.freelancerSignedAt ? (
                        <span className="inline-flex items-center gap-1 text-[#55E392]">
                          <CheckCircle2 className="w-3 h-3" />
                          Signed ({activeContract.freelancerSignatureName})
                        </span>
                      ) : (
                        <span className="text-[#FFB976]">Signature pending</span>
                      )}
                    </div>
                  </div>
                </div>

                {activeContract.status === 'CHANGES_REQUESTED' &&
                  activeContract.changeRequestNote && (
                    <div className="rounded-xl border border-[#FF9F43]/50 bg-[#FF9F43]/10 p-3 flex items-start gap-2 text-xs text-[#FFD1A1]">
                      <AlertTriangle className="w-4 h-4 shrink-0 text-[#FF9F43] mt-0.5" />
                      <div>
                        <div className="font-bold">Freelancer Requested Changes</div>
                        <p className="mt-0.5 text-[11px]">{activeContract.changeRequestNote}</p>
                      </div>
                    </div>
                  )}
              </div>

              {/* Scrollable Contract Body */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
                {isEditingManual ? (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Contract Title</label>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Total Budget ({activeContract.currency})
                        </label>
                        <input
                          type="number"
                          min={100}
                          max={5000000}
                          value={editTotalAmount}
                          onChange={(e) => setEditTotalAmount(e.target.value)}
                          className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">Timeline</label>
                        <input
                          type="text"
                          value={editTimeline}
                          onChange={(e) => setEditTimeline(e.target.value)}
                          className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Scope of Work</label>
                      <textarea
                        rows={4}
                        value={editScope}
                        onChange={(e) => setEditScope(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Revision Policy</label>
                      <textarea
                        rows={2}
                        value={editRevisionPolicy}
                        onChange={(e) => setEditRevisionPolicy(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">IP Ownership</label>
                      <textarea
                        rows={3}
                        value={editIpClause}
                        onChange={(e) => setEditIpClause(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">Termination Clause</label>
                      <textarea
                        rows={2}
                        value={editTerminationClause}
                        onChange={(e) => setEditTerminationClause(e.target.value)}
                        className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void handleSaveManualEdits()}
                        className="rounded-xl bg-[#28C76F] hover:bg-[#22B362] px-4 py-2 text-xs font-bold text-[#0B1E13] transition cursor-pointer"
                      >
                        {acting ? 'Saving...' : 'Save Changes & Rebalance Milestones'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Summary KPIs */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-2.5">
                        <div className="text-[10px] text-slate-400">Total Contract</div>
                        <div className="text-sm font-bold tabular-nums text-[#55E392] mt-0.5">
                          {formatCurrency(activeContract.totalAmount, activeContract.currency)}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-2.5">
                        <div className="text-[10px] text-slate-400">Timeline</div>
                        <div className="text-xs font-semibold text-white mt-1 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#00CFE8]" />
                          {activeContract.estimatedTimeline}
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-2.5">
                        <div className="text-[10px] text-slate-400">Milestones</div>
                        <div className="text-xs font-semibold text-white mt-1">
                          {activeContract.milestones.length} phases
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#A9AEE0]">
                        Summary & Scope of Work
                      </h4>
                      <p className="text-[#D4D8F0] leading-relaxed">{activeContract.summary}</p>
                      <p className="text-slate-300 leading-relaxed whitespace-pre-line">
                        {activeContract.scopeOfWork}
                      </p>
                    </div>

                    {/* Milestones */}
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#A9AEE0]">
                        Milestone Payment Schedule
                      </h4>
                      {activeContract.milestones.map((m, idx) => (
                        <div
                          key={m.id || idx}
                          className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="font-bold text-white">{m.title}</div>
                            <span className="rounded-md bg-[#28C76F]/15 border border-[#28C76F]/35 px-2 py-0.5 text-[11px] font-bold tabular-nums text-[#55E392] shrink-0">
                              {formatCurrency(m.amount, activeContract.currency)}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {m.estimatedDuration} · {m.description}
                          </div>
                          {m.deliverables.length > 0 && (
                            <div className="text-[11px] text-[#D4D8F0]">
                              <span className="text-slate-400">Deliverables: </span>
                              {m.deliverables.join(' · ')}
                            </div>
                          )}
                          {m.acceptanceCriteria.length > 0 && (
                            <div className="text-[11px] text-[#A9AEE0]">
                              <span className="text-slate-400">Acceptance: </span>
                              {m.acceptanceCriteria.join(' · ')}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Clauses */}
                    <div className="space-y-2">
                      <h4 className="text-[11px] font-bold uppercase tracking-wide text-[#A9AEE0]">
                        Terms & Protections
                      </h4>
                      <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3 space-y-2 text-[11px] text-[#C8CCE6] leading-relaxed">
                        <div>
                          <span className="font-semibold text-white">Payment Structure: </span>
                          {activeContract.paymentStructure}
                        </div>
                        <div>
                          <span className="font-semibold text-white">Revision Policy: </span>
                          {activeContract.revisionPolicy}
                        </div>
                        <div>
                          <span className="font-semibold text-white">IP Ownership: </span>
                          {activeContract.ipOwnershipClause}
                        </div>
                        <div>
                          <span className="font-semibold text-white">Confidentiality: </span>
                          {activeContract.confidentialityClause}
                        </div>
                        <div>
                          <span className="font-semibold text-white">Termination: </span>
                          {activeContract.terminationClause}
                        </div>
                        {activeContract.customClauses.map((c, idx) => (
                          <div key={idx}>
                            <span className="font-semibold text-white">{c.title}: </span>
                            {c.body}
                          </div>
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Action Footer */}
              <div className="p-3.5 border-t border-white/[0.08] bg-[#1D2034] space-y-2.5 shrink-0">
                {activeContract.cancellationReason && activeContract.status === 'CANCELLED' && (
                  <div className="rounded-xl border border-[#EA5455]/45 bg-[#EA5455]/10 p-3 text-xs text-[#FCA5A5]">
                    <span className="font-bold">Contract Cancelled: </span>
                    {activeContract.cancellationReason}
                    {(activeContract.escrowRefundedAmount ?? 0) > 0 && (
                      <span className="block mt-1 text-[#FFB976]">
                        Refunded to Client:{' '}
                        {formatCurrency(
                          activeContract.escrowRefundedAmount ?? 0,
                          activeContract.currency,
                        )}
                      </span>
                    )}
                  </div>
                )}

                {activeContract.activeDispute && (
                  <div className="rounded-xl border border-[#FF9F43]/45 bg-[#FF9F43]/10 p-3 text-xs text-[#FFB976] flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold">Active Dispute ({activeContract.activeDispute.status}): </span>
                      {activeContract.activeDispute.title}
                    </div>
                    {onOpenDispute && (
                      <button
                        type="button"
                        onClick={() => onOpenDispute(activeContract.id)}
                        className="rounded-lg border border-[#FF9F43]/60 bg-[#FF9F43]/20 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Open Mediation
                      </button>
                    )}
                  </div>
                )}

                {showCancelBox && activeContract.permissions.canCancel && (
                  <div className="rounded-xl border border-[#EA5455]/45 bg-[#0E1019] p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-[#FCA5A5]">
                      Cancel contract pre-payout (held escrow, if any, will be refunded to the client)
                    </div>
                    <textarea
                      rows={2}
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      placeholder="Explain why this contract is being cancelled..."
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white focus:border-[#EA5455] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowCancelBox(false)}
                        className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Keep Contract
                      </button>
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void handleCancelContract()}
                        className="rounded-lg bg-[#EA5455] hover:bg-[#D84344] px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                      >
                        {acting ? 'Cancelling...' : 'Confirm Cancellation'}
                      </button>
                    </div>
                  </div>
                )}

                {showChangeRequestBox && activeContract.permissions.canRequestChanges && (
                  <div className="rounded-xl border border-[#FF9F43]/45 bg-[#0E1019] p-3 space-y-2">
                    <textarea
                      rows={2}
                      value={changeRequestNote}
                      onChange={(e) => setChangeRequestNote(e.target.value)}
                      placeholder="Describe the milestone, budget, or clause edits you need..."
                      className="w-full rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white focus:border-[#FF9F43] focus:outline-none"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowChangeRequestBox(false)}
                        className="rounded-lg px-3 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void handleRequestChanges()}
                        className="rounded-lg bg-[#FF9F43] hover:bg-[#F08E32] px-3 py-1.5 text-xs font-bold text-[#1A1205] cursor-pointer"
                      >
                        {acting ? 'Submitting...' : 'Submit Change Request'}
                      </button>
                    </div>
                  </div>
                )}

                {showSignBox && activeContract.permissions.canSign && (
                  <div className="rounded-xl border border-[#28C76F]/45 bg-[#0E1019] p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-[#55E392] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Type your legal name to e-sign {activeContract.contractCode} (v
                      {activeContract.version})
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={signatureName}
                        onChange={(e) => {
                          signatureTouchedRef.current = true;
                          setSignatureName(e.target.value);
                        }}
                        placeholder="Full legal name"
                        className="flex-1 min-w-[180px] rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-1.5 text-xs text-white focus:border-[#28C76F] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowSignBox(false)}
                        className="rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={acting}
                        onClick={() => void handleSignContract()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#28C76F] hover:bg-[#22B362] px-3.5 py-1.5 text-xs font-bold text-[#0B1E13] cursor-pointer"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        {acting ? 'Signing...' : 'Confirm E-Signature'}
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void downloadProtectedFile(
                          `/contracts/${activeContract.id}/pdf`,
                          `verifylog-contract-${activeContract.contractCode}.pdf`,
                        ).catch((err) =>
                          setError(err instanceof Error ? err.message : 'Failed to download contract PDF'),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] bg-[#0E1019] hover:border-indigo-400 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-indigo-300" />
                      PDF
                    </button>
                    {activeContract.permissions.canEdit && (
                      <button
                        type="button"
                        disabled={generatingMatchId === activeContract.freelancerMatchId}
                        onClick={() =>
                          void handleGenerateContract(activeContract.freelancerMatchId, true)
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#252942] hover:border-indigo-500 px-3 py-2 text-xs font-semibold text-slate-300 transition cursor-pointer"
                      >
                        {generatingMatchId === activeContract.freelancerMatchId ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Wand2 className="w-3.5 h-3.5 text-indigo-400" />
                        )}
                        Regenerate AI Draft
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeContract.permissions.canSend && (
                      <button
                        type="button"
                        disabled={acting || generatingMatchId === activeContract.freelancerMatchId}
                        onClick={() => void handleSendForReview()}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        Send to Freelancer
                      </button>
                    )}

                    {activeContract.permissions.canRequestChanges && (
                      <button
                        type="button"
                        disabled={acting || generatingMatchId === activeContract.freelancerMatchId}
                        onClick={() => {
                          setShowSignBox(false);
                          setShowChangeRequestBox((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF9F43]/50 bg-[#FF9F43]/15 hover:bg-[#FF9F43]/25 disabled:opacity-50 px-3.5 py-2 text-xs font-semibold text-[#FFB976] transition cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Request Changes
                      </button>
                    )}

                    {activeContract.permissions.canSign && (
                      <button
                        type="button"
                        disabled={acting || generatingMatchId === activeContract.freelancerMatchId}
                        onClick={() => {
                          setShowChangeRequestBox(false);
                          setShowSignBox((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#28C76F] hover:bg-[#22B362] disabled:opacity-50 px-4 py-2 text-xs font-bold text-[#0B1E13] transition cursor-pointer"
                      >
                        <FileSignature className="w-3.5 h-3.5" />
                        {isClient ? 'Sign Contract' : 'Approve & Sign Contract'}
                      </button>
                    )}

                    {activeContract.status === 'SIGNED_ACTIVE' && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#28C76F]/15 border border-[#28C76F]/40 px-3 py-2 text-xs font-bold text-[#55E392]">
                        <CheckCircle2 className="w-4 h-4" />
                        Active Binding Agreement
                      </span>
                    )}

                    {activeContract.permissions.canCancel && (
                      <button
                        type="button"
                        disabled={acting || generatingMatchId === activeContract.freelancerMatchId}
                        onClick={() => {
                          setShowSignBox(false);
                          setShowChangeRequestBox(false);
                          setShowCancelBox((v) => !v);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#EA5455]/45 bg-[#EA5455]/10 hover:bg-[#EA5455]/20 disabled:opacity-50 px-3 py-2 text-xs font-semibold text-[#FCA5A5] transition cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel Contract
                      </button>
                    )}

                    {activeContract.permissions.canDispute && onOpenDispute && (
                      <button
                        type="button"
                        onClick={() => onOpenDispute(activeContract.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF9F43]/45 bg-[#FF9F43]/10 hover:bg-[#FF9F43]/20 px-3 py-2 text-xs font-semibold text-[#FFB976] transition cursor-pointer"
                      >
                        <Scale className="w-3.5 h-3.5" />
                        Open Dispute
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Right Column: AI Contract Agent Assistant */}
          {activeContract && (
            <div className="xl:col-span-4 rounded-2xl border border-white/[0.08] bg-[#0E1019] flex flex-col max-h-[760px] shadow-sm">
              <div className="px-4 py-3.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-lg bg-indigo-600/20 border border-indigo-500/45 flex items-center justify-center">
                    <Bot className="w-4 h-4 text-[#00CFE8]" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-white">AI Contract Agent</div>
                    <div className="text-[10px] text-slate-400">
                      {activeContract.permissions.canEdit
                        ? 'Ask to revise budget, milestones, or legal clauses'
                        : 'Ask to review fairness, payouts, or clause risks'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {activeContract.messages.map((msg) => {
                  const isUserMsg = msg.role === 'USER';
                  const isSystemMsg = msg.role === 'SYSTEM';
                  if (isSystemMsg) {
                    return (
                      <div
                        key={msg.id}
                        className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-[11px] text-[#A9AEE0] text-center"
                      >
                        {msg.content}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isUserMsg ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
                          isUserMsg
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-[#282C47] border border-[#383E62] text-slate-300 rounded-bl-sm'
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  );
                })}
                {sendingAi && (
                  <div className="flex items-center gap-2 text-xs text-[#A9AEE0]">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#00CFE8]" />
                    Contract agent is analyzing...
                  </div>
                )}
              </div>

              {/* Quick Suggestions & Composer */}
              <div className="p-3.5 border-t border-white/[0.08] bg-[#0E1019] space-y-2.5 shrink-0">
                {latestAssistantPrompts.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {latestAssistantPrompts.slice(0, 3).map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={sendingAi}
                        onClick={() => void handleSendAiMessage(prompt)}
                        className="rounded-lg border border-[#3E446B] bg-[#22263F] hover:border-indigo-500 px-2.5 py-1 text-[10px] font-medium text-indigo-200 transition cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-end gap-2">
                  <textarea
                    rows={2}
                    value={aiInput}
                    onChange={(e) => setAiInput(e.target.value)}
                    onKeyDown={handleAiKeyDown}
                    placeholder={
                      activeContract.permissions.canEdit
                        ? 'e.g. "Change total budget to $5,000" or "Split Milestone 2"...'
                        : 'Ask AI to summarize payouts, risks, or IP terms...'
                    }
                    className="flex-1 resize-none rounded-xl border border-white/[0.08] bg-[#141727] px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={sendingAi || !aiInput.trim()}
                    onClick={() => void handleSendAiMessage()}
                    className="h-10 w-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 flex items-center justify-center text-white transition cursor-pointer shrink-0"
                  >
                    {sendingAi ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
