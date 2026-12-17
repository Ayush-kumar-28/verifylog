import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  ExternalLink,
  FileSignature,
  FolderKanban,
  FolderOpen,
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
  Target,
  Trash2,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest, toSafeHttpUrl } from '../lib/api';
import type {
  ApprovedBriefSummary,
  FreelancerMatchRecord,
  HiringMode,
  MatchStatus,
  ProjectTeamDetailResponse,
} from '../types/matching';
import { FreelancerAvatar } from './FreelancerAvatar';
import { FreelancerCover } from './FreelancerCover';

interface ClientProjectsWorkspaceProps {
  searchQuery?: string;
  onOpenIdeaExplain?: () => void;
  onOpenFindFreelancers?: (sessionId: string, roleId?: string | null) => void;
  onOpenChat?: (conversationId?: string | null) => void;
  onOpenTeamChat?: (sessionId: string) => void;
  onOpenContracts?: (matchId?: string | null) => void;
}

interface EditableProjectRole {
  id?: string;
  title: string;
  responsibilities: string;
  skillsText: string;
  budgetSharePct: number;
  headcount: number;
}

const PROJECT_ROLE_PRESETS: Array<{ title: string; skills: string; responsibilities: string }> = [
  {
    title: 'Frontend Developer',
    skills: 'React, TypeScript, Tailwind CSS',
    responsibilities: 'Build responsive UI flows, state management, and API integration.',
  },
  {
    title: 'Backend Developer',
    skills: 'Node.js, PostgreSQL, REST APIs',
    responsibilities: 'Build database schema, authentication, business logic, and APIs.',
  },
  {
    title: 'Mobile App Developer',
    skills: 'React Native, TypeScript, iOS, Android',
    responsibilities: 'Build mobile screens, offline sync, and native builds.',
  },
  {
    title: 'UI/UX Designer',
    skills: 'Figma, UI/UX Design, Design Systems',
    responsibilities: 'Create wireframes, user journeys, and reusable design tokens.',
  },
  {
    title: 'QA & DevOps Engineer',
    skills: 'Playwright, Docker, CI/CD',
    responsibilities: 'Own automated QA, deployment pipelines, and staging verification.',
  },
];

function formatPlatform(platform: string): string {
  return platform === 'mobile_app' ? 'Mobile App' : 'Website';
}

const STATUS_BADGE: Record<
  'SHORTLISTED' | 'INVITED' | 'ACCEPTED',
  { label: string; className: string }
> = {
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
};

export function ClientProjectsWorkspace({
  searchQuery = '',
  onOpenIdeaExplain,
  onOpenFindFreelancers,
  onOpenChat,
  onOpenTeamChat,
  onOpenContracts,
}: ClientProjectsWorkspaceProps) {
  const [projects, setProjects] = useState<ApprovedBriefSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<ApprovedBriefSummary | null>(null);
  const [teamDetail, setTeamDetail] = useState<ProjectTeamDetailResponse | null>(null);
  const [matches, setMatches] = useState<FreelancerMatchRecord[]>([]);
  const [showProjectsDrawer, setShowProjectsDrawer] = useState(false);
  const [showFullScope, setShowFullScope] = useState(false);
  const [showTeamEditor, setShowTeamEditor] = useState(false);
  const [draftRoles, setDraftRoles] = useState<EditableProjectRole[]>([]);
  const [planningTeam, setPlanningTeam] = useState(false);
  const [savingTeam, setSavingTeam] = useState(false);
  const [matchingAllRoles, setMatchingAllRoles] = useState(false);
  const [teamPlanRationale, setTeamPlanRationale] = useState<string | null>(null);
  const [freelancerSearch, setFreelancerSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SHORTLISTED' | 'INVITED'>('ALL');
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [updatingMatchId, setUpdatingMatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const detailRequestSeqRef = useRef(0);

  const loadProjects = useCallback(async () => {
    setLoadingProjects(true);
    setError(null);
    try {
      const res = await apiRequest<{ sessions: ApprovedBriefSummary[] }>('/matching/sessions');
      setProjects(res.sessions);
      setSelectedProjectId((currentId) =>
        currentId && res.sessions.some((s) => s.id === currentId) ? currentId : null,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load projects');
    } finally {
      setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    void loadProjects();
  }, [loadProjects]);

  const loadSelectedProjectDetails = useCallback(async (projectId: string) => {
    const reqId = ++detailRequestSeqRef.current;
    setLoadingDetails(true);
    setError(null);
    try {
      const [sessionRes, teamRes] = await Promise.all([
        apiRequest<{
          session: ApprovedBriefSummary;
          matches: FreelancerMatchRecord[];
        }>(`/matching/sessions/${projectId}`),
        apiRequest<ProjectTeamDetailResponse>(`/matching/sessions/${projectId}/team`),
      ]);
      if (detailRequestSeqRef.current !== reqId) return;
      setSelectedProject(sessionRes.session);
      setMatches(sessionRes.matches);
      setTeamDetail(teamRes);
      setDraftRoles(
        (sessionRes.session.teamRoles ?? []).map((r) => ({
          id: r.id,
          title: r.title,
          responsibilities: r.responsibilities,
          skillsText: r.requiredSkills.join(', '),
          budgetSharePct: r.budgetSharePct,
          headcount: r.headcount ?? 1,
        })),
      );
    } catch (err) {
      if (detailRequestSeqRef.current !== reqId) return;
      setError(err instanceof Error ? err.message : 'Failed to load project details');
    } finally {
      if (detailRequestSeqRef.current === reqId) {
        setLoadingDetails(false);
      }
    }
  }, []);

  useEffect(() => {
    setShowFullScope(false);
    setShowTeamEditor(false);
    setTeamPlanRationale(null);
    setFreelancerSearch('');
    setStatusFilter('ALL');
    setMatches([]);
    setTeamDetail(null);

    if (!selectedProjectId) {
      detailRequestSeqRef.current += 1;
      setLoadingDetails(false);
      setSelectedProject(null);
      return;
    }

    const preview = projects.find((p) => p.id === selectedProjectId) ?? null;
    if (preview) {
      setSelectedProject(preview);
    }

    void loadSelectedProjectDetails(selectedProjectId);
  }, [selectedProjectId, loadSelectedProjectDetails]);

  function handleSelectProject(projectId: string) {
    setSelectedProjectId(projectId);
    setShowProjectsDrawer(false);
  }

  async function handleUpdateStatus(matchId: string, nextStatus: MatchStatus) {
    setUpdatingMatchId(matchId);
    setError(null);
    try {
      const res = await apiRequest<{ match: FreelancerMatchRecord }>(
        `/matching/matches/${matchId}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
      );
      const nextMatches = matches.map((m) => (m.id === matchId ? res.match : m));
      const nextShortlisted = nextMatches.filter((m) => m.status === 'SHORTLISTED').length;
      const nextInvited = nextMatches.filter((m) => m.status === 'INVITED').length;
      const nextAccepted = nextMatches.filter((m) => m.status === 'ACCEPTED').length;
      setMatches(nextMatches);

      if (selectedProjectId) {
        setProjects((prev) =>
          prev.map((p) =>
            p.id === selectedProjectId
              ? {
                  ...p,
                  shortlistedCount: nextShortlisted,
                  invitedCount: nextInvited,
                  acceptedCount: nextAccepted,
                }
              : p,
          ),
        );
        const teamRes = await apiRequest<ProjectTeamDetailResponse>(
          `/matching/sessions/${selectedProjectId}/team`,
        );
        setTeamDetail(teamRes);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update freelancer status');
    } finally {
      setUpdatingMatchId(null);
    }
  }

  async function handlePlanTeam(mode: 'AUTO' | HiringMode) {
    if (!selectedProject) return;
    setPlanningTeam(true);
    setError(null);
    try {
      const res = await apiRequest<{
        session: ApprovedBriefSummary;
        matches?: FreelancerMatchRecord[];
        hiringMode: HiringMode;
        planRationale: string;
      }>(`/matching/sessions/${selectedProject.id}/team/plan`, {
        method: 'POST',
        body: JSON.stringify({ mode }),
      });
      setSelectedProject(res.session);
      if (Array.isArray(res.matches)) {
        setMatches(res.matches);
      }
      setTeamPlanRationale(res.planRationale);
      setShowTeamEditor(res.hiringMode === 'TEAM' && (res.session.teamRoles?.length ?? 0) > 0);
      setProjects((prev) =>
        prev.map((p) => (p.id === res.session.id ? { ...p, ...res.session } : p)),
      );
      await loadSelectedProjectDetails(selectedProject.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to plan project team');
    } finally {
      setPlanningTeam(false);
    }
  }

  async function handleSaveCustomTeam() {
    if (!selectedProject || draftRoles.length === 0) return;
    setSavingTeam(true);
    setError(null);
    try {
      const hiringMode: HiringMode =
        draftRoles.length > 1 || (draftRoles[0]?.headcount ?? 1) > 1 ? 'TEAM' : 'SINGLE';
      const res = await apiRequest<{
        session: ApprovedBriefSummary;
        matches?: FreelancerMatchRecord[];
      }>(`/matching/sessions/${selectedProject.id}/team`, {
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
      setSelectedProject(res.session);
      if (Array.isArray(res.matches)) {
        setMatches(res.matches);
      }
      setProjects((prev) =>
        prev.map((p) => (p.id === res.session.id ? { ...p, ...res.session } : p)),
      );
      setShowTeamEditor(false);
      await loadSelectedProjectDetails(selectedProject.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save team roles');
    } finally {
      setSavingTeam(false);
    }
  }

  async function handleMatchAllTeamRoles() {
    if (!selectedProject) return;
    setMatchingAllRoles(true);
    setError(null);
    try {
      await apiRequest(`/matching/sessions/${selectedProject.id}/run-all`, {
        method: 'POST',
      });
      await loadSelectedProjectDetails(selectedProject.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to match all team roles');
    } finally {
      setMatchingAllRoles(false);
    }
  }

  async function handleAssignMatchRole(matchId: string, teamRoleId: string | null) {
    if (!selectedProject) return;
    setUpdatingMatchId(matchId);
    setError(null);
    try {
      const res = await apiRequest<{ match: FreelancerMatchRecord }>(
        `/matching/matches/${matchId}/role`,
        {
          method: 'PATCH',
          body: JSON.stringify({ teamRoleId }),
        },
      );
      setMatches((prev) => prev.map((m) => (m.id === matchId ? res.match : m)));
      const teamRes = await apiRequest<ProjectTeamDetailResponse>(
        `/matching/sessions/${selectedProject.id}/team`,
      );
      setTeamDetail(teamRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign freelancer role');
    } finally {
      setUpdatingMatchId(null);
    }
  }

  const normalizedGlobalSearch = searchQuery.trim().toLowerCase();
  const normalizedLocalSearch = freelancerSearch.trim().toLowerCase();

  const filteredProjects = useMemo(() => {
    if (!normalizedGlobalSearch) return projects;
    return projects.filter((p) => {
      const haystack = [p.projectTitle, p.summary, ...p.recommendedSkills]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedGlobalSearch);
    });
  }, [projects, normalizedGlobalSearch]);

  const shortlistedMatches = useMemo(
    () => matches.filter((m) => m.status === 'SHORTLISTED'),
    [matches],
  );
  const invitedMatches = useMemo(
    () => matches.filter((m) => m.status === 'INVITED' || m.status === 'ACCEPTED'),
    [matches],
  );
  const allSavedMatches = useMemo(
    () =>
      matches.filter(
        (m) =>
          m.status === 'SHORTLISTED' ||
          m.status === 'INVITED' ||
          m.status === 'ACCEPTED',
      ),
    [matches],
  );

  const averageMatchScore = useMemo(() => {
    if (allSavedMatches.length === 0) return null;
    const sum = allSavedMatches.reduce((acc, m) => acc + m.matchScore, 0);
    return Math.round(sum / allSavedMatches.length);
  }, [allSavedMatches]);

  const displayedFreelancers = useMemo(() => {
    const base =
      statusFilter === 'SHORTLISTED'
        ? shortlistedMatches
        : statusFilter === 'INVITED'
          ? invitedMatches
          : allSavedMatches;

    if (!normalizedLocalSearch) return base;
    return base.filter((m) => {
      const f = m.freelancer;
      const haystack = [
        f?.fullName,
        f?.headline,
        f?.location,
        ...(f?.skills ?? []),
        ...m.matchedSkills,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedLocalSearch);
    });
  }, [
    allSavedMatches,
    shortlistedMatches,
    invitedMatches,
    statusFilter,
    normalizedLocalSearch,
  ]);

  if (loadingProjects) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-12 flex flex-col items-center justify-center gap-3 text-xs text-slate-300">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
        <span>Loading your approved projects...</span>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 text-center space-y-4 shadow-sm">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center mx-auto shadow-[0_6px_18px_rgba(115,103,240,0.4)]">
          <FolderKanban className="w-6 h-6 text-white" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-white">No Approved Projects Yet</h2>
          <p className="text-xs text-slate-300 max-w-md mx-auto leading-relaxed">
            Scope and approve your project brief in AI Idea Explainer first. Once approved, your projects and shortlisted freelancers appear here.
          </p>
        </div>
        {onOpenIdeaExplain && (
          <button
            type="button"
            onClick={onOpenIdeaExplain}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2.5 text-xs font-semibold text-white transition cursor-pointer"
          >
            <Lightbulb className="w-4 h-4" />
            Go to Idea Explain
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Studio Top Bar */}
      <div className="rounded-xl border border-white/[0.08] bg-[#131622] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-9 w-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0 text-indigo-400">
            <FolderKanban className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-white tracking-tight">
                Projects &amp; Shortlist
              </h2>
              {selectedProject && (
                <span className="rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                  {allSavedMatches.length} Shortlisted
                </span>
              )}
              {selectedProject && (
                <span className="rounded-full bg-white/[0.05] border border-white/[0.1] px-2.5 py-0.5 text-[11px] font-medium text-slate-300">
                  {selectedProject.hiringMode === 'TEAM'
                    ? `Team · ${selectedProject.teamRoles?.length || 'Multi'} Roles`
                    : 'Single Freelancer'}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Review scoped briefs, team staffing plans, and shortlisted talent per project.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedProject && (
            <button
              type="button"
              onClick={() => setSelectedProjectId(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3 py-2 text-xs font-semibold text-slate-300 hover:text-white transition cursor-pointer"
            >
              All Projects Grid
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowProjectsDrawer((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
              showProjectsDrawer
                ? 'border-[#00CFE8] bg-[#00CFE8]/15 text-[#4CE4F7]'
                : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-indigo-500'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            All Projects ({filteredProjects.length})
          </button>

          {selectedProject && onOpenFindFreelancers && (
            <button
              type="button"
              onClick={() => onOpenFindFreelancers(selectedProject.id)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(115,103,240,0.35)] transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Find & Shortlist Freelancers
            </button>
          )}
        </div>
      </div>

      {/* Collapsible All Projects Drawer */}
      {showProjectsDrawer && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-4 shadow-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              All Approved Projects ({filteredProjects.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowProjectsDrawer(false)}
              className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-[#2E324F] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {filteredProjects.length === 0 ? (
            <p className="text-xs text-slate-300 py-3">
              No projects match your search yet.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-64 overflow-y-auto pr-1">
              {filteredProjects.map((project) => {
                const isSelected = selectedProjectId === project.id;
                const shortlisted = project.shortlistedCount ?? 0;
                const invited = project.invitedCount ?? 0;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => handleSelectProject(project.id)}
                    className={`rounded-xl border p-3.5 text-left transition cursor-pointer space-y-2 ${
                      isSelected
                        ? 'border-indigo-500 bg-[#2C3052]'
                        : 'border-white/[0.08] bg-[#0E1019] hover:border-[#636AE8]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-[13px] font-semibold text-white truncate">
                        {project.projectTitle}
                      </div>
                      <span className="rounded-full bg-[#28C76F]/20 border border-[#28C76F]/40 px-2 py-0.5 text-[10px] font-medium text-[#55E392] shrink-0">
                        Approved
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                      {project.summary}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#00CFE8]/40 bg-[#00CFE8]/15 px-2 py-0.5 font-medium text-[#4CE4F7]">
                        <Star className="w-3 h-3" />
                        {shortlisted} Shortlisted
                      </span>
                      {invited > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#28C76F]/40 bg-[#28C76F]/15 px-2 py-0.5 font-medium text-[#55E392]">
                          <UserCheck className="w-3 h-3" />
                          {invited} Invited
                        </span>
                      )}
                      <span className="text-slate-400 ml-auto">
                        {project.clientTargetBudget || 'Flexible'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-[#EA5455]/50 bg-[#EA5455]/15 px-4 py-3 text-xs font-medium text-[#FFD0D0]">
          {error}
        </div>
      )}

      {/* Initial State: Clean All Projects Gallery when no project is picked yet */}
      {!selectedProject ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 sm:p-6 space-y-4 shadow-[0_12px_32px_rgba(12,14,28,0.28)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
            <div>
              <h3 className="text-base font-bold text-white">
                Select a Project ({filteredProjects.length})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Click any approved project card below to view its details and shortlisted freelancers.
              </p>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <p className="text-xs text-slate-300 py-6 text-center">
              No projects match your current search filter.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredProjects.map((project) => {
                const shortlisted = project.shortlistedCount ?? 0;
                const invited = project.invitedCount ?? 0;
                return (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => handleSelectProject(project.id)}
                    className="group overflow-hidden rounded-2xl border border-[#363B59] bg-[#0E1019] hover:border-indigo-500 text-left transition flex flex-col justify-between shadow-[0_8px_24px_rgba(12,14,28,0.22)] cursor-pointer"
                  >
                    <div>
                      <div className="h-1.5 w-full bg-gradient-to-r from-[#7367F0] via-[#5E72E4] to-[#00CFE8]" />
                      <div className="p-5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {project.platforms.map((p) => (
                              <span
                                key={p}
                                className="rounded-md bg-indigo-600/20 border border-indigo-500/40 px-2 py-0.5 text-[10px] font-medium text-[#E2DFFF]"
                              >
                                {formatPlatform(p)}
                              </span>
                            ))}
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                                project.hiringMode === 'TEAM'
                                  ? 'bg-[#00CFE8]/15 border-[#00CFE8]/40 text-[#4CE4F7]'
                                  : 'bg-white/[0.04] border-white/[0.08] text-slate-300'
                              }`}
                            >
                              {project.hiringMode === 'TEAM'
                                ? `Team · ${project.teamRoles?.length ?? 0} Roles`
                                : 'Solo'}
                            </span>
                          </div>
                          <span className="rounded-full bg-[#28C76F]/20 border border-[#28C76F]/40 px-2 py-0.5 text-[10px] font-semibold text-[#55E392] shrink-0">
                            Approved
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <h4 className="text-sm font-bold text-white group-hover:text-indigo-200 transition">
                            {project.projectTitle}
                          </h4>
                          <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">
                            {project.summary}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded-lg bg-[#131622] border border-white/[0.08] px-2.5 py-2">
                            <div className="text-[10px] text-slate-400">Target Budget</div>
                            <div className="font-semibold text-[#55E392] truncate mt-0.5">
                              {project.clientTargetBudget || 'Flexible'}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[#131622] border border-white/[0.08] px-2.5 py-2">
                            <div className="text-[10px] text-slate-400">Timeline</div>
                            <div className="font-semibold text-white truncate mt-0.5">
                              {project.estimatedTimeline || 'Flexible'}
                            </div>
                          </div>
                        </div>

                        {project.recommendedSkills.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {project.recommendedSkills.slice(0, 4).map((skill, sIdx) => (
                              <span
                                key={`${skill}-${sIdx}`}
                                className="rounded-md bg-[#131622] border border-[#383E63] px-2 py-0.5 text-[10.5px] text-slate-300"
                              >
                                {skill}
                              </span>
                            ))}
                            {project.recommendedSkills.length > 4 && (
                              <span className="text-[10.5px] text-slate-400 self-center">
                                +{project.recommendedSkills.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 py-3 border-t border-white/[0.08] bg-[#0E1019] flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#00CFE8]/40 bg-[#00CFE8]/15 px-2.5 py-0.5 font-semibold text-[#4CE4F7]">
                          <Star className="w-3 h-3" />
                          {shortlisted} Shortlisted
                        </span>
                        {invited > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#28C76F]/40 bg-[#28C76F]/15 px-2.5 py-0.5 font-semibold text-[#55E392]">
                            <UserCheck className="w-3 h-3" />
                            {invited} Invited
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 font-semibold text-[#A9AEE0] group-hover:text-white transition">
                        Open
                        <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Selected Project Details (Top, Before Shortlisted Freelancers) */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131622] shadow-sm">
            <div className="h-1.5 w-full bg-gradient-to-r from-[#7367F0] via-[#5E72E4] to-[#00CFE8]" />
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1.5 max-w-3xl">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#28C76F]/15 border border-[#28C76F]/35 px-2.5 py-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-[#55E392]">
                      Project Details
                    </span>
                    {selectedProject.platforms.map((p) => (
                      <span
                        key={p}
                        className="rounded-md bg-indigo-600/20 border border-indigo-500/40 px-2 py-0.5 text-[10.5px] font-medium text-[#E2DFFF]"
                      >
                        {formatPlatform(p)}
                      </span>
                    ))}
                  </div>
                  <h3 className="text-lg font-bold text-white">
                    {selectedProject.projectTitle}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {selectedProject.summary}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Target Budget
                    </div>
                    <div className="font-semibold text-[#55E392] mt-0.5">
                      {selectedProject.clientTargetBudget || 'Flexible'}
                    </div>
                  </div>
                  {selectedProject.estimatedBudgetRange && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">
                        Market Est.
                      </div>
                      <div className="font-semibold text-slate-300 mt-0.5">
                        {selectedProject.estimatedBudgetRange}
                      </div>
                    </div>
                  )}
                  <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] px-3.5 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      Timeline
                    </div>
                    <div className="font-semibold text-white mt-0.5">
                      {selectedProject.estimatedTimeline || 'Flexible'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {selectedProject.recommendedSkills.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 mr-1">Required skills:</span>
                    {selectedProject.recommendedSkills.map((skill, sIdx) => (
                      <span
                        key={`${skill}-${sIdx}`}
                        className="rounded-lg bg-[#2A2F4D] border border-white/[0.08] px-2.5 py-0.5 text-[11px] font-medium text-slate-300"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                )}

                {(selectedProject.problemStatement || selectedProject.coreFeatures.length > 0) && (
                  <button
                    type="button"
                    onClick={() => setShowFullScope((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3 py-1.5 text-[11px] font-semibold text-slate-300 hover:text-white transition cursor-pointer ml-auto"
                  >
                    {showFullScope ? (
                      <>
                        Hide Scope & Features
                        <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        View Scope & Features ({selectedProject.coreFeatures.length})
                        <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                )}
              </div>

              {showFullScope && (
                <div className="space-y-3 pt-2 border-t border-white/[0.08]">
                  {selectedProject.problemStatement && (
                    <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3.5 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        <Target className="w-3.5 h-3.5 text-indigo-400" />
                        Problem Statement
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">
                        {selectedProject.problemStatement}
                      </p>
                    </div>
                  )}

                  {selectedProject.coreFeatures.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Core Features ({selectedProject.coreFeatures.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                        {selectedProject.coreFeatures.map((feat) => (
                          <div
                            key={feat}
                            className="flex items-start gap-2 rounded-lg bg-[#0E1019] border border-white/[0.08] px-3 py-2 text-xs text-slate-300"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#28C76F] shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Project Team Builder & Squad Roster */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-4 shadow-[0_12px_32px_rgba(12,14,28,0.28)]">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Layers className="w-4 h-4 text-[#00CFE8]" />
                  <h3 className="text-base font-bold text-white">
                    Project Team &amp; Squad Builder
                  </h3>
                  <span className="rounded-full border border-indigo-500/45 bg-indigo-600/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-indigo-200">
                    {selectedProject.hiringMode === 'TEAM'
                      ? `Team · ${teamDetail?.teamSummary.totalRoles ?? selectedProject.teamRoles?.length ?? 0} Roles`
                      : 'Single Freelancer'}
                  </span>
                  {teamDetail && teamDetail.teamSummary.totalSeats > 0 && (
                    <span className="rounded-full border border-[#28C76F]/40 bg-[#28C76F]/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#55E392] tabular-nums">
                      {teamDetail.teamSummary.filledSeats}/{teamDetail.teamSummary.totalSeats} Seats Filled
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  {teamPlanRationale ||
                    'Build a custom multi-role squad for this project if you want specialists working in parallel, or keep a single full-stack lead.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={planningTeam}
                  onClick={() => void handlePlanTeam('SINGLE')}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    selectedProject.hiringMode !== 'TEAM'
                      ? 'border-[#28C76F] bg-[#28C76F]/15 text-[#55E392]'
                      : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-indigo-500'
                  }`}
                >
                  Single Freelancer
                </button>
                <button
                  type="button"
                  disabled={planningTeam}
                  onClick={() => void handlePlanTeam('TEAM')}
                  className={`rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    selectedProject.hiringMode === 'TEAM'
                      ? 'border-[#00CFE8] bg-[#00CFE8]/15 text-[#4CE4F7]'
                      : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-[#00CFE8]'
                  }`}
                >
                  Make a Team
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
                  AI Plan Squad
                </button>
                {selectedProject.hiringMode === 'TEAM' && (
                  <button
                    type="button"
                    disabled={matchingAllRoles}
                    onClick={() => void handleMatchAllTeamRoles()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#00CFE8]/45 bg-[#00CFE8]/15 hover:bg-[#00CFE8]/25 disabled:opacity-50 px-3 py-1.5 text-[11px] font-semibold text-[#4CE4F7] cursor-pointer"
                  >
                    {matchingAllRoles ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Users className="w-3 h-3" />
                    )}
                    Match All Roles
                  </button>
                )}
                {(selectedProject.teamRoles?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowTeamEditor((v) => !v)}
                    className="rounded-lg border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500 px-3 py-1.5 text-[11px] font-semibold text-indigo-200 cursor-pointer"
                  >
                    {showTeamEditor ? 'Done Editing' : 'Customize Roles'}
                  </button>
                )}
                {selectedProject.hiringMode === 'TEAM' && onOpenTeamChat && (
                  <button
                    type="button"
                    onClick={() => onOpenTeamChat(selectedProject.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#28C76F] hover:bg-[#22B362] px-3 py-1.5 text-[11px] font-bold text-[#0B1E13] cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Open Team Chat
                  </button>
                )}
              </div>
            </div>

            {showTeamEditor && (
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-indigo-200">
                    Define Team Roles, Headcount &amp; Budget Split
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {PROJECT_ROLE_PRESETS.map((preset) => (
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
                      key={role.id ?? `proj-role-${idx}`}
                      className="grid sm:grid-cols-12 gap-2 items-center rounded-lg border border-[#2C314E] bg-[#131622] p-2.5 text-xs"
                    >
                      <input
                        type="text"
                        value={role.title}
                        onChange={(e) =>
                          setDraftRoles((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, title: e.target.value } : r)),
                          )
                        }
                        placeholder="Role title"
                        className="sm:col-span-3 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2.5 py-1.5 text-[11px] text-white"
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
                        placeholder="Skills (comma separated)"
                        className="sm:col-span-3 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2.5 py-1.5 text-[11px] text-white"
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
                        className="sm:col-span-3 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2.5 py-1.5 text-[11px] text-white"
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
                          title="Seats"
                          className="w-12 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2 py-1.5 text-[11px] text-white tabular-nums"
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
                          className="w-14 rounded-lg border border-white/[0.08] bg-[#0E1019] px-2 py-1.5 text-[11px] text-white tabular-nums"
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
                    (normalized to 100% on save)
                  </span>
                  <button
                    type="button"
                    disabled={savingTeam || draftRoles.length === 0}
                    onClick={() => void handleSaveCustomTeam()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#28C76F] hover:bg-[#22B362] disabled:opacity-50 px-3.5 py-1.5 text-[11px] font-bold text-[#0B1E13] cursor-pointer"
                  >
                    {savingTeam ? 'Saving...' : 'Save Project Team'}
                  </button>
                </div>
              </div>
            )}

            {teamDetail && teamDetail.roles.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {teamDetail.roles.map((role) => {
                  const acceptedMembers = role.members.filter((m) => m.status === 'ACCEPTED');
                  const pendingMembers = role.members.filter((m) => m.status !== 'ACCEPTED');
                  const headcount = role.headcount ?? 1;
                  const isFilled = acceptedMembers.length >= headcount;

                  return (
                    <div
                      key={role.id}
                      className="rounded-xl border border-[#323652] bg-[#0E1019] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-white">{role.title}</div>
                            <div className="text-[11px] text-[#55E392] font-semibold mt-0.5">
                              {role.allocatedBudget
                                ? `$${role.allocatedBudget.toLocaleString('en-US')} (${role.budgetSharePct}%)`
                                : `${role.budgetSharePct}% budget share`}
                              {role.estimatedDuration ? ` · ${role.estimatedDuration}` : ''}
                            </div>
                          </div>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                              isFilled
                                ? 'bg-[#28C76F]/20 text-[#55E392] border border-[#28C76F]/40'
                                : acceptedMembers.length > 0
                                  ? 'bg-[#00CFE8]/20 text-[#4CE4F7] border border-[#00CFE8]/40'
                                  : 'bg-[#252942] text-slate-300 border border-white/[0.08]'
                            }`}
                          >
                            {acceptedMembers.length}/{headcount} Hired
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-400 leading-relaxed line-clamp-2">
                          {role.responsibilities}
                        </p>

                        {role.requiredSkills.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {role.requiredSkills.slice(0, 4).map((s) => (
                              <span
                                key={s}
                                className="rounded-md bg-[#131622] border border-white/[0.08] px-2 py-0.5 text-[10px] text-slate-300"
                              >
                                {s}
                              </span>
                            ))}
                          </div>
                        )}

                        {role.members.length > 0 ? (
                          <div className="space-y-1.5 pt-1">
                            {acceptedMembers.map((member) => (
                              <div
                                key={member.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-[#28C76F]/35 bg-[#28C76F]/10 px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <FreelancerAvatar
                                    name={member.freelancer?.fullName ?? 'Freelancer'}
                                    avatarUrl={member.freelancer?.avatarUrl ?? null}
                                    fallbackSeed={member.freelancerUserId}
                                    sizeClassName="h-6 w-6"
                                  />
                                  <span className="font-semibold text-white truncate">
                                    {member.freelancer?.fullName}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {member.conversationId && onOpenChat && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenChat(member.conversationId)}
                                      className="text-[10px] font-semibold text-[#55E392] hover:underline cursor-pointer"
                                    >
                                      DM
                                    </button>
                                  )}
                                  {onOpenContracts && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenContracts(member.id)}
                                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-indigo-300 hover:text-white cursor-pointer"
                                    >
                                      <FileSignature className="w-3 h-3" />
                                      {member.contract ? member.contract.contractCode : 'Contract'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                            {pendingMembers.map((member) => (
                              <div
                                key={member.id}
                                className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#131622] px-2.5 py-1.5 text-[11px]"
                              >
                                <span className="text-slate-200 truncate">
                                  {member.freelancer?.fullName}
                                </span>
                                <span className="text-[10px] font-medium text-[#FFB976] shrink-0">
                                  {member.status === 'INVITED' ? 'Invited' : 'Shortlisted'}
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="rounded-lg border border-dashed border-[#363B59] px-3 py-2 text-[11px] text-slate-400">
                            No freelancer assigned to this seat yet.
                          </div>
                        )}
                      </div>

                      {!isFilled && onOpenFindFreelancers && (
                        <button
                          type="button"
                          onClick={() => onOpenFindFreelancers(selectedProject.id, role.id)}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-600/15 hover:bg-indigo-600/25 px-3 py-1.5 text-[11px] font-semibold text-indigo-200 transition cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3" />
                          Find Talent for {role.title}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-[#363B59] bg-[#0E1019] p-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-300">
                  No team roles configured yet. Click <strong className="text-white">Make a Team</strong> or{' '}
                  <strong className="text-white">AI Plan Squad</strong> to split this project into specialist roles.
                </p>
              </div>
            )}
          </div>

          {/* Full-Width Shortlisted Freelancers Workspace */}
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-4 shadow-[0_12px_32px_rgba(12,14,28,0.3)]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-white">
                    Shortlisted Freelancers
                  </h3>
                  {averageMatchScore !== null && (
                    <span className="rounded-full bg-[#28C76F]/15 border border-[#28C76F]/35 px-2.5 py-0.5 text-[11px] font-semibold text-[#55E392]">
                      Avg {averageMatchScore}% AI Fit
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {shortlistedMatches.length} shortlisted · {invitedMatches.length} invited for{' '}
                  <span className="text-white font-medium">
                    {selectedProject.projectTitle}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {allSavedMatches.length > 0 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={freelancerSearch}
                      onChange={(e) => setFreelancerSearch(e.target.value)}
                      placeholder="Filter shortlisted..."
                      className="w-44 sm:w-52 rounded-xl border border-white/[0.08] bg-[#0E1019] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}

                <div className="inline-flex rounded-xl bg-[#0E1019] p-1 border border-white/[0.08] text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('ALL')}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      statusFilter === 'ALL'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    All ({allSavedMatches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('SHORTLISTED')}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      statusFilter === 'SHORTLISTED'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Shortlisted ({shortlistedMatches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('INVITED')}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      statusFilter === 'INVITED'
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Invited ({invitedMatches.length})
                  </button>
                </div>
              </div>
            </div>

            {loadingDetails ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-slate-300">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                Loading shortlisted freelancers...
              </div>
            ) : displayedFreelancers.length === 0 ? (
              <div className="rounded-2xl border border-white/[0.08] bg-[#0E1019] p-8 text-center space-y-3">
                <Users className="w-8 h-8 text-slate-400 mx-auto" />
                <h4 className="text-sm font-semibold text-white">
                  {allSavedMatches.length === 0
                    ? 'No freelancers shortlisted for this project yet'
                    : 'No shortlisted freelancers match your filter'}
                </h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {allSavedMatches.length === 0
                    ? "Click Find & Shortlist Freelancers above to run AI matching and save top candidates into this project's shortlist."
                    : 'Try clearing the filter or switching between All, Shortlisted, and Invited tabs.'}
                </p>
                {allSavedMatches.length === 0 && onOpenFindFreelancers && (
                  <button
                    type="button"
                    onClick={() => onOpenFindFreelancers(selectedProject.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Find & Shortlist Freelancers
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {displayedFreelancers.map((match) => {
                  const f = match.freelancer;
                  if (!f) return null;
                  const badge =
                    match.status === 'ACCEPTED'
                      ? STATUS_BADGE.ACCEPTED
                      : match.status === 'INVITED'
                        ? STATUS_BADGE.INVITED
                        : STATUS_BADGE.SHORTLISTED;
                  const isBusy = updatingMatchId === match.id;

                  return (
                    <div
                      key={match.id}
                      className="overflow-hidden rounded-2xl border border-[#363B59] bg-[#0E1019] flex flex-col justify-between shadow-[0_8px_24px_rgba(12,14,28,0.22)]"
                    >
                      <div>
                        <div className="relative h-24 w-full">
                          <FreelancerCover
                            name={f.fullName}
                            backgroundImageUrl={f.backgroundImageUrl}
                            fallbackSeed={f.githubUsername || f.userId}
                            className="h-24 w-full"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-[#1C1F33]/95 via-transparent to-transparent" />
                          {f.experienceYears !== null && (
                            <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#0E1019]/80 backdrop-blur-sm border border-white/[0.08] px-2.5 py-0.5 text-[10.5px] font-medium text-slate-300">
                              <Briefcase className="w-3 h-3 text-indigo-400" />
                              {f.experienceYears} yrs exp
                            </div>
                          )}
                          <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-xl bg-[#0E1019]/85 backdrop-blur-sm border border-[#28C76F]/45 px-2.5 py-0.5 text-[11px] font-bold text-[#55E392]">
                            {match.matchScore}% Match
                          </div>
                        </div>

                        <div className="px-4 pb-4 pt-0 space-y-3">
                          <div className="relative -mt-7 flex items-end justify-between gap-2">
                            <FreelancerAvatar
                              name={f.fullName}
                              avatarUrl={f.avatarUrl}
                              fallbackSeed={f.githubUsername || f.userId}
                              sizeClassName="h-14 w-14 ring-4 ring-[#1C1F33]"
                            />
                            <span
                              className={`mb-0.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold shrink-0 ${badge.className}`}
                            >
                              {badge.label}
                            </span>
                          </div>

                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h4 className="text-sm font-bold text-white truncate">
                                {f.fullName}
                              </h4>
                              {match.roleTitle && (
                                <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/40 px-2 py-0.5 text-[10px] font-semibold text-[#4CE4F7]">
                                  {match.roleTitle}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-300 leading-snug line-clamp-2">
                              {f.headline || 'VerifiedLog Freelancer'}
                            </p>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                            <div className="rounded-lg bg-[#131622] border border-white/[0.08] px-2 py-1.5 text-center">
                              <div className="text-slate-400">Skills</div>
                              <div className="font-semibold text-white">{match.skillScore}%</div>
                            </div>
                            <div className="rounded-lg bg-[#131622] border border-white/[0.08] px-2 py-1.5 text-center">
                              <div className="text-slate-400">Rate Fit</div>
                              <div className="font-semibold text-white">{match.rateFitScore}%</div>
                            </div>
                            <div className="rounded-lg bg-[#131622] border border-white/[0.08] px-2 py-1.5 text-center">
                              <div className="text-slate-400">Avail.</div>
                              <div className="font-semibold text-white">
                                {match.availabilityScore}%
                              </div>
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#131622] border border-[#353A5C] p-3 space-y-1.5">
                            <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
                              {match.explanation}
                            </p>
                            {match.fitHighlights.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {match.fitHighlights.slice(0, 2).map((hl) => (
                                  <span
                                    key={hl}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#0E1019] px-2 py-0.5 text-[10.5px] text-[#B8D7FF]"
                                  >
                                    <CheckCircle2 className="w-3 h-3 text-[#28C76F]" />
                                    {hl}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {match.matchedSkills.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {match.matchedSkills.slice(0, 6).map((s, sIdx) => (
                                <span
                                  key={`${s}-${sIdx}`}
                                  className="rounded-lg bg-[#28C76F]/15 border border-[#28C76F]/35 px-2 py-0.5 text-[10.5px] font-medium text-[#55E392]"
                                >
                                  ✓ {s}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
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
                                  <span className="text-slate-300">
                                    · {match.proposal.proposedTimeline}
                                  </span>
                                ) : null}
                              </div>
                              {match.proposal.proposalNote && (
                                <p className="text-[11px] text-slate-300">
                                  {match.proposal.proposalNote}
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-white/[0.08] bg-[#0E1019]">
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
                          {selectedProject.hiringMode === 'TEAM' &&
                            (selectedProject.teamRoles?.length ?? 0) > 0 && (
                              <select
                                aria-label="Assign freelancer to team role"
                                disabled={isBusy}
                                value={match.teamRoleId ?? ''}
                                onChange={(e) =>
                                  void handleAssignMatchRole(match.id, e.target.value || null)
                                }
                                className="rounded-lg border border-white/[0.08] bg-[#131622] px-2 py-1.5 text-[11px] text-slate-200 focus:border-[#00CFE8] focus:outline-none"
                              >
                                <option value="">Unassigned</option>
                                {selectedProject.teamRoles?.map((r) => (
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
                              <MessageSquare className="w-3 h-3" />
                              Open Chat
                            </button>
                          ) : (
                            <>
                              {match.status !== 'INVITED' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleUpdateStatus(match.id, 'INVITED')}
                                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-semibold text-white transition cursor-pointer"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <UserCheck className="w-3 h-3" />
                                  )}
                                  Invite
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleUpdateStatus(match.id, 'SUGGESTED')}
                                title="Remove from shortlist"
                                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#131622] hover:bg-[#2B2F4A] disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white transition cursor-pointer"
                              >
                                <UserMinus className="w-3 h-3" />
                                Remove
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
