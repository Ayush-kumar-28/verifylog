import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  Filter,
  Github,
  Layers,
  Lightbulb,
  Loader2,
  MapPin,
  MessageSquare,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { apiRequest, toSafeHttpUrl } from '../lib/api';
import { FreelancerAvatar } from './FreelancerAvatar';
import { FreelancerCover } from './FreelancerCover';
import type { AvailabilityStatus } from '../types/auth';
import type {
  ApprovedBriefSummary,
  DirectoryFreelancer,
  FreelancerMatchRecord,
  HiringMode,
  MatchStatus,
} from '../types/matching';

interface FindFreelancersWorkspaceProps {
  initialSessionId?: string | null;
  initialRoleId?: string | null;
  initialMode?: 'ai-match' | 'all-freelancers';
  searchQuery?: string;
  onOpenIdeaExplain?: () => void;
  onOpenChat?: (conversationId?: string | null) => void;
  onOpenTeamChat?: (sessionId: string) => void;
}

const AVAILABILITY_LABEL: Record<AvailabilityStatus, { label: string; className: string }> = {
  AVAILABLE: {
    label: 'Available',
    className: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/40',
  },
  PARTIALLY_AVAILABLE: {
    label: 'Partial Availability',
    className: 'bg-[#FF9F43]/15 text-[#FFB976] border-[#FF9F43]/40',
  },
  UNAVAILABLE: {
    label: 'Unavailable',
    className: 'bg-[#EA5455]/15 text-[#FCA5A5] border-[#EA5455]/40',
  },
};

const MATCH_STATUS_BADGE: Record<MatchStatus, { label: string; className: string }> = {
  SUGGESTED: {
    label: 'AI Recommended',
    className: 'bg-indigo-600/20 text-indigo-200 border-indigo-500/45',
  },
  SHORTLISTED: {
    label: 'Shortlisted',
    className: 'bg-[#00CFE8]/20 text-[#4CE4F7] border-[#00CFE8]/45',
  },
  INVITED: {
    label: 'Invited (Pending)',
    className: 'bg-[#FF9F43]/20 text-[#FFB976] border-[#FF9F43]/45',
  },
  ACCEPTED: {
    label: 'Accepted · Chat Open',
    className: 'bg-[#28C76F]/20 text-[#55E392] border-[#28C76F]/45',
  },
  DECLINED: {
    label: 'Declined',
    className: 'bg-[#EA5455]/15 text-[#FCA5A5] border-[#EA5455]/40',
  },
  DISMISSED: {
    label: 'Dismissed',
    className: 'bg-[#363B59] text-slate-400 border-[#4B5178]',
  },
};

interface EditableRoleDraft {
  id?: string;
  title: string;
  responsibilities: string;
  skillsText: string;
  budgetSharePct: number;
  headcount: number;
}

const ROLE_PRESETS: Array<{ title: string; skills: string; responsibilities: string }> = [
  {
    title: 'Frontend Developer',
    skills: 'React, TypeScript, Tailwind CSS',
    responsibilities: 'Build responsive UI components, client flows, and API integration.',
  },
  {
    title: 'Backend Developer',
    skills: 'Node.js, PostgreSQL, REST APIs',
    responsibilities: 'Design database schema, authentication, business logic, and APIs.',
  },
  {
    title: 'Mobile App Developer',
    skills: 'React Native, TypeScript, iOS, Android',
    responsibilities: 'Develop mobile screens, state sync, and app builds.',
  },
  {
    title: 'UI/UX Designer',
    skills: 'Figma, UI/UX Design, Design Systems',
    responsibilities: 'Design wireframes, interactive prototypes, and component tokens.',
  },
  {
    title: 'QA & DevOps Engineer',
    skills: 'Playwright, Docker, CI/CD',
    responsibilities: 'Automate end-to-end testing, deployment pipelines, and staging checks.',
  },
];

function formatPlatform(platform: string): string {
  return platform === 'mobile_app' ? 'Mobile App' : 'Website';
}

export function FindFreelancersWorkspace({
  initialSessionId = null,
  initialRoleId = null,
  initialMode = 'all-freelancers',
  searchQuery = '',
  onOpenIdeaExplain,
  onOpenChat,
  onOpenTeamChat,
}: FindFreelancersWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<'ai-match' | 'all-freelancers'>(
    initialSessionId ? initialMode : 'all-freelancers',
  );
  const [sessions, setSessions] = useState<ApprovedBriefSummary[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(initialSessionId);
  const [selectedSession, setSelectedSession] = useState<ApprovedBriefSummary | null>(null);
  const [matches, setMatches] = useState<FreelancerMatchRecord[]>([]);
  const [matchingProvider, setMatchingProvider] = useState<string | null>(null);
  const [totalEvaluated, setTotalEvaluated] = useState<number | null>(null);

  const [freelancers, setFreelancers] = useState<DirectoryFreelancer[]>([]);
  const [availableSkills, setAvailableSkills] = useState<string[]>([]);
  const [totalDirectoryCount, setTotalDirectoryCount] = useState<number>(0);

  const [localSearch, setLocalSearch] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'ALL' | AvailabilityStatus>('ALL');
  const [skillFilter, setSkillFilter] = useState('');
  const [maxRateFilter, setMaxRateFilter] = useState('');

  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [loadingMatches, setLoadingMatches] = useState(false);
  const [runningAiMatch, setRunningAiMatch] = useState(false);
  const [planningTeam, setPlanningTeam] = useState(false);
  const [savingTeam, setSavingTeam] = useState(false);
  const [invitingProfileId, setInvitingProfileId] = useState<string | null>(null);
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [showRoleEditor, setShowRoleEditor] = useState(false);
  const [teamPlanRationale, setTeamPlanRationale] = useState<string | null>(null);
  const [draftRoles, setDraftRoles] = useState<EditableRoleDraft[]>([]);
  const [updatingMatchId, setUpdatingMatchId] = useState<string | null>(null);
  const [hiddenMatchIds, setHiddenMatchIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const matchRequestSeqRef = useRef(0);
  const allowAllRolesRef = useRef(false);
  const appliedInitialRoleKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialSessionId) {
      setSelectedSessionId(initialSessionId);
      setActiveTab(initialMode);
    } else {
      setSelectedSessionId(null);
      setActiveTab(initialMode);
    }
  }, [initialSessionId, initialMode]);

  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    try {
      const res = await apiRequest<{
        freelancers: DirectoryFreelancer[];
        totalCount: number;
        availableSkills: string[];
      }>('/matching/freelancers');
      setFreelancers(res.freelancers);
      setTotalDirectoryCount(res.totalCount);
      setAvailableSkills(res.availableSkills);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load freelancer directory');
    } finally {
      setLoadingDirectory(false);
    }
  }, []);

  const loadApprovedSessions = useCallback(async () => {
    setLoadingSessions(true);
    try {
      const res = await apiRequest<{ sessions: ApprovedBriefSummary[] }>('/matching/sessions');
      setSessions(res.sessions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load approved project briefs');
    } finally {
      setLoadingSessions(false);
    }
  }, []);

  const runAiMatching = useCallback(
    async (sessionId: string, requestId?: number, teamRoleIdOverride?: string | null) => {
      const activeReqId = requestId ?? ++matchRequestSeqRef.current;
      setRunningAiMatch(true);
      setError(null);
      try {
        const res = await apiRequest<{
          session: ApprovedBriefSummary;
          matches: FreelancerMatchRecord[];
          activeRoleId?: string | null;
          aiProvider: string;
          totalEvaluated: number;
        }>(`/matching/sessions/${sessionId}/run`, {
          method: 'POST',
          body: JSON.stringify(
            teamRoleIdOverride ? { teamRoleId: teamRoleIdOverride } : {},
          ),
        });
        if (matchRequestSeqRef.current !== activeReqId) return;
        setSelectedSession(res.session);
        setMatches(res.matches);
        if (teamRoleIdOverride || res.activeRoleId) {
          allowAllRolesRef.current = false;
          setSelectedRoleId(teamRoleIdOverride ?? res.activeRoleId ?? null);
        }
        setHiddenMatchIds([]);
        setMatchingProvider(res.aiProvider);
        setTotalEvaluated(res.totalEvaluated);
        setSessions((prev) =>
          prev.map((s) =>
            s.id === res.session.id ? { ...res.session, matchCount: res.matches.length } : s,
          ),
        );
      } catch (err) {
        if (matchRequestSeqRef.current !== activeReqId) return;
        setError(err instanceof Error ? err.message : 'Failed to run AI Freelancer Matching');
      } finally {
        if (matchRequestSeqRef.current === activeReqId) {
          setRunningAiMatch(false);
        }
      }
    },
    [],
  );

  const loadSessionMatches = useCallback(
    async (sessionId: string, autoRunIfEmpty: boolean) => {
      const reqId = ++matchRequestSeqRef.current;
      setLoadingMatches(true);
      setError(null);
      try {
        const res = await apiRequest<{
          session: ApprovedBriefSummary;
          matches: FreelancerMatchRecord[];
        }>(`/matching/sessions/${sessionId}`);
        if (matchRequestSeqRef.current !== reqId) return;
        setSelectedSession(res.session);
        setMatches(res.matches);
        setMatchingProvider(res.matches[0]?.aiProvider ?? null);
        const missingInitialRoleMatches =
          Boolean(initialRoleId) &&
          res.session.teamRoles?.some((r) => r.id === initialRoleId) &&
          !res.matches.some((m) => m.teamRoleId === initialRoleId);
        if (autoRunIfEmpty && (res.matches.length === 0 || missingInitialRoleMatches)) {
          await runAiMatching(sessionId, reqId, initialRoleId);
        }
      } catch (err) {
        if (matchRequestSeqRef.current !== reqId) return;
        setError(err instanceof Error ? err.message : 'Failed to load matches for project brief');
      } finally {
        if (matchRequestSeqRef.current === reqId) {
          setLoadingMatches(false);
        }
      }
    },
    [runAiMatching, initialRoleId],
  );

  useEffect(() => {
    void loadDirectory();
    void loadApprovedSessions();
  }, [loadDirectory, loadApprovedSessions]);

  useEffect(() => {
    setHiddenMatchIds([]);
    allowAllRolesRef.current = false;
    appliedInitialRoleKeyRef.current = null;
    setSelectedRoleId(initialRoleId ?? null);
    setTeamPlanRationale(null);
    setShowRoleEditor(false);
  }, [selectedSessionId, initialRoleId]);

  useEffect(() => {
    const roles = selectedSession?.teamRoles ?? [];
    setDraftRoles(
      roles.map((r) => ({
        id: r.id,
        title: r.title,
        responsibilities: r.responsibilities,
        skillsText: r.requiredSkills.join(', '),
        budgetSharePct: r.budgetSharePct,
        headcount: r.headcount ?? 1,
      })),
    );
    if (roles.length > 0) {
      const initialKey =
        selectedSession && initialRoleId ? `${selectedSession.id}:${initialRoleId}` : null;
      const shouldApplyInitialRole =
        Boolean(initialKey) &&
        appliedInitialRoleKeyRef.current !== initialKey &&
        roles.some((r) => r.id === initialRoleId);

      if (shouldApplyInitialRole && initialRoleId && initialKey) {
        appliedInitialRoleKeyRef.current = initialKey;
        allowAllRolesRef.current = false;
        setSelectedRoleId(initialRoleId);
        return;
      }

      setSelectedRoleId((curr) => {
        if (curr && roles.some((r) => r.id === curr)) return curr;
        if (allowAllRolesRef.current) return null;
        return roles[0].id;
      });
    } else {
      setSelectedRoleId(null);
    }
  }, [selectedSession, initialRoleId]);

  async function handlePlanTeam(mode: 'AUTO' | HiringMode) {
    if (!selectedSession) return;
    setPlanningTeam(true);
    setError(null);
    try {
      const res = await apiRequest<{
        session: ApprovedBriefSummary;
        matches?: FreelancerMatchRecord[];
        hiringMode: HiringMode;
        recommendedMode: HiringMode;
        planRationale: string;
      }>(`/matching/sessions/${selectedSession.id}/team/plan`, {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      setSelectedSession(res.session);
      if (Array.isArray(res.matches)) {
        setMatches(res.matches);
      }
      setTeamPlanRationale(res.planRationale);
      setSessions((prev) =>
        prev.map((s) => (s.id === res.session.id ? { ...s, ...res.session } : s)),
      );
      const firstRoleId = res.session.teamRoles?.[0]?.id ?? null;
      allowAllRolesRef.current = false;
      setSelectedRoleId(firstRoleId);
      setShowRoleEditor(res.hiringMode === 'TEAM' && (res.session.teamRoles?.length ?? 0) > 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate team plan');
    } finally {
      setPlanningTeam(false);
    }
  }

  async function handleSaveCustomTeam() {
    if (!selectedSession || draftRoles.length === 0) return;
    setSavingTeam(true);
    setError(null);
    try {
      const hiringMode: HiringMode =
        draftRoles.length > 1 || (draftRoles[0]?.headcount ?? 1) > 1 ? 'TEAM' : 'SINGLE';
      const res = await apiRequest<{
        session: ApprovedBriefSummary;
        matches?: FreelancerMatchRecord[];
      }>(`/matching/sessions/${selectedSession.id}/team`, {
        method: 'PUT',
        body: JSON.stringify({
          hiringMode,
          roles: draftRoles.map((r) => ({
            ...(r.id ? { id: r.id } : {}),
            title: r.title.trim() || 'Specialist',
            responsibilities: r.responsibilities.trim(),
            requiredSkills: r.skillsText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            budgetSharePct: Math.max(1, Number(r.budgetSharePct) || 25),
            headcount: Math.max(1, Math.min(5, Math.round(Number(r.headcount) || 1))),
          })),
        }),
      });
      setSelectedSession(res.session);
      if (Array.isArray(res.matches)) {
        setMatches(res.matches);
      }
      setSessions((prev) =>
        prev.map((s) => (s.id === res.session.id ? { ...s, ...res.session } : s)),
      );
      setShowRoleEditor(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save team roles');
    } finally {
      setSavingTeam(false);
    }
  }

  async function handleInviteFromDirectory(freelancerProfileId: string) {
    if (!selectedSession) return;
    const targetRoleId =
      selectedRoleId ??
      (selectedSession.hiringMode === 'TEAM'
        ? selectedSession.teamRoles?.[0]?.id ?? null
        : null);
    setInvitingProfileId(freelancerProfileId);
    setError(null);
    try {
      const res = await apiRequest<{ match: FreelancerMatchRecord }>(
        `/matching/sessions/${selectedSession.id}/invite-freelancer`,
        {
          method: 'POST',
          body: JSON.stringify({
            freelancerProfileId,
            teamRoleId: targetRoleId,
            status: 'INVITED',
          }),
        },
      );
      setMatches((prev) => {
        const exists = prev.some((m) => m.id === res.match.id);
        const nextMatches = exists
          ? prev.map((m) => (m.id === res.match.id ? res.match : m))
          : [res.match, ...prev];
        setSessions((sessPrev) =>
          sessPrev.map((s) =>
            s.id === selectedSession.id ? { ...s, matchCount: nextMatches.length } : s,
          ),
        );
        return nextMatches;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to invite freelancer');
    } finally {
      setInvitingProfileId(null);
    }
  }

  useEffect(() => {
    if (!selectedSessionId) {
      matchRequestSeqRef.current += 1;
      setSelectedSession(null);
      setMatches([]);
      setMatchingProvider(null);
      setTotalEvaluated(null);
      setLoadingMatches(false);
      setRunningAiMatch(false);
      return;
    }
    void loadSessionMatches(selectedSessionId, activeTab === 'ai-match');
  }, [selectedSessionId, activeTab, loadSessionMatches]);

  async function handleRunAllTeamMatching() {
    if (!selectedSession) return;
    setRunningAiMatch(true);
    setError(null);
    try {
      const res = await apiRequest<{
        session: ApprovedBriefSummary;
        matches: FreelancerMatchRecord[];
        totalEvaluated: number;
      }>(`/matching/sessions/${selectedSession.id}/run-all`, {
        method: 'POST',
      });
      setSelectedSession(res.session);
      setMatches(res.matches);
      setHiddenMatchIds([]);
      setTotalEvaluated(res.totalEvaluated);
      allowAllRolesRef.current = true;
      setSelectedRoleId(null);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === res.session.id ? { ...res.session, matchCount: res.matches.length } : s,
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to match all team roles');
    } finally {
      setRunningAiMatch(false);
    }
  }

  async function handleAssignMatchRole(matchId: string, nextRoleId: string | null) {
    setUpdatingMatchId(matchId);
    setError(null);
    try {
      const res = await apiRequest<{ match: FreelancerMatchRecord }>(
        `/matching/matches/${matchId}/role`,
        {
          method: 'PATCH',
          body: JSON.stringify({ teamRoleId: nextRoleId }),
        },
      );
      setMatches((prev) => prev.map((m) => (m.id === matchId ? res.match : m)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign team role');
    } finally {
      setUpdatingMatchId(null);
    }
  }

  async function handleUpdateMatchStatus(
    matchId: string,
    status: MatchStatus,
    teamRoleId?: string | null,
  ) {
    setUpdatingMatchId(matchId);
    setError(null);
    try {
      const res = await apiRequest<{ match: FreelancerMatchRecord }>(
        `/matching/matches/${matchId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            ...(teamRoleId !== undefined ? { teamRoleId } : {}),
          }),
        },
      );
      setMatches((prev) => {
        if (status === 'DISMISSED') {
          return prev.filter((m) => m.id !== matchId);
        }
        return prev.map((m) => (m.id === matchId ? res.match : m));
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update freelancer status');
    } finally {
      setUpdatingMatchId(null);
    }
  }

  function handleHideMatchTemporarily(matchId: string) {
    setHiddenMatchIds((prev) => (prev.includes(matchId) ? prev : [...prev, matchId]));
  }

  const effectiveSearch = (localSearch || searchQuery).trim().toLowerCase();

  const filteredDirectory = useMemo(() => {
    const maxRate = Number(maxRateFilter);
    const hasMaxRate = Number.isFinite(maxRate) && maxRate > 0;
    const normalizedSkill = skillFilter.trim().toLowerCase();

    return freelancers.filter((f) => {
      if (availabilityFilter !== 'ALL' && f.availabilityStatus !== availabilityFilter) {
        return false;
      }
      if (normalizedSkill) {
        const hit = f.skills.some((s) => s.toLowerCase().includes(normalizedSkill));
        if (!hit) return false;
      }
      if (hasMaxRate && (f.hourlyRateMin ?? 0) > maxRate) {
        return false;
      }
      if (effectiveSearch) {
        const haystack = [
          f.fullName,
          f.headline,
          f.bio,
          f.location,
          ...f.skills,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(effectiveSearch)) return false;
      }
      return true;
    });
  }, [freelancers, availabilityFilter, skillFilter, maxRateFilter, effectiveSearch]);

  const matchByProfileId = useMemo(
    () => new Map(matches.map((m) => [m.freelancerProfileId, m])),
    [matches],
  );

  const activeTeamRoles = selectedSession?.teamRoles ?? [];
  const selectedRole = useMemo(
    () => activeTeamRoles.find((r) => r.id === selectedRoleId) ?? null,
    [activeTeamRoles, selectedRoleId],
  );

  const visibleMatches = useMemo(() => {
    return matches.filter((m) => {
      if (hiddenMatchIds.includes(m.id)) return false;
      if (
        selectedSession?.hiringMode === 'TEAM' &&
        selectedRoleId &&
        m.teamRoleId &&
        m.teamRoleId !== selectedRoleId
      ) {
        return false;
      }
      return true;
    });
  }, [matches, hiddenMatchIds, selectedSession?.hiringMode, selectedRoleId]);

  const filteredMatches = useMemo(() => {
    if (!effectiveSearch) return visibleMatches;
    return visibleMatches.filter((m) => {
      const f = m.freelancer;
      const haystack = [
        f?.fullName,
        f?.headline,
        f?.location,
        m.explanation,
        ...(f?.skills ?? []),
        ...m.matchedSkills,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(effectiveSearch);
    });
  }, [visibleMatches, effectiveSearch]);

  function handleSelectSession(sessionId: string) {
    if (!sessionId) {
      setSelectedSessionId(null);
      setActiveTab('all-freelancers');
      return;
    }
    setSelectedSessionId(sessionId);
    setActiveTab('ai-match');
  }

  return (
    <div className="space-y-5">
      {/* Header & Mode Switcher */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">Find Freelancers</h2>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Browse verified freelancer profiles or select an approved project brief to match specialists or assemble a team.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-col gap-1 min-w-[240px]">
              <label
                htmlFor="brief-selector"
                className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400"
              >
                Approved Project Brief
              </label>
              <select
                id="brief-selector"
                value={selectedSessionId ?? ''}
                onChange={(e) => handleSelectSession(e.target.value)}
                disabled={loadingSessions}
                className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="">All Freelancers (No Brief Selected)</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.projectTitle} {s.matchCount ? `(${s.matchCount} matches)` : ''}
                  </option>
                ))}
              </select>
            </div>

            {onOpenIdeaExplain && sessions.length === 0 && !loadingSessions && (
              <button
                type="button"
                onClick={onOpenIdeaExplain}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                Scope & Approve a Brief
              </button>
            )}
          </div>
        </div>

        {/* Dual Option Tabs: Option 1 (AI Matched) & Option 2 (All Freelancers List) */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
          <div className="inline-flex rounded-xl bg-[#0E1019] p-1 border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setActiveTab('ai-match')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === 'ai-match'
                  ? 'bg-indigo-600 text-white shadow-[0_4px_14px_rgba(115,103,240,0.35)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Find Freelancers (AI Match)
              {selectedSessionId && visibleMatches.length > 0 && (
                <span className="rounded-full bg-black/25 px-2 py-0.5 text-[10px]">
                  {visibleMatches.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('all-freelancers')}
              className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                activeTab === 'all-freelancers'
                  ? 'bg-indigo-600 text-white shadow-[0_4px_14px_rgba(115,103,240,0.35)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              All Freelancer Profiles ({totalDirectoryCount})
            </button>
          </div>

          {selectedSession && activeTab === 'ai-match' && (
            <div className="flex flex-wrap items-center gap-2">
              {hiddenMatchIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHiddenMatchIds([])}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:bg-[#2B2F4A] px-3 py-2 text-xs font-semibold text-indigo-200 transition cursor-pointer"
                >
                  Show hidden ({hiddenMatchIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => void runAiMatching(selectedSession.id, undefined, selectedRoleId)}
                disabled={runningAiMatch}
                className="inline-flex items-center gap-2 rounded-xl bg-[#28C76F] hover:bg-[#22B362] disabled:opacity-60 px-4 py-2 text-xs font-semibold text-[#0D1F15] shadow-[0_4px_14px_rgba(40,199,111,0.3)] transition cursor-pointer"
              >
                {runningAiMatch ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {selectedRole
                  ? `Run AI Match · ${selectedRole.title}`
                  : matches.length > 0
                    ? 'Re-run AI Matching'
                    : 'Run AI Matching'}
              </button>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-[#EA5455]/40 bg-[#EA5455]/10 px-4 py-3 text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      {/* Selected Approved Project Brief Summary */}
      {selectedSession && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#55E392]">
                  Approved Project Brief
                </span>
                {selectedSession.platforms.map((p) => (
                  <span
                    key={p}
                    className="rounded-md bg-indigo-600/20 border border-indigo-500/40 px-2 py-0.5 text-[10.5px] font-medium text-[#E2DFFF]"
                  >
                    {formatPlatform(p)}
                  </span>
                ))}
                {matchingProvider && (
                  <span className="rounded-md bg-[#2E3352] border border-white/[0.08] px-2 py-0.5 text-[10.5px] font-medium text-[#A9AEE0]">
                    Agent: {matchingProvider}
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-white mt-1">
                {selectedSession.projectTitle}
              </h3>
              <p className="text-xs text-slate-300 mt-1 leading-relaxed max-w-3xl">
                {selectedSession.summary}
              </p>
            </div>

            <div className="flex flex-wrap gap-3 text-xs">
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Client Target Budget
                </div>
                <div className="font-semibold text-[#55E392] mt-0.5">
                  {selectedSession.clientTargetBudget || 'Flexible'}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">
                  Timeline
                </div>
                <div className="font-semibold text-white mt-0.5">
                  {selectedSession.estimatedTimeline || 'Flexible'}
                </div>
              </div>
            </div>
          </div>

          {selectedSession.recommendedSkills.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[11px] text-slate-400 mr-1">Required skills:</span>
              {selectedSession.recommendedSkills.map((skill, skillIdx) => (
                <span
                  key={`${skill}-${skillIdx}`}
                  className="rounded-lg bg-[#2A2F4D] border border-white/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-slate-300"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          {/* Hiring Strategy & Team Builder */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-4 space-y-3 mt-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#00CFE8]" />
                  <span className="text-xs font-bold text-white">
                    Hiring Mode &amp; Project Team Builder
                  </span>
                  <span className="rounded-full border border-indigo-500/45 bg-indigo-600/15 px-2 py-0.5 text-[10px] font-semibold text-indigo-200">
                    {selectedSession.hiringMode === 'TEAM'
                      ? `Team · ${activeTeamRoles.length || 'Multi'} Roles`
                      : 'Single Freelancer'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {teamPlanRationale ||
                    'Choose one full-stack freelancer or build a tailored multi-role squad matched to your scope & budget.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={planningTeam}
                  onClick={() => void handlePlanTeam('SINGLE')}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    selectedSession.hiringMode !== 'TEAM'
                      ? 'border-[#28C76F] bg-[#28C76F]/15 text-[#55E392]'
                      : 'border-white/[0.08] bg-[#131622] text-slate-300 hover:border-indigo-500'
                  }`}
                >
                  Single Freelancer
                </button>
                <button
                  type="button"
                  disabled={planningTeam}
                  onClick={() => void handlePlanTeam('TEAM')}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    selectedSession.hiringMode === 'TEAM'
                      ? 'border-[#00CFE8] bg-[#00CFE8]/15 text-[#4CE4F7]'
                      : 'border-white/[0.08] bg-[#131622] text-slate-300 hover:border-[#00CFE8]'
                  }`}
                >
                  Build a Team
                </button>
                <button
                  type="button"
                  disabled={planningTeam}
                  onClick={() => void handlePlanTeam('AUTO')}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                >
                  {planningTeam ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  AI Recommend Plan
                </button>
                {selectedSession.hiringMode === 'TEAM' && (
                  <button
                    type="button"
                    disabled={runningAiMatch}
                    onClick={() => void handleRunAllTeamMatching()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#00CFE8]/45 bg-[#00CFE8]/15 hover:bg-[#00CFE8]/25 disabled:opacity-50 px-3 py-1.5 text-[11px] font-semibold text-[#4CE4F7] cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Match All Roles
                  </button>
                )}
                {selectedSession.hiringMode === 'TEAM' && onOpenTeamChat && (
                  <button
                    type="button"
                    onClick={() => onOpenTeamChat(selectedSession.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#28C76F]/45 bg-[#28C76F]/15 hover:bg-[#28C76F]/25 px-3 py-1.5 text-[11px] font-semibold text-[#55E392] cursor-pointer"
                  >
                    <MessageSquare className="w-3 h-3" />
                    Team Chat
                  </button>
                )}
                {activeTeamRoles.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowRoleEditor((v) => !v)}
                    className="rounded-lg border border-white/[0.08] bg-[#131622] hover:border-indigo-500 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 cursor-pointer"
                  >
                    {showRoleEditor ? 'Done Editing' : 'Customize Roles'}
                  </button>
                )}
              </div>
            </div>

            {/* Active Role Selector Pills */}
            {activeTeamRoles.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {selectedSession.hiringMode === 'TEAM' && (
                  <button
                    type="button"
                    onClick={() => {
                      allowAllRolesRef.current = true;
                      setSelectedRoleId(null);
                    }}
                    className={`rounded-xl border px-3 py-2 text-left text-[11px] transition cursor-pointer ${
                      selectedRoleId === null
                        ? 'border-indigo-500 bg-indigo-600/20 text-white'
                        : 'border-white/[0.08] bg-[#131622] text-slate-300 hover:border-[#4D5380]'
                    }`}
                  >
                    <div className="font-bold">All Roles</div>
                    <div className="text-[10px] text-slate-400">{matches.length} matches</div>
                  </button>
                )}
                {activeTeamRoles.map((role) => {
                  const isSelected = selectedRoleId === role.id;
                  const roleMatches = matches.filter((m) => m.teamRoleId === role.id);
                  const acceptedCount = roleMatches.filter((m) => m.status === 'ACCEPTED').length;
                  const headcount = role.headcount ?? 1;
                  const hired = acceptedCount >= headcount;
                  const partial = acceptedCount > 0 && acceptedCount < headcount;
                  const invited = roleMatches.some((m) => m.status === 'INVITED');
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => {
                        allowAllRolesRef.current = false;
                        setSelectedRoleId(role.id);
                      }}
                      className={`rounded-xl border px-3 py-2 text-left text-[11px] transition cursor-pointer ${
                        isSelected
                          ? 'border-[#00CFE8] bg-[#00CFE8]/15 text-white'
                          : 'border-white/[0.08] bg-[#131622] text-slate-300 hover:border-indigo-500'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold">
                        <span>{role.title}</span>
                        <span
                          className={`rounded-full px-1.5 py-0.2 text-[9.5px] ${
                            hired
                              ? 'bg-[#28C76F]/25 text-[#55E392]'
                              : partial
                                ? 'bg-[#00CFE8]/25 text-[#4CE4F7]'
                                : invited
                                  ? 'bg-[#FF9F43]/25 text-[#FFB976]'
                                  : 'bg-[#2D3250] text-slate-400'
                          }`}
                        >
                          {headcount > 1
                            ? `${acceptedCount}/${headcount} filled`
                            : hired
                              ? 'Hired'
                              : invited
                                ? 'Invited'
                                : `${role.budgetSharePct}%`}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {role.allocatedBudget
                          ? `$${role.allocatedBudget.toLocaleString('en-US')} (${role.budgetSharePct}%)`
                          : `${role.budgetSharePct}% share`}{' '}
                        · {headcount > 1 ? `${headcount} seats · ` : ''}
                        {role.requiredSkills.slice(0, 3).join(', ')}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Custom Team Role Editor */}
            {showRoleEditor && (
              <div className="rounded-xl border border-white/[0.08] bg-[#141728] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-indigo-200">
                    Customize Roles &amp; Budget Allocation
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ROLE_PRESETS.map((preset) => (
                      <button
                        key={preset.title}
                        type="button"
                        onClick={() =>
                          setDraftRoles((prev) => [
                            ...prev,
                            {
                              title: preset.title,
                              responsibilities: preset.responsibilities,
                              skillsText: preset.skills,
                              budgetSharePct: 20,
                              headcount: 1,
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#131622] hover:border-[#00CFE8] px-2 py-1 text-[10px] font-medium text-slate-300 cursor-pointer"
                      >
                        <Plus className="w-2.5 h-2.5 text-[#00CFE8]" />
                        {preset.title}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  {draftRoles.map((role, idx) => (
                    <div
                      key={role.id ?? `draft-${idx}`}
                      className="grid sm:grid-cols-12 gap-2 items-center rounded-lg border border-[#2C314E] bg-[#0E1019] p-2.5 text-xs"
                    >
                      <input
                        type="text"
                        value={role.title}
                        onChange={(e) =>
                          setDraftRoles((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)),
                          )
                        }
                        placeholder="Role title (e.g. Frontend Developer)"
                        className="sm:col-span-3 rounded-lg border border-white/[0.08] bg-[#141728] px-2.5 py-1.5 text-[11px] text-white"
                      />
                      <input
                        type="text"
                        value={role.skillsText}
                        onChange={(e) =>
                          setDraftRoles((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, skillsText: e.target.value } : r,
                            ),
                          )
                        }
                        placeholder="Required skills (comma separated)"
                        className="sm:col-span-3 rounded-lg border border-white/[0.08] bg-[#141728] px-2.5 py-1.5 text-[11px] text-white"
                      />
                      <input
                        type="text"
                        value={role.responsibilities}
                        onChange={(e) =>
                          setDraftRoles((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, responsibilities: e.target.value } : r,
                            ),
                          )
                        }
                        placeholder="Role scope / deliverables"
                        className="sm:col-span-3 rounded-lg border border-white/[0.08] bg-[#141728] px-2.5 py-1.5 text-[11px] text-white"
                      />
                      <div className="sm:col-span-3 flex items-center gap-1.5">
                        <input
                          type="number"
                          min={1}
                          max={5}
                          value={role.headcount === 0 ? '' : role.headcount}
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftRoles((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? {
                                      ...r,
                                      headcount:
                                        val === ''
                                          ? 0
                                          : Math.max(1, Math.min(5, Math.round(Number(val)) || 1)),
                                    }
                                  : r,
                              ),
                            );
                          }}
                          onBlur={() =>
                            setDraftRoles((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, headcount: Math.max(1, Math.min(5, Number(r.headcount) || 1)) }
                                  : r,
                              ),
                            )
                          }
                          title="Headcount (seats)"
                          className="w-12 rounded-lg border border-white/[0.08] bg-[#141728] px-2 py-1.5 text-[11px] text-white tabular-nums"
                        />
                        <span className="text-[10px] text-slate-400">seats</span>
                        <input
                          type="number"
                          min={5}
                          max={100}
                          value={role.budgetSharePct}
                          onChange={(e) =>
                            setDraftRoles((prev) =>
                              prev.map((r, i) =>
                                i === idx
                                  ? { ...r, budgetSharePct: Number(e.target.value) || 0 }
                                  : r,
                              ),
                            )
                          }
                          className="w-14 rounded-lg border border-white/[0.08] bg-[#141728] px-2 py-1.5 text-[11px] text-white tabular-nums"
                        />
                        <span className="text-[10.5px] text-slate-400">%</span>
                        {draftRoles.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftRoles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-[#FCA5A5] hover:text-[#EA5455] cursor-pointer"
                            title="Remove role"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-400">
                    Total weight:{' '}
                    <strong className="text-white">
                      {draftRoles.reduce((s, r) => s + (Number(r.budgetSharePct) || 0), 0)}%
                    </strong>{' '}
                    (auto-normalized to 100% on save)
                  </span>
                  <button
                    type="button"
                    disabled={savingTeam || draftRoles.length === 0}
                    onClick={() => void handleSaveCustomTeam()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#28C76F] hover:bg-[#22B362] disabled:opacity-50 px-3.5 py-1.5 text-[11px] font-bold text-[#0B1E13] cursor-pointer"
                  >
                    {savingTeam ? 'Saving...' : 'Save Team Roles'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* OPTION 1: AI-Matched Freelancers */}
      {activeTab === 'ai-match' ? (
        !selectedSessionId ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-8 text-center space-y-4">
            <Sparkles className="w-8 h-8 text-indigo-400 mx-auto" />
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold text-white">
                Select an Approved Project Brief for AI Matching
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
                {sessions.length > 0
                  ? 'Pick one of your approved briefs from the selector above to let the AI Matching Agent rank matching freelancers, or browse all freelancers directly.'
                  : 'Approve a project brief in Idea Explain first, then come here to see AI-matched freelancers. You can still browse every freelancer profile right now.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {sessions.length > 0 ? (
                <button
                  type="button"
                  onClick={() => handleSelectSession(sessions[0].id)}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                >
                  Match "{sessions[0].projectTitle}"
                </button>
              ) : (
                onOpenIdeaExplain && (
                  <button
                    type="button"
                    onClick={onOpenIdeaExplain}
                    className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    Go to Idea Explain
                  </button>
                )
              )}
              <button
                type="button"
                onClick={() => setActiveTab('all-freelancers')}
                className="rounded-xl border border-white/[0.08] bg-[#0E1019] hover:bg-[#2B2F4A] px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                View All Freelancer Profiles ({totalDirectoryCount})
              </button>
            </div>
          </div>
        ) : loadingMatches || runningAiMatch ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 flex flex-col items-center justify-center gap-3 text-xs text-slate-300">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
            <span>
              {runningAiMatch
                ? 'Evaluating freelancer skills, rates, and availability for your brief...'
                : 'Loading AI freelancer matches...'}
            </span>
          </div>
        ) : filteredMatches.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-8 text-center space-y-3">
            <Users className="w-8 h-8 text-slate-400 mx-auto" />
            <h3 className="text-sm font-semibold text-white">
              {matches.length > 0 && visibleMatches.length === 0
                ? 'All matched freelancers are temporarily hidden'
                : 'No eligible available freelancers matched yet'}
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {matches.length > 0 && visibleMatches.length === 0
                ? 'Hidden profiles reappear automatically when you refresh, re-run AI matching, or restore them below.'
                : totalEvaluated === 0
                  ? 'No freelancers currently have a completed available profile in the database. Check the All Freelancer Profiles tab or try re-running once freelancers complete their profiles.'
                  : 'Try adjusting your search or switch to All Freelancer Profiles to inspect every registered freelancer.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              {hiddenMatchIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHiddenMatchIds([])}
                  className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                >
                  Show Hidden Profiles ({hiddenMatchIds.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab('all-freelancers')}
                className="rounded-xl border border-white/[0.08] bg-[#0E1019] hover:bg-[#2B2F4A] px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                Browse All Freelancers
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {filteredMatches.map((match, index) => {
              const f = match.freelancer;
              if (!f) return null;
              const statusBadge = MATCH_STATUS_BADGE[match.status];
              const isBusy = updatingMatchId === match.id;
              return (
                <div
                  key={match.id}
                  className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131622] flex flex-col justify-between shadow-sm"
                >
                  <div>
                    <div className="relative h-24 w-full">
                      <FreelancerCover
                        name={f.fullName}
                        backgroundImageUrl={f.backgroundImageUrl}
                        fallbackSeed={f.githubUsername || f.userId}
                        className="h-24 w-full"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#25283E]/90 via-transparent to-transparent" />
                      <div className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-xl bg-[#0E1019]/85 backdrop-blur-sm border border-[#28C76F]/45 px-3 py-1 text-xs font-bold text-[#55E392]">
                        {match.matchScore}% Match
                      </div>
                    </div>

                    <div className="px-5 pb-4 pt-0 space-y-3.5">
                      <div className="relative -mt-7 flex items-end justify-between gap-3">
                        <FreelancerAvatar
                          name={f.fullName}
                          avatarUrl={f.avatarUrl}
                          fallbackSeed={f.githubUsername || f.userId}
                          sizeClassName="h-14 w-14 ring-4 ring-[#25283E]"
                        />
                        <span
                          className={`mb-0.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold shrink-0 ${statusBadge.className}`}
                        >
                          {statusBadge.label}
                        </span>
                      </div>

                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-xs font-bold text-indigo-400 shrink-0">
                            #{index + 1}
                          </span>
                          <h4 className="text-sm font-bold text-white truncate">
                            {f.fullName}
                          </h4>
                          {match.roleTitle && (
                            <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/40 px-2 py-0.5 text-[10px] font-semibold text-[#4CE4F7]">
                              {match.roleTitle}
                            </span>
                          )}
                          {(f.reviewCount ?? 0) > 0 && f.ratingAvg !== null && f.ratingAvg !== undefined && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9F43]/15 border border-[#FF9F43]/40 px-2 py-0.5 text-[10px] font-semibold text-[#FFB976] tabular-nums">
                              <Star className="w-2.5 h-2.5 fill-[#FF9F43] text-[#FF9F43]" />
                              {Number(f.ratingAvg).toFixed(1)} ({f.reviewCount})
                            </span>
                          )}
                          {(f.completedProjectsCount ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#28C76F]/15 border border-[#28C76F]/40 px-2 py-0.5 text-[10px] font-semibold text-[#55E392] tabular-nums">
                              {f.completedProjectsCount} done
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-300 leading-snug line-clamp-2">
                          {f.headline || 'VerifiedLog Freelancer'}
                        </p>
                      </div>

                      {/* Score Breakdown */}
                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                      <div className="rounded-lg bg-[#0E1019] border border-white/[0.08] px-2.5 py-1.5">
                        <span className="text-slate-400">Skills: </span>
                        <span className="font-semibold text-white">{match.skillScore}%</span>
                      </div>
                      <div className="rounded-lg bg-[#0E1019] border border-white/[0.08] px-2.5 py-1.5">
                        <span className="text-slate-400">Rate Fit: </span>
                        <span className="font-semibold text-white">{match.rateFitScore}%</span>
                      </div>
                      <div className="rounded-lg bg-[#0E1019] border border-white/[0.08] px-2.5 py-1.5">
                        <span className="text-slate-400">Availability: </span>
                        <span className="font-semibold text-white">{match.availabilityScore}%</span>
                      </div>
                    </div>

                    {/* AI Explanation */}
                    <div className="rounded-xl bg-[#0E1019] border border-[#353A5C] p-3.5 space-y-2">
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {match.explanation}
                      </p>
                      {match.fitHighlights.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {match.fitHighlights.map((hl) => (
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

                    {/* Matched Skills & Gaps */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap gap-1.5">
                        {match.matchedSkills.map((s, sIdx) => (
                          <span
                            key={`hit-${s}-${sIdx}`}
                            className="rounded-lg bg-[#28C76F]/15 border border-[#28C76F]/35 px-2.5 py-0.5 text-[11px] font-medium text-[#55E392]"
                          >
                            ✓ {s}
                          </span>
                        ))}
                        {match.missingSkills.map((s, sIdx) => (
                          <span
                            key={`gap-${s}-${sIdx}`}
                            className="rounded-lg bg-[#FF9F43]/10 border border-[#FF9F43]/30 px-2.5 py-0.5 text-[11px] font-medium text-[#FFB976]"
                          >
                            Gap: {s}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Metadata */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <DollarSign className="w-3.5 h-3.5 text-[#55E392]" />
                        {match.rateFitSummary}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-[#00CFE8]" />
                        {match.availabilitySummary}
                      </span>
                      {f.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          {f.location}
                        </span>
                      )}
                    </div>

                    {match.proposal &&
                      (match.proposal.proposedRate != null ||
                        Boolean(match.proposal.proposedTimeline) ||
                        Boolean(match.proposal.proposalNote)) && (
                      <div className="rounded-xl border border-indigo-500/35 bg-indigo-500/10 p-3 text-xs space-y-1">
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-indigo-200">
                          <DollarSign className="w-3.5 h-3.5 text-[#55E392]" />
                          <span>Freelancer Quote:</span>
                          {match.proposal.proposedRate != null ? (
                            <span className="text-[#55E392]">
                              ${match.proposal.proposedRate.toLocaleString('en-US')}{' '}
                              {match.proposal.proposalType === 'HOURLY' ? '/ hr' : '(Fixed)'}
                            </span>
                          ) : null}
                          {match.proposal.proposedTimeline ? (
                            <span className="text-slate-300">· {match.proposal.proposedTimeline}</span>
                          ) : null}
                        </div>
                        {match.proposal.proposalNote && (
                          <p className="text-[11px] text-slate-300">{match.proposal.proposalNote}</p>
                        )}
                      </div>
                    )}
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 border-t border-white/[0.08] bg-[#202338]/60">
                    <div className="flex items-center gap-3 text-xs">
                      <a
                        href={`/freelancers/${encodeURIComponent(f.publicSlug || f.userId)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#4CE4F7] hover:text-white"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Verified Profile
                      </a>
                      {toSafeHttpUrl(f.portfolioUrl) && (
                        <a
                          href={toSafeHttpUrl(f.portfolioUrl)!}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#A9AEE0] hover:text-white"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Portfolio
                        </a>
                      )}
                      {toSafeHttpUrl(f.githubUrl) && (
                        <a
                          href={toSafeHttpUrl(f.githubUrl)!}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#A9AEE0] hover:text-white"
                        >
                          <Github className="w-3.5 h-3.5" />
                          GitHub
                        </a>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedSession?.hiringMode === 'TEAM' && activeTeamRoles.length > 0 && (
                        <select
                          aria-label="Assign team role"
                          disabled={isBusy}
                          value={match.teamRoleId ?? ''}
                          onChange={(e) =>
                            void handleAssignMatchRole(match.id, e.target.value || null)
                          }
                          className="rounded-lg border border-white/[0.08] bg-[#0E1019] px-2 py-1.5 text-[11px] text-slate-200 focus:border-[#00CFE8] focus:outline-none"
                        >
                          <option value="">Unassigned Role</option>
                          {activeTeamRoles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.title}
                            </option>
                          ))}
                        </select>
                      )}
                      {match.status === 'ACCEPTED' ? (
                        <button
                          type="button"
                          onClick={() => onOpenChat?.(match.conversationId)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#28C76F] hover:bg-[#22B362] px-3 py-1.5 text-[11px] font-bold text-[#0B1E13] transition cursor-pointer"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          Open Chat
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            disabled={isBusy || match.status === 'SHORTLISTED'}
                            onClick={() =>
                              void handleUpdateMatchStatus(
                                match.id,
                                'SHORTLISTED',
                                selectedRoleId ?? match.teamRoleId ?? undefined,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[#00CFE8]/45 bg-[#00CFE8]/15 hover:bg-[#00CFE8]/25 disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#4CE4F7] transition cursor-pointer"
                          >
                            <Star className="w-3 h-3" />
                            {match.status === 'SHORTLISTED' ? 'Shortlisted' : 'Shortlist'}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy || match.status === 'INVITED'}
                            onClick={() =>
                              void handleUpdateMatchStatus(
                                match.id,
                                'INVITED',
                                selectedRoleId ?? match.teamRoleId ?? undefined,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-3 py-1.5 text-[11px] font-semibold text-white transition cursor-pointer"
                          >
                            <UserCheck className="w-3 h-3" />
                            {match.status === 'INVITED'
                              ? 'Invited'
                              : selectedRole
                                ? `Invite · ${selectedRole.title}`
                                : 'Invite to Project'}
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleHideMatchTemporarily(match.id)}
                            title="Hide for now (reappears on refresh or re-run)"
                            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0E1019] hover:bg-[#2B2F4A] px-2 py-1.5 text-[11px] text-slate-400 hover:text-white transition cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* OPTION 2: Unfiltered All Freelancers Directory */
        <div className="space-y-4">
          {/* Directory Filter Bar */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Search name, skill, role, location..."
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] pl-8 pr-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <select
                value={availabilityFilter}
                onChange={(e) =>
                  setAvailabilityFilter(e.target.value as 'ALL' | AvailabilityStatus)
                }
                className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white focus:border-indigo-500 focus:outline-none"
              >
                <option value="ALL">All Availability</option>
                <option value="AVAILABLE">Available</option>
                <option value="PARTIALLY_AVAILABLE">Partially Available</option>
                <option value="UNAVAILABLE">Unavailable</option>
              </select>

              <input
                type="text"
                value={skillFilter}
                onChange={(e) => setSkillFilter(e.target.value)}
                placeholder="Filter by skill (e.g. React, Python)"
                className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />

              <input
                type="number"
                min={1}
                value={maxRateFilter}
                onChange={(e) => setMaxRateFilter(e.target.value)}
                placeholder="Max hourly rate (e.g. 60)"
                className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {availableSkills.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 mr-1">
                  <Filter className="w-3 h-3" />
                  Skills:
                </span>
                {skillFilter && (
                  <button
                    type="button"
                    onClick={() => setSkillFilter('')}
                    className="rounded-lg bg-[#EA5455]/15 border border-[#EA5455]/40 px-2 py-0.5 text-[10.5px] text-[#FCA5A5] cursor-pointer"
                  >
                    Clear "{skillFilter}"
                  </button>
                )}
                {availableSkills.slice(0, 14).map((skill) => {
                  const active = skillFilter.toLowerCase() === skill.toLowerCase();
                  return (
                    <button
                      key={skill}
                      type="button"
                      onClick={() => setSkillFilter(active ? '' : skill)}
                      className={`rounded-lg border px-2.5 py-0.5 text-[10.5px] font-medium transition cursor-pointer ${
                        active
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-[#1D2034] border-[#383E63] text-slate-300 hover:border-indigo-500'
                      }`}
                    >
                      {skill}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {loadingDirectory ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 flex items-center justify-center gap-2 text-xs text-slate-300">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
              Loading all freelancer profiles...
            </div>
          ) : filteredDirectory.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-8 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="text-sm font-semibold text-white">No freelancer profiles found</p>
              <p className="text-xs text-slate-400">
                {totalDirectoryCount === 0
                  ? 'No freelancers have completed their profile yet.'
                  : 'Try clearing or widening your search and skill filters.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredDirectory.map((f) => {
                const avail = AVAILABILITY_LABEL[f.availabilityStatus];
                const linkedMatch = matchByProfileId.get(f.id);
                return (
                  <div
                    key={f.id}
                    className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131622] flex flex-col justify-between shadow-sm"
                  >
                    <div>
                      <div className="relative h-20 w-full">
                        <FreelancerCover
                          name={f.fullName}
                          backgroundImageUrl={f.backgroundImageUrl}
                          fallbackSeed={f.githubUsername || f.userId}
                          className="h-20 w-full"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-[#25283E]/90 via-transparent to-transparent" />
                        {linkedMatch && (
                          <span className="absolute top-2.5 right-2.5 rounded-full bg-[#0E1019]/85 backdrop-blur-sm border border-[#28C76F]/45 px-2.5 py-0.5 text-[10px] font-bold text-[#55E392]">
                            {linkedMatch.matchScore}% AI Fit
                          </span>
                        )}
                      </div>

                      <div className="px-5 pb-4 pt-0 space-y-3">
                        <div className="relative -mt-6 flex items-end justify-between gap-2">
                          <FreelancerAvatar
                            name={f.fullName}
                            avatarUrl={f.avatarUrl}
                            fallbackSeed={f.githubUsername || f.userId}
                            sizeClassName="h-12 w-12 ring-4 ring-[#25283E]"
                          />
                          <div className="flex flex-wrap items-center justify-end gap-1.5 mb-0.5">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${avail.className}`}
                            >
                              {avail.label}
                            </span>
                            {f.experienceYears !== null && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#0E1019] border border-white/[0.08] px-2.5 py-0.5 text-[10.5px] text-slate-300">
                                <Briefcase className="w-3 h-3 text-indigo-400" />
                                {f.experienceYears} yrs
                              </span>
                            )}
                            {(f.reviewCount ?? 0) > 0 && f.ratingAvg !== null && f.ratingAvg !== undefined && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9F43]/15 border border-[#FF9F43]/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FFB976] tabular-nums">
                                <Star className="w-3 h-3 fill-[#FF9F43] text-[#FF9F43]" />
                                {Number(f.ratingAvg).toFixed(1)} ({f.reviewCount})
                              </span>
                            )}
                            {(f.completedProjectsCount ?? 0) > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#28C76F]/15 border border-[#28C76F]/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#55E392] tabular-nums">
                                <CheckCircle2 className="w-3 h-3" />
                                {f.completedProjectsCount} done
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="space-y-1 min-w-0">
                          <h4 className="text-sm font-bold text-white truncate">
                            {f.fullName}
                          </h4>
                          {linkedMatch?.roleTitle && (
                            <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/40 px-2 py-0.5 text-[10px] font-semibold text-[#4CE4F7]">
                              {linkedMatch.roleTitle}
                            </span>
                          )}
                          <p className="text-xs text-slate-300 leading-snug line-clamp-2">
                            {f.headline || 'VerifiedLog Freelancer'}
                          </p>
                        </div>

                        {f.bio && (
                          <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                            {f.bio}
                          </p>
                        )}

                        <div className="flex flex-wrap gap-1.5">
                          {f.skills.slice(0, 8).map((skill, sIdx) => (
                            <span
                              key={`${skill}-${sIdx}`}
                              className="rounded-lg bg-[#1D2034] border border-[#383E63] px-2.5 py-0.5 text-[11px] font-medium text-[#E2DFFF]"
                            >
                              {skill}
                            </span>
                          ))}
                          {f.skills.length > 8 && (
                            <span className="text-[11px] text-slate-400 self-center">
                              +{f.skills.length - 8} more
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 px-5 py-3.5 border-t border-white/[0.08] bg-[#202338]/60 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                        <span className="font-semibold text-white">
                          ${f.hourlyRateMin ?? 0}–${f.hourlyRateMax ?? 0} {f.currency}/hr
                        </span>
                        <span>{f.weeklyHours ?? 0} hrs/week</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <MapPin className="w-3.5 h-3.5" />
                          {f.location || 'Remote'}
                        </span>

                        <div className="flex items-center gap-3">
                          <a
                            href={`/freelancers/${encodeURIComponent(f.publicSlug || f.userId)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-[#4CE4F7] hover:text-white"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Verified Profile
                          </a>
                          {selectedSession && (!linkedMatch || (linkedMatch.status !== 'INVITED' && linkedMatch.status !== 'ACCEPTED')) && (
                            <button
                              type="button"
                              disabled={invitingProfileId === f.id}
                              onClick={() => void handleInviteFromDirectory(f.id)}
                              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-2.5 py-1 text-[10.5px] font-semibold text-white cursor-pointer"
                            >
                              <UserPlus className="w-3 h-3" />
                              {invitingProfileId === f.id
                                ? 'Inviting...'
                                : selectedRole
                                  ? `Invite (${selectedRole.title})`
                                  : selectedSession.hiringMode === 'TEAM' && activeTeamRoles[0]
                                    ? `Invite (${activeTeamRoles[0].title})`
                                    : 'Invite'}
                            </button>
                          )}
                          {toSafeHttpUrl(f.portfolioUrl) && (
                            <a
                              href={toSafeHttpUrl(f.portfolioUrl)!}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#A9AEE0] hover:text-white"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Portfolio
                            </a>
                          )}
                          {toSafeHttpUrl(f.githubUrl) && (
                            <a
                              href={toSafeHttpUrl(f.githubUrl)!}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#A9AEE0] hover:text-white"
                            >
                              <Github className="w-3.5 h-3.5" />
                              GitHub
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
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
