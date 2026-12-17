import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  DollarSign,
  ExternalLink,
  FolderKanban,
  FolderOpen,
  Github,
  Lightbulb,
  Loader2,
  MapPin,
  MessageSquare,
  Search,
  Sparkles,
  Star,
  Target,
  UserCheck,
  UserMinus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  ApprovedBriefSummary,
  FreelancerMatchRecord,
  MatchStatus,
} from '../types/matching';
import { FreelancerAvatar } from './FreelancerAvatar';
import { FreelancerCover } from './FreelancerCover';

interface ClientProjectsWorkspaceProps {
  searchQuery?: string;
  onOpenIdeaExplain?: () => void;
  onOpenFindFreelancers?: (sessionId: string) => void;
  onOpenChat?: (conversationId?: string | null) => void;
}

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
}: ClientProjectsWorkspaceProps) {
  const [projects, setProjects] = useState<ApprovedBriefSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedProject, setSelectedProject] = useState<ApprovedBriefSummary | null>(null);
  const [matches, setMatches] = useState<FreelancerMatchRecord[]>([]);
  const [showProjectsDrawer, setShowProjectsDrawer] = useState(false);
  const [showFullScope, setShowFullScope] = useState(false);
  const [freelancerSearch, setFreelancerSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'SHORTLISTED' | 'INVITED'>('ALL');
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [updatingMatchId, setUpdatingMatchId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    setShowFullScope(false);
    setFreelancerSearch('');
    setStatusFilter('ALL');
    setMatches([]);

    if (!selectedProjectId) {
      setSelectedProject(null);
      return;
    }

    const preview = projects.find((p) => p.id === selectedProjectId) ?? null;
    if (preview) {
      setSelectedProject(preview);
    }

    let cancelled = false;
    setLoadingDetails(true);
    setError(null);

    apiRequest<{
      session: ApprovedBriefSummary;
      matches: FreelancerMatchRecord[];
    }>(`/matching/sessions/${selectedProjectId}`)
      .then((res) => {
        if (cancelled) return;
        setSelectedProject(res.session);
        setMatches(res.matches);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load project shortlist');
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingDetails(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedProjectId]);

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
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update freelancer status');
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
      <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] p-12 flex flex-col items-center justify-center gap-3 text-xs text-[#CBD0EC]">
        <Loader2 className="w-6 h-6 animate-spin text-[#7367F0]" />
        <span>Loading your approved projects...</span>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] p-10 text-center space-y-4 shadow-[0_10px_30px_rgba(12,14,28,0.3)]">
        <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center mx-auto shadow-[0_6px_18px_rgba(115,103,240,0.4)]">
          <FolderKanban className="w-6 h-6 text-white" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-lg font-bold text-white">No Approved Projects Yet</h2>
          <p className="text-xs text-[#B6BBD6] max-w-md mx-auto leading-relaxed">
            Scope and approve your project brief in AI Idea Explainer first. Once approved, your projects and shortlisted freelancers appear here.
          </p>
        </div>
        {onOpenIdeaExplain && (
          <button
            type="button"
            onClick={onOpenIdeaExplain}
            className="inline-flex items-center gap-2 rounded-xl bg-[#7367F0] hover:bg-[#6256E3] px-4 py-2.5 text-xs font-semibold text-white transition cursor-pointer"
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
      <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shadow-[0_10px_30px_rgba(12,14,28,0.3)]">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center shadow-[0_6px_18px_rgba(115,103,240,0.4)] shrink-0">
            <FolderKanban className="w-5 h-5 text-white" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-[17px] font-bold text-white tracking-tight">
                Projects & Shortlisted Freelancers
              </h2>
              <span className="rounded-full bg-[#7367F0]/25 border border-[#7367F0]/50 px-2.5 py-0.5 text-[11px] font-semibold text-[#D3CEFF]">
                Shortlist &amp; Invites
              </span>
              {selectedProject && (
                <span className="rounded-full bg-[#28C76F]/20 border border-[#28C76F]/45 px-2.5 py-0.5 text-[11px] font-semibold text-[#55E392]">
                  {allSavedMatches.length} Shortlisted
                </span>
              )}
              {selectedProject && (
                <span className="rounded-full bg-[#00CFE8]/15 border border-[#00CFE8]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#4CE4F7]">
                  {selectedProject.hiringMode === 'TEAM'
                    ? `Team · ${selectedProject.teamRoles?.length || 'Multi'} Roles`
                    : 'Single Freelancer'}
                </span>
              )}
            </div>
            <p className="text-xs text-[#B6BBD6] mt-0.5">
              Select a project from All Projects to view its brief details and manage your shortlisted freelancers.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedProject && (
            <button
              type="button"
              onClick={() => setSelectedProjectId(null)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#454B73] bg-[#1C1F33] hover:border-[#7367F0] px-3 py-2 text-xs font-semibold text-[#CBD0EC] hover:text-white transition cursor-pointer"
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
                : 'border-[#454B73] bg-[#1C1F33] text-[#E6E8F6] hover:border-[#7367F0]'
            }`}
          >
            <FolderOpen className="w-4 h-4" />
            All Projects ({filteredProjects.length})
          </button>

          {selectedProject && onOpenFindFreelancers && (
            <button
              type="button"
              onClick={() => onOpenFindFreelancers(selectedProject.id)}
              className="inline-flex items-center gap-2 rounded-xl bg-[#7367F0] hover:bg-[#6256E3] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(115,103,240,0.35)] transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Find & Shortlist Freelancers
            </button>
          )}
        </div>
      </div>

      {/* Collapsible All Projects Drawer */}
      {showProjectsDrawer && (
        <div className="rounded-2xl border border-[#454B73] bg-[#22253B] p-4 shadow-2xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#CBD0EC]">
              All Approved Projects ({filteredProjects.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowProjectsDrawer(false)}
              className="p-1 rounded-lg text-[#B6BBD6] hover:text-white hover:bg-[#2E324F] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {filteredProjects.length === 0 ? (
            <p className="text-xs text-[#B6BBD6] py-3">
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
                        ? 'border-[#7367F0] bg-[#2C3052]'
                        : 'border-[#3B4063] bg-[#1A1D30] hover:border-[#636AE8]'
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
                    <p className="text-[11px] text-[#A2A6C3] line-clamp-2 leading-relaxed">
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
                      <span className="text-[#9AA0C2] ml-auto">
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
        <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] p-5 sm:p-6 space-y-4 shadow-[0_12px_32px_rgba(12,14,28,0.28)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#323652]">
            <div>
              <h3 className="text-base font-bold text-white">
                Select a Project ({filteredProjects.length})
              </h3>
              <p className="text-xs text-[#9AA0C2] mt-0.5">
                Click any approved project card below to view its details and shortlisted freelancers.
              </p>
            </div>
          </div>

          {filteredProjects.length === 0 ? (
            <p className="text-xs text-[#B6BBD6] py-6 text-center">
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
                    className="group overflow-hidden rounded-2xl border border-[#363B59] bg-[#1C1F33] hover:border-[#7367F0] text-left transition flex flex-col justify-between shadow-[0_8px_24px_rgba(12,14,28,0.22)] cursor-pointer"
                  >
                    <div>
                      <div className="h-1.5 w-full bg-gradient-to-r from-[#7367F0] via-[#5E72E4] to-[#00CFE8]" />
                      <div className="p-5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex flex-wrap gap-1.5">
                            {project.platforms.map((p) => (
                              <span
                                key={p}
                                className="rounded-md bg-[#7367F0]/20 border border-[#7367F0]/40 px-2 py-0.5 text-[10px] font-medium text-[#E2DFFF]"
                              >
                                {formatPlatform(p)}
                              </span>
                            ))}
                          </div>
                          <span className="rounded-full bg-[#28C76F]/20 border border-[#28C76F]/40 px-2 py-0.5 text-[10px] font-semibold text-[#55E392] shrink-0">
                            Approved
                          </span>
                        </div>

                        <div className="space-y-1.5">
                          <h4 className="text-sm font-bold text-white group-hover:text-[#D3CEFF] transition">
                            {project.projectTitle}
                          </h4>
                          <p className="text-xs text-[#A2A6C3] line-clamp-2 leading-relaxed">
                            {project.summary}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[11px]">
                          <div className="rounded-lg bg-[#25283E] border border-[#323652] px-2.5 py-2">
                            <div className="text-[10px] text-[#8E93B4]">Target Budget</div>
                            <div className="font-semibold text-[#55E392] truncate mt-0.5">
                              {project.clientTargetBudget || 'Flexible'}
                            </div>
                          </div>
                          <div className="rounded-lg bg-[#25283E] border border-[#323652] px-2.5 py-2">
                            <div className="text-[10px] text-[#8E93B4]">Timeline</div>
                            <div className="font-semibold text-white truncate mt-0.5">
                              {project.estimatedTimeline || 'Flexible'}
                            </div>
                          </div>
                        </div>

                        {project.recommendedSkills.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {project.recommendedSkills.slice(0, 4).map((skill) => (
                              <span
                                key={skill}
                                className="rounded-md bg-[#25283E] border border-[#383E63] px-2 py-0.5 text-[10.5px] text-[#CBD0EC]"
                              >
                                {skill}
                              </span>
                            ))}
                            {project.recommendedSkills.length > 4 && (
                              <span className="text-[10.5px] text-[#8E93B4] self-center">
                                +{project.recommendedSkills.length - 4}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-5 py-3 border-t border-[#323652] bg-[#181B2C] flex items-center justify-between gap-2 text-[11px]">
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
          <div className="overflow-hidden rounded-2xl border border-[#3B4063] bg-[#21243A] shadow-[0_10px_28px_rgba(12,14,28,0.24)]">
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
                        className="rounded-md bg-[#7367F0]/20 border border-[#7367F0]/40 px-2 py-0.5 text-[10.5px] font-medium text-[#E2DFFF]"
                      >
                        {formatPlatform(p)}
                      </span>
                    ))}
                  </div>
                  <h3 className="text-lg font-bold text-white">
                    {selectedProject.projectTitle}
                  </h3>
                  <p className="text-xs text-[#CBD0EC] leading-relaxed">
                    {selectedProject.summary}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="rounded-xl border border-[#323652] bg-[#1A1D2E] px-3.5 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#8E93B4]">
                      Target Budget
                    </div>
                    <div className="font-semibold text-[#55E392] mt-0.5">
                      {selectedProject.clientTargetBudget || 'Flexible'}
                    </div>
                  </div>
                  {selectedProject.estimatedBudgetRange && (
                    <div className="rounded-xl border border-[#323652] bg-[#1A1D2E] px-3.5 py-2.5">
                      <div className="text-[10px] uppercase tracking-wider text-[#8E93B4]">
                        Market Est.
                      </div>
                      <div className="font-semibold text-[#E6E8F6] mt-0.5">
                        {selectedProject.estimatedBudgetRange}
                      </div>
                    </div>
                  )}
                  <div className="rounded-xl border border-[#323652] bg-[#1A1D2E] px-3.5 py-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-[#8E93B4]">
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
                    <span className="text-[11px] text-[#8E93B4] mr-1">Required skills:</span>
                    {selectedProject.recommendedSkills.map((skill) => (
                      <span
                        key={skill}
                        className="rounded-lg bg-[#2A2F4D] border border-[#434973] px-2.5 py-0.5 text-[11px] font-medium text-[#E6E8F6]"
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#3B4063] bg-[#1A1D2E] hover:border-[#7367F0] px-3 py-1.5 text-[11px] font-semibold text-[#CBD0EC] hover:text-white transition cursor-pointer ml-auto"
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
                <div className="space-y-3 pt-2 border-t border-[#323652]">
                  {selectedProject.problemStatement && (
                    <div className="rounded-xl border border-[#323652] bg-[#1A1D2E] p-3.5 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8E93B4]">
                        <Target className="w-3.5 h-3.5 text-[#7367F0]" />
                        Problem Statement
                      </div>
                      <p className="text-xs text-[#C7CBE6] leading-relaxed">
                        {selectedProject.problemStatement}
                      </p>
                    </div>
                  )}

                  {selectedProject.coreFeatures.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8E93B4]">
                        Core Features ({selectedProject.coreFeatures.length})
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                        {selectedProject.coreFeatures.map((feat) => (
                          <div
                            key={feat}
                            className="flex items-start gap-2 rounded-lg bg-[#1A1D2E] border border-[#323652] px-3 py-2 text-xs text-[#E6E8F6]"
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

          {/* Full-Width Shortlisted Freelancers Workspace */}
          <div className="rounded-2xl border border-[#3B4063] bg-[#25283E] p-5 space-y-4 shadow-[0_12px_32px_rgba(12,14,28,0.3)]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#323652]">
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
                <p className="text-xs text-[#9AA0C2] mt-0.5">
                  {shortlistedMatches.length} shortlisted · {invitedMatches.length} invited for{' '}
                  <span className="text-white font-medium">
                    {selectedProject.projectTitle}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {allSavedMatches.length > 0 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#8E93B4] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={freelancerSearch}
                      onChange={(e) => setFreelancerSearch(e.target.value)}
                      placeholder="Filter shortlisted..."
                      className="w-44 sm:w-52 rounded-xl border border-[#3B4063] bg-[#1A1D2E] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-[#787DA0] focus:border-[#7367F0] focus:outline-none"
                    />
                  </div>
                )}

                <div className="inline-flex rounded-xl bg-[#1A1D2E] p-1 border border-[#323652] text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setStatusFilter('ALL')}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      statusFilter === 'ALL'
                        ? 'bg-[#7367F0] text-white'
                        : 'text-[#A2A6C3] hover:text-white'
                    }`}
                  >
                    All ({allSavedMatches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('SHORTLISTED')}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      statusFilter === 'SHORTLISTED'
                        ? 'bg-[#7367F0] text-white'
                        : 'text-[#A2A6C3] hover:text-white'
                    }`}
                  >
                    Shortlisted ({shortlistedMatches.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatusFilter('INVITED')}
                    className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                      statusFilter === 'INVITED'
                        ? 'bg-[#7367F0] text-white'
                        : 'text-[#A2A6C3] hover:text-white'
                    }`}
                  >
                    Invited ({invitedMatches.length})
                  </button>
                </div>
              </div>
            </div>

            {loadingDetails ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#B6BBD6]">
                <Loader2 className="w-5 h-5 animate-spin text-[#7367F0]" />
                Loading shortlisted freelancers...
              </div>
            ) : displayedFreelancers.length === 0 ? (
              <div className="rounded-2xl border border-[#323652] bg-[#1C1F33] p-8 text-center space-y-3">
                <Users className="w-8 h-8 text-[#8E93B4] mx-auto" />
                <h4 className="text-sm font-semibold text-white">
                  {allSavedMatches.length === 0
                    ? 'No freelancers shortlisted for this project yet'
                    : 'No shortlisted freelancers match your filter'}
                </h4>
                <p className="text-xs text-[#A2A6C3] max-w-md mx-auto">
                  {allSavedMatches.length === 0
                    ? "Click Find & Shortlist Freelancers above to run AI matching and save top candidates into this project's shortlist."
                    : 'Try clearing the filter or switching between All, Shortlisted, and Invited tabs.'}
                </p>
                {allSavedMatches.length === 0 && onOpenFindFreelancers && (
                  <button
                    type="button"
                    onClick={() => onOpenFindFreelancers(selectedProject.id)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#7367F0] hover:bg-[#6256E3] px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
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
                      className="overflow-hidden rounded-2xl border border-[#363B59] bg-[#1C1F33] flex flex-col justify-between shadow-[0_8px_24px_rgba(12,14,28,0.22)]"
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
                            <div className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-[#16192B]/80 backdrop-blur-sm border border-[#3B4063] px-2.5 py-0.5 text-[10.5px] font-medium text-[#E6E8F6]">
                              <Briefcase className="w-3 h-3 text-[#7367F0]" />
                              {f.experienceYears} yrs exp
                            </div>
                          )}
                          <div className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-xl bg-[#16192B]/85 backdrop-blur-sm border border-[#28C76F]/45 px-2.5 py-0.5 text-[11px] font-bold text-[#55E392]">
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
                            <p className="text-xs text-[#B6BBD6] leading-snug line-clamp-2">
                              {f.headline || 'VerifiedLog Freelancer'}
                            </p>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 text-[10.5px]">
                            <div className="rounded-lg bg-[#25283E] border border-[#323652] px-2 py-1.5 text-center">
                              <div className="text-[#8E93B4]">Skills</div>
                              <div className="font-semibold text-white">{match.skillScore}%</div>
                            </div>
                            <div className="rounded-lg bg-[#25283E] border border-[#323652] px-2 py-1.5 text-center">
                              <div className="text-[#8E93B4]">Rate Fit</div>
                              <div className="font-semibold text-white">{match.rateFitScore}%</div>
                            </div>
                            <div className="rounded-lg bg-[#25283E] border border-[#323652] px-2 py-1.5 text-center">
                              <div className="text-[#8E93B4]">Avail.</div>
                              <div className="font-semibold text-white">
                                {match.availabilityScore}%
                              </div>
                            </div>
                          </div>

                          <div className="rounded-xl bg-[#25283E] border border-[#353A5C] p-3 space-y-1.5">
                            <p className="text-xs text-[#E6E8F6] leading-relaxed line-clamp-3">
                              {match.explanation}
                            </p>
                            {match.fitHighlights.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {match.fitHighlights.slice(0, 2).map((hl) => (
                                  <span
                                    key={hl}
                                    className="inline-flex items-center gap-1 rounded-md bg-[#1B1E30] px-2 py-0.5 text-[10.5px] text-[#B8D7FF]"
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
                              {match.matchedSkills.slice(0, 6).map((s) => (
                                <span
                                  key={s}
                                  className="rounded-lg bg-[#28C76F]/15 border border-[#28C76F]/35 px-2 py-0.5 text-[10.5px] font-medium text-[#55E392]"
                                >
                                  ✓ {s}
                                </span>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#A2A6C3]">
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
                                <MapPin className="w-3.5 h-3.5 text-[#8E93B4]" />
                                {f.location}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[#323652] bg-[#181B2C]">
                        <div className="flex items-center gap-3 text-xs">
                          {f.portfolioUrl && (
                            <a
                              href={f.portfolioUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#A9AEE0] hover:text-white"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Portfolio
                            </a>
                          )}
                          {f.githubUrl && (
                            <a
                              href={f.githubUrl}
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
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#7367F0] hover:bg-[#6256E3] disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-semibold text-white transition cursor-pointer"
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
                                className="inline-flex items-center gap-1 rounded-lg border border-[#3B4063] bg-[#22253B] hover:bg-[#2B2F4A] disabled:opacity-50 px-2.5 py-1.5 text-[11px] font-medium text-[#C7CBE6] hover:text-white transition cursor-pointer"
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
