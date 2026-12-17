import { useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  FolderKanban,
  HelpCircle,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  Sparkles,
  Target,
  Users,
  XCircle,
} from 'lucide-react';
import type { FreelancerMatchedJob, MatchStatus } from '../types/matching';

export interface InvitationProposalPayload {
  proposedRate?: number | null;
  proposalType?: 'FIXED' | 'HOURLY';
  proposedTimeline?: string;
  proposalNote?: string;
}

interface FreelancerJobsWorkspaceProps {
  mode: 'jobs' | 'projects';
  jobs: FreelancerMatchedJob[];
  loading: boolean;
  respondingMatchId: string | null;
  searchQuery?: string;
  onRespondToInvitation: (
    matchId: string,
    action: 'ACCEPT' | 'DECLINE',
    proposal?: InvitationProposalPayload,
  ) => void | Promise<void>;
  onOpenChat: (conversationId?: string | null) => void;
  onOpenTeamChat?: (sessionId: string) => void;
  onSwitchMode?: (mode: 'jobs' | 'projects') => void;
}

type JobFilter = 'ALL' | 'INVITED' | 'ACCEPTED' | 'MATCHED';

const STATUS_PRIORITY: Record<MatchStatus, number> = {
  INVITED: 0,
  ACCEPTED: 1,
  SHORTLISTED: 2,
  SUGGESTED: 3,
  DECLINED: 4,
  DISMISSED: 5,
};

function formatPlatform(platform: string): string {
  return platform === 'mobile_app' ? 'Mobile App' : 'Website';
}

function formatClientType(clientType?: string | null): string | null {
  if (!clientType) return null;
  return clientType
    .toLowerCase()
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatDateLabel(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

export function FreelancerJobsWorkspace({
  mode,
  jobs,
  loading,
  respondingMatchId,
  searchQuery = '',
  onRespondToInvitation,
  onOpenChat,
  onOpenTeamChat,
  onSwitchMode,
}: FreelancerJobsWorkspaceProps) {
  const [filter, setFilter] = useState<JobFilter>('ALL');
  // Track explicit user toggles; INVITED cards default to expanded so freelancers see full scope before accepting.
  const [expandedOverrides, setExpandedOverrides] = useState<Record<string, boolean>>({});
  const [proposalOpenByMatch, setProposalOpenByMatch] = useState<Record<string, boolean>>({});
  const [proposalErrorByMatch, setProposalErrorByMatch] = useState<Record<string, string | null>>({});
  const [proposalDrafts, setProposalDrafts] = useState<
    Record<string, { rate: string; type: 'FIXED' | 'HOURLY'; timeline: string; note: string }>
  >({});

  function getProposalDraft(matchId: string) {
    return proposalDrafts[matchId] ?? { rate: '', type: 'FIXED' as const, timeline: '', note: '' };
  }

  function updateProposalDraft(
    matchId: string,
    patch: Partial<{ rate: string; type: 'FIXED' | 'HOURLY'; timeline: string; note: string }>,
  ) {
    setProposalDrafts((prev) => ({
      ...prev,
      [matchId]: { ...getProposalDraft(matchId), ...patch },
    }));
  }

  const isCardExpanded = (job: FreelancerMatchedJob): boolean => {
    if (typeof expandedOverrides[job.matchId] === 'boolean') {
      return expandedOverrides[job.matchId];
    }
    return job.status === 'INVITED' || mode === 'projects';
  };

  const toggleCardExpanded = (job: FreelancerMatchedJob) => {
    const next = !isCardExpanded(job);
    setExpandedOverrides((prev) => ({ ...prev, [job.matchId]: next }));
  };

  const baseJobs = useMemo(() => {
    const relevant =
      mode === 'projects'
        ? jobs.filter(
            (j) =>
              j.status === 'INVITED' || j.status === 'ACCEPTED' || j.status === 'DECLINED',
          )
        : jobs;

    return [...relevant].sort((a, b) => {
      const pa = STATUS_PRIORITY[a.status] ?? 9;
      const pb = STATUS_PRIORITY[b.status] ?? 9;
      if (pa !== pb) return pa - pb;
      return b.matchScore - a.matchScore;
    });
  }, [jobs, mode]);

  const counts = useMemo(
    () => ({
      all: baseJobs.length,
      invited: baseJobs.filter((j) => j.status === 'INVITED').length,
      accepted: baseJobs.filter((j) => j.status === 'ACCEPTED').length,
      matched: baseJobs.filter(
        (j) => j.status === 'SUGGESTED' || j.status === 'SHORTLISTED',
      ).length,
    }),
    [baseJobs],
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();

  const filteredJobs = useMemo(() => {
    return baseJobs.filter((job) => {
      if (filter === 'INVITED' && job.status !== 'INVITED') return false;
      if (filter === 'ACCEPTED' && job.status !== 'ACCEPTED') return false;
      if (
        filter === 'MATCHED' &&
        job.status !== 'SUGGESTED' &&
        job.status !== 'SHORTLISTED'
      ) {
        return false;
      }

      if (!normalizedSearch) return true;

      const haystack = [
        job.project.title,
        job.project.summary,
        job.project.problemStatement,
        job.project.clientName,
        job.project.companyName,
        job.project.category,
        ...(job.project.coreFeatures ?? []),
        ...(job.project.recommendedSkills ?? []),
        ...job.matchedSkills,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(normalizedSearch);
    });
  }, [baseJobs, filter, normalizedSearch]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-xs text-slate-400 pt-2">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
        <span>
          {mode === 'projects'
            ? 'Loading your invited and active projects...'
            : 'Loading AI-matched project briefs and invitations...'}
        </span>
      </div>
    );
  }

  if (baseJobs.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-6 text-center space-y-3">
        {mode === 'projects' ? (
          <FolderKanban className="w-8 h-8 text-indigo-400 mx-auto" />
        ) : (
          <Briefcase className="w-8 h-8 text-indigo-400 mx-auto" />
        )}
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-white">
            {mode === 'projects'
              ? 'No Project Invitations Yet'
              : 'No AI-Matched Project Briefs Yet'}
          </h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
            {mode === 'projects'
              ? 'When a client invites you to a project, the full project brief, features, and milestones will appear here so you can review what to build before accepting.'
              : 'Once a client approves a brief and runs AI matching or invites you, matching project briefs will appear here.'}
          </p>
        </div>
        {mode === 'projects' && jobs.length > 0 && onSwitchMode && (
          <button
            type="button"
            onClick={() => onSwitchMode('jobs')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            View Matched Jobs ({jobs.length})
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-2">
      {/* Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter('ALL')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === 'ALL'
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-indigo-500'
            }`}
          >
            All ({counts.all})
          </button>
          <button
            type="button"
            onClick={() => setFilter('INVITED')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === 'INVITED'
                ? 'border-[#FF9F43] bg-[#FF9F43]/20 text-[#FFB976]'
                : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-[#FF9F43]/60'
            }`}
          >
            Pending Invitations ({counts.invited})
          </button>
          <button
            type="button"
            onClick={() => setFilter('ACCEPTED')}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              filter === 'ACCEPTED'
                ? 'border-[#28C76F] bg-[#28C76F]/20 text-[#55E392]'
                : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-[#28C76F]/60'
            }`}
          >
            Accepted ({counts.accepted})
          </button>
          {mode === 'jobs' && (
            <button
              type="button"
              onClick={() => setFilter('MATCHED')}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                filter === 'MATCHED'
                  ? 'border-[#00CFE8] bg-[#00CFE8]/20 text-[#4CE4F7]'
                  : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-[#00CFE8]/60'
              }`}
            >
              AI Matches ({counts.matched})
            </button>
          )}
        </div>
      </div>

      {filteredJobs.length === 0 ? (
        <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-6 text-center text-xs text-slate-400">
          No project briefs match the selected filter.
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredJobs.map((job) => {
            const expanded = isCardExpanded(job);
            const coreFeatures = job.project.coreFeatures ?? [];
            const milestones = job.project.suggestedMilestones ?? [];
            const targetUsers = job.project.targetUsers ?? [];
            const recommendedSkills = job.project.recommendedSkills ?? [];
            const openQuestions = job.project.openQuestions ?? [];
            const fitHighlights = job.fitHighlights ?? [];
            const clientTypeLabel = formatClientType(job.project.clientType);
            const approvedLabel = formatDateLabel(job.project.approvedAt);
            const hasFullDetails = Boolean(
              job.project.problemStatement ||
                coreFeatures.length > 0 ||
                milestones.length > 0 ||
                targetUsers.length > 0 ||
                recommendedSkills.length > 0 ||
                openQuestions.length > 0,
            );

            return (
              <div
                key={job.matchId}
                className={`overflow-hidden rounded-xl border bg-[#0E1019] transition ${
                  job.status === 'INVITED'
                    ? 'border-[#FF9F43]/55 shadow-[0_8px_24px_rgba(255,159,67,0.08)]'
                    : 'border-white/[0.08]'
                }`}
              >
                {job.status === 'INVITED' && (
                  <div className="h-1 w-full bg-gradient-to-r from-[#FF9F43] via-[#7367F0] to-[#00CFE8]" />
                )}

                <div className="p-5 space-y-4">
                  {/* Card Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-white">{job.project.title}</h3>
                        {job.roleTitle && (
                          <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4CE4F7]">
                            Role: {job.roleTitle}
                            {job.teamRole?.allocatedBudget
                              ? ` · $${job.teamRole.allocatedBudget.toLocaleString('en-US')}`
                              : job.teamRole?.budgetSharePct
                                ? ` · ${job.teamRole.budgetSharePct}% share`
                                : ''}
                          </span>
                        )}
                        {job.status === 'INVITED' && (
                          <span className="rounded-full bg-[#FF9F43]/20 border border-[#FF9F43]/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FFB976]">
                            Client Invited You · Review Scope & Respond
                          </span>
                        )}
                        {job.status === 'ACCEPTED' && (
                          <span className="rounded-full bg-[#28C76F]/20 border border-[#28C76F]/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#55E392]">
                            Accepted · Chat Open
                          </span>
                        )}
                        {job.status === 'SHORTLISTED' && (
                          <span className="rounded-full bg-[#00CFE8]/20 border border-[#00CFE8]/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4CE4F7]">
                            Shortlisted by Client
                          </span>
                        )}
                        {job.status === 'DECLINED' && (
                          <span className="rounded-full bg-[#EA5455]/15 border border-[#EA5455]/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FCA5A5]">
                            Declined
                          </span>
                        )}
                        {job.project.platforms.map((platform) => (
                          <span
                            key={platform}
                            className="rounded-md bg-indigo-600/20 border border-indigo-500/40 px-2 py-0.5 text-[10.5px] font-medium text-[#E2DFFF]"
                          >
                            {formatPlatform(platform)}
                          </span>
                        ))}
                        {job.project.category && (
                          <span className="rounded-md bg-[#252942] border border-white/[0.08] px-2 py-0.5 text-[10.5px] font-medium text-[#A9AEE0]">
                            {job.project.category}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-slate-400">
                        <span className="inline-flex items-center gap-1.5 text-slate-300 font-medium">
                          <Building2 className="w-3.5 h-3.5 text-indigo-400" />
                          {job.project.companyName
                            ? `${job.project.companyName} (${job.project.clientName})`
                            : job.project.clientName}
                        </span>
                        {clientTypeLabel && <span>{clientTypeLabel}</span>}
                        {job.project.clientIndustry && <span>{job.project.clientIndustry}</span>}
                        {job.project.clientCountry && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {job.project.clientCountry}
                          </span>
                        )}
                        {approvedLabel && <span>Approved {approvedLabel}</span>}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="rounded-full bg-indigo-600/15 border border-indigo-500/40 px-3 py-1 text-xs font-bold text-indigo-200">
                        {job.matchScore}% Match
                      </span>
                    </div>
                  </div>

                  {/* Quick Key Metrics Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                    <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
                        <DollarSign className="w-3 h-3 text-[#55E392]" />
                        Client Target Budget
                      </div>
                      <div className="font-semibold text-[#55E392] mt-0.5">
                        {job.teamRole?.allocatedBudget
                          ? `$${job.teamRole.allocatedBudget.toLocaleString('en-US')} (${job.teamRole.title} · ${job.teamRole.budgetSharePct}% of ${job.project.clientTargetBudget || 'project'})`
                          : job.project.clientTargetBudget || 'Flexible'}
                      </div>
                      {job.project.estimatedBudgetRange && (
                        <div className="text-[10.5px] text-slate-400 mt-0.5">
                          Est. Market: {job.project.estimatedBudgetRange}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
                        <Clock className="w-3 h-3 text-[#00CFE8]" />
                        Expected Timeline
                      </div>
                      <div className="font-semibold text-white mt-0.5">
                        {job.project.estimatedTimeline || 'Flexible'}
                      </div>
                      {job.availabilitySummary && (
                        <div className="text-[10.5px] text-slate-400 mt-0.5 truncate">
                          {job.availabilitySummary}
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5">
                      <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-400">
                        <Sparkles className="w-3 h-3 text-indigo-400" />
                        Fit Breakdown
                      </div>
                      <div className="font-semibold text-slate-300 mt-0.5">
                        {typeof job.skillScore === 'number' ? (
                          <span>
                            Skills {job.skillScore}% · Rate {job.rateFitScore ?? 0}% · Avail{' '}
                            {job.availabilityScore ?? 0}%
                          </span>
                        ) : (
                          <span>{job.rateFitSummary}</span>
                        )}
                      </div>
                      {typeof job.skillScore === 'number' && (
                        <div className="text-[10.5px] text-slate-400 mt-0.5 truncate">
                          {job.rateFitSummary}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Project Summary */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      Project Overview
                    </div>
                    <p className="text-xs text-[#D5D9EE] leading-relaxed">{job.project.summary}</p>
                  </div>

                  {/* AI Fit Reason */}
                  <div className="rounded-xl border border-[#2F3452] bg-[#171A2D] px-3.5 py-2.5 space-y-2">
                    <p className="text-xs text-[#B8BEE8] leading-relaxed">{job.explanation}</p>
                    {fitHighlights.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {fitHighlights.map((hl) => (
                          <span
                            key={hl}
                            className="inline-flex items-center gap-1 rounded-md bg-[#252942] px-2 py-0.5 text-[10.5px] text-[#B8D7FF]"
                          >
                            <CheckCircle2 className="w-3 h-3 text-[#28C76F]" />
                            {hl}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Project Team Squad Preview */}
                  {job.hiringMode === 'TEAM' && (job.teamRoster?.length ?? 0) > 0 && (
                    <div className="rounded-xl border border-[#00CFE8]/30 bg-[#141A29] p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#4CE4F7]">
                          <Users className="w-3.5 h-3.5" />
                          Project Team Squad ({job.teamRoster?.length} Roles)
                        </span>
                        {job.status === 'ACCEPTED' && onOpenTeamChat && (
                          <button
                            type="button"
                            onClick={() => onOpenTeamChat(job.project.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-[#28C76F]/45 bg-[#28C76F]/15 hover:bg-[#28C76F]/25 px-2.5 py-1 text-[10.5px] font-semibold text-[#55E392] transition cursor-pointer"
                          >
                            <MessageSquare className="w-3 h-3" />
                            Open Team Room
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {job.teamRoster!.map((slot) => (
                          <div
                            key={slot.roleId}
                            className="rounded-lg border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-[11px] space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-white truncate">
                                {slot.roleTitle}
                              </span>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {slot.acceptedMembers.length}/{slot.headcount} filled
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {slot.acceptedMembers.map((member) => (
                                <span
                                  key={member.userId}
                                  className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                                    member.isSelf
                                      ? 'bg-indigo-600/25 border border-indigo-500/45 text-indigo-200'
                                      : 'bg-[#28C76F]/15 border border-[#28C76F]/35 text-[#55E392]'
                                  }`}
                                >
                                  {member.isSelf ? `${member.fullName} (You)` : member.fullName}
                                </span>
                              ))}
                              {slot.openSeats > 0 && (
                                <span className="rounded-md bg-white/[0.04] px-1.5 py-0.5 text-[10px] text-slate-400">
                                  {slot.openSeats} open
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Skills Summary */}
                  {(recommendedSkills.length > 0 ||
                    job.matchedSkills.length > 0 ||
                    job.missingSkills.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-slate-400 mr-1">Skills:</span>
                      {job.matchedSkills.map((s) => (
                        <span
                          key={`match-${s}`}
                          className="rounded-md bg-[#28C76F]/15 border border-[#28C76F]/35 px-2 py-0.5 text-[11px] font-medium text-[#55E392]"
                        >
                          ✓ {s}
                        </span>
                      ))}
                      {recommendedSkills
                        .filter(
                          (s) =>
                            !job.matchedSkills.some(
                              (m) => m.toLowerCase() === s.toLowerCase(),
                            ) &&
                            !job.missingSkills.some(
                              (m) => m.toLowerCase() === s.toLowerCase(),
                            ),
                        )
                        .map((s) => (
                          <span
                            key={`req-${s}`}
                            className="rounded-md bg-[#252942] border border-white/[0.08] px-2 py-0.5 text-[11px] text-slate-300"
                          >
                            {s}
                          </span>
                        ))}
                      {job.missingSkills.map((s) => (
                        <span
                          key={`gap-${s}`}
                          className="rounded-md bg-[#FF9F43]/10 border border-[#FF9F43]/30 px-2 py-0.5 text-[11px] text-[#FFB976]"
                        >
                          Requested: {s}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Full Project Details Toggle */}
                  {hasFullDetails && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => toggleCardExpanded(job)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3 py-1.5 text-[11.5px] font-semibold text-indigo-200 hover:text-white transition cursor-pointer"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#00CFE8]" />
                        {expanded
                          ? 'Hide Full Project Details'
                          : `View Full Project Details (${coreFeatures.length} features · ${milestones.length} milestones)`}
                        {expanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  )}

                  {/* Expanded Project Details (What to Build) */}
                  {expanded && hasFullDetails && (
                    <div className="space-y-4 rounded-xl border border-[#353A5C] bg-[#0E1019] p-4">
                      {job.project.problemStatement && (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            <Target className="w-3.5 h-3.5 text-indigo-400" />
                            Problem Statement
                          </div>
                          <p className="text-xs text-[#D5D9EE] leading-relaxed">
                            {job.project.problemStatement}
                          </p>
                        </div>
                      )}

                      {targetUsers.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            <Users className="w-3.5 h-3.5 text-[#00CFE8]" />
                            Target Users
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {targetUsers.map((userGroup) => (
                              <span
                                key={userGroup}
                                className="rounded-lg border border-white/[0.08] bg-[#0E1019] px-2.5 py-1 text-[11px] text-slate-300"
                              >
                                {userGroup}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {coreFeatures.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            What You Will Build · Core Features ({coreFeatures.length})
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                            {coreFeatures.map((feature) => (
                              <div
                                key={feature}
                                className="flex items-start gap-2 rounded-lg border border-[#2F3452] bg-[#0E1019] px-3 py-2 text-xs text-slate-300"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 text-[#28C76F] shrink-0 mt-0.5" />
                                <span>{feature}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {milestones.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            Suggested Milestones & Deliverables ({milestones.length})
                          </div>
                          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                            {milestones.map((ms, idx) => (
                              <div
                                key={`${ms.title}-${idx}`}
                                className="rounded-xl border border-[#2F3452] bg-[#0E1019] p-3.5 space-y-2"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="text-xs font-bold text-white">
                                    {idx + 1}. {ms.title}
                                  </div>
                                  <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/35 px-2 py-0.5 text-[10px] font-semibold text-[#4CE4F7] shrink-0">
                                    {ms.estimatedDuration}
                                  </span>
                                </div>
                                {ms.deliverables.length > 0 && (
                                  <div className="space-y-1">
                                    <div className="text-[10.5px] font-semibold text-slate-400">
                                      Deliverables
                                    </div>
                                    <ul className="space-y-1 text-[11px] text-slate-300">
                                      {ms.deliverables.map((del) => (
                                        <li key={del} className="flex items-start gap-1.5">
                                          <span className="text-indigo-400 mt-0.5">•</span>
                                          <span>{del}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {ms.acceptanceCriteria.length > 0 && (
                                  <div className="space-y-1 pt-1 border-t border-[#2B2F4A]">
                                    <div className="text-[10.5px] font-semibold text-slate-400">
                                      Acceptance Criteria
                                    </div>
                                    <ul className="space-y-1 text-[11px] text-[#A9AEE0]">
                                      {ms.acceptanceCriteria.map((ac) => (
                                        <li key={ac} className="flex items-start gap-1.5">
                                          <CheckCircle2 className="w-3 h-3 text-[#28C76F] shrink-0 mt-0.5" />
                                          <span>{ac}</span>
                                        </li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {openQuestions.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                            <HelpCircle className="w-3.5 h-3.5 text-[#FF9F43]" />
                            Open Questions to Clarify with Client
                          </div>
                          <ul className="space-y-1 text-xs text-slate-300">
                            {openQuestions.map((q) => (
                              <li key={q} className="flex items-start gap-2">
                                <span className="text-[#FF9F43]">•</span>
                                <span>{q}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Submitted Proposal Summary (when present) */}
                  {job.proposal &&
                    (job.proposal.proposedRate != null ||
                      Boolean(job.proposal.proposedTimeline) ||
                      Boolean(job.proposal.proposalNote)) && (
                    <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3 text-xs space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-semibold text-indigo-200">
                        <DollarSign className="w-3.5 h-3.5 text-[#55E392]" />
                        <span>Your Submitted Quote:</span>
                        {job.proposal.proposedRate != null ? (
                          <span className="text-[#55E392]">
                            ${job.proposal.proposedRate.toLocaleString('en-US')}{' '}
                            {job.proposal.proposalType === 'HOURLY' ? '/ hr' : '(Fixed)'}
                          </span>
                        ) : null}
                        {job.proposal.proposedTimeline ? (
                          <span className="text-slate-300">· {job.proposal.proposedTimeline}</span>
                        ) : null}
                      </div>
                      {job.proposal.proposalNote && (
                        <p className="text-[11px] text-slate-300 leading-relaxed">
                          {job.proposal.proposalNote}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Optional Rate Quote & Proposal Composer on INVITED cards */}
                  {job.status === 'INVITED' && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-300">
                          Optional Rate Quote &amp; Proposal
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setProposalOpenByMatch((prev) => ({
                              ...prev,
                              [job.matchId]: !prev[job.matchId],
                            }))
                          }
                          className="text-[11px] font-semibold text-[#4CE4F7] hover:underline cursor-pointer"
                        >
                          {proposalOpenByMatch[job.matchId]
                            ? 'Hide Quote Form'
                            : '+ Attach Rate Quote / Proposal'}
                        </button>
                      </div>

                      {proposalOpenByMatch[job.matchId] && (
                        <div className="space-y-2 pt-1">
                          <div className="grid sm:grid-cols-3 gap-2.5 text-xs">
                            <div className="flex gap-1.5">
                              <input
                                type="number"
                                min={1}
                                value={getProposalDraft(job.matchId).rate}
                                onChange={(e) => {
                                  setProposalErrorByMatch((prev) => ({
                                    ...prev,
                                    [job.matchId]: null,
                                  }));
                                  updateProposalDraft(job.matchId, { rate: e.target.value });
                                }}
                                placeholder="Quote ($)"
                                className="w-full rounded-lg border border-white/[0.08] bg-[#131622] px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                              />
                              <select
                                value={getProposalDraft(job.matchId).type}
                                onChange={(e) =>
                                  updateProposalDraft(job.matchId, {
                                    type: e.target.value as 'FIXED' | 'HOURLY',
                                  })
                                }
                                className="rounded-lg border border-white/[0.08] bg-[#131622] px-2 py-1.5 text-[11px] text-white"
                              >
                                <option value="FIXED">Fixed</option>
                                <option value="HOURLY">/ hr</option>
                              </select>
                            </div>
                            <input
                              type="text"
                              value={getProposalDraft(job.matchId).timeline}
                              onChange={(e) =>
                                updateProposalDraft(job.matchId, { timeline: e.target.value })
                              }
                              placeholder="Proposed timeline (e.g. 3 weeks)"
                              className="rounded-lg border border-white/[0.08] bg-[#131622] px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                            />
                            <input
                              type="text"
                              value={getProposalDraft(job.matchId).note}
                              onChange={(e) =>
                                updateProposalDraft(job.matchId, { note: e.target.value })
                              }
                              placeholder="Brief approach / cover note"
                              className="rounded-lg border border-white/[0.08] bg-[#131622] px-2.5 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                          {proposalErrorByMatch[job.matchId] && (
                            <div className="text-[11px] text-rose-300">
                              {proposalErrorByMatch[job.matchId]}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Invitation / Chat Footer Actions */}
                  {(job.status === 'INVITED' || job.status === 'ACCEPTED') && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#2E3350]">
                      <span className="text-[11px] text-slate-400">
                        {job.status === 'INVITED'
                          ? 'Review the features and milestones above before accepting or declining.'
                          : 'Invitation accepted — collaborate directly with the client in live chat.'}
                      </span>

                      <div className="flex flex-wrap items-center gap-2">
                        {job.roleTitle && (
                          <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#4CE4F7]">
                            Role: {job.roleTitle}
                            {job.teamRole?.allocatedBudget
                              ? ` · $${job.teamRole.allocatedBudget.toLocaleString('en-US')}`
                              : job.teamRole?.budgetSharePct
                                ? ` · ${job.teamRole.budgetSharePct}% share`
                                : ''}
                          </span>
                        )}
                        {job.status === 'INVITED' && (
                          <>
                            <button
                              type="button"
                              disabled={respondingMatchId === job.matchId}
                              onClick={() => void onRespondToInvitation(job.matchId, 'DECLINE')}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-[#EA5455]/45 bg-[#EA5455]/10 hover:bg-[#EA5455]/20 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-[#FCA5A5] transition cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Decline
                            </button>
                            <button
                              type="button"
                              disabled={respondingMatchId === job.matchId}
                              onClick={() => {
                                const draft = getProposalDraft(job.matchId);
                                const rawRate = draft.rate.trim();
                                const parsedRate = rawRate ? Number(rawRate) : NaN;
                                if (rawRate && (!Number.isFinite(parsedRate) || Math.round(parsedRate) < 1)) {
                                  setProposalOpenByMatch((prev) => ({
                                    ...prev,
                                    [job.matchId]: true,
                                  }));
                                  setProposalErrorByMatch((prev) => ({
                                    ...prev,
                                    [job.matchId]: 'Enter a whole-dollar quote of at least $1, or leave the rate blank.',
                                  }));
                                  return;
                                }
                                setProposalErrorByMatch((prev) => ({
                                  ...prev,
                                  [job.matchId]: null,
                                }));
                                const roundedRate =
                                  rawRate && Number.isFinite(parsedRate) ? Math.round(parsedRate) : null;
                                const hasQuote =
                                  roundedRate !== null ||
                                  draft.timeline.trim().length > 0 ||
                                  draft.note.trim().length > 0;
                                void onRespondToInvitation(
                                  job.matchId,
                                  'ACCEPT',
                                  hasQuote
                                    ? {
                                        proposedRate: roundedRate,
                                        proposalType: draft.type,
                                        proposedTimeline: draft.timeline.trim() || undefined,
                                        proposalNote: draft.note.trim() || undefined,
                                      }
                                    : undefined,
                                );
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#28C76F] hover:bg-[#22B362] disabled:opacity-50 px-3.5 py-1.5 text-xs font-bold text-[#0B1E13] transition cursor-pointer"
                            >
                              {respondingMatchId === job.matchId ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              Accept Invitation & Open Chat
                            </button>
                          </>
                        )}
                        {job.status === 'ACCEPTED' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onOpenChat(job.conversationId)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              Open Chat with Client
                            </button>
                            {job.hiringMode === 'TEAM' && onOpenTeamChat && (
                              <button
                                type="button"
                                onClick={() => onOpenTeamChat(job.project.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#00CFE8]/45 bg-[#00CFE8]/15 hover:bg-[#00CFE8]/25 px-3.5 py-1.5 text-xs font-semibold text-[#4CE4F7] transition cursor-pointer"
                              >
                                <Users className="w-3.5 h-3.5" />
                                Team Room
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
