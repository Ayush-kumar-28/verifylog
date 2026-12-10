import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import {
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  DollarSign,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  Loader2,
  MessageSquare,
  Settings,
  Upload,
  UserCircle,
  XCircle,
} from 'lucide-react';
import { CommunicationWorkspace } from '../components/CommunicationWorkspace';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { FreelancerAvatar } from '../components/FreelancerAvatar';
import { FreelancerCover } from '../components/FreelancerCover';
import {
  VerifyLogDashboardView,
  type ProjectRow,
} from '../components/VerifyLogDashboardView';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { readAvatarFileAsDataUrl, readCoverFileAsDataUrl } from '../lib/avatar';
import { createChatWebSocket } from '../lib/chatSocket';
import type { FreelancerDashboardData } from '../types/auth';
import type { FreelancerMatchedJob } from '../types/matching';

const FREELANCER_BASE_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'primary' },
  { id: 'jobs', label: 'Matched Jobs', icon: Briefcase, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 3' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 4' },
  { id: 'communication', label: 'Communication', icon: MessageSquare, section: 'workspace', hasChevron: true, phaseBadge: 'Live Chat' },
  { id: 'financials', label: 'Earnings', icon: DollarSign, section: 'reports', hasChevron: true, phaseBadge: 'Phase 6' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, section: 'reports', hasChevron: true, phaseBadge: 'Phase 5' },
  { id: 'timeline', label: 'Milestones', icon: Clock, section: 'reports', badge: 2, badgeTone: 'red', hasChevron: true, phaseBadge: 'Phase 4' },
  { id: 'profile', label: 'My Profile', icon: UserCircle, section: 'reports', hasChevron: true },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'misc' },
  { id: 'help', label: 'Help & Support', icon: HelpCircle, section: 'misc' },
];

const FREELANCER_PROJECT_ROWS: ProjectRow[] = [
  {
    id: '#VL-4323',
    counterparty: 'Wade Warren',
    initials: 'WW',
    avatarGradient: 'from-indigo-400 to-violet-600',
    status: 'SENT',
    submissionDate: '18-12-2026',
    orderedOn: '06-12-2026',
    amount: '$ 2,561',
  },
  {
    id: '#VL-4324',
    counterparty: 'Jane Cooper',
    initials: 'JC',
    avatarGradient: 'from-cyan-400 to-blue-600',
    status: 'IN PROGRESS',
    submissionDate: '21-12-2026',
    orderedOn: '08-12-2026',
    amount: '$ 385',
  },
];

export function FreelancerDashboardPage() {
  const { user, refreshSession } = useAuth();
  const [activeNav, setActiveNav] = useState('dashboard');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<FreelancerDashboardData | null>(null);
  const [matchedJobs, setMatchedJobs] = useState<FreelancerMatchedJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [respondingMatchId, setRespondingMatchId] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(() => {
    apiRequest<FreelancerDashboardData>('/dashboard/freelancer')
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  const loadMatchedJobs = useCallback(() => {
    setLoadingJobs(true);
    apiRequest<{ jobs: FreelancerMatchedJob[] }>('/matching/freelancer/jobs')
      .then((res) => {
        setMatchedJobs(res.jobs);
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoadingJobs(false));
  }, []);

  const refreshUnreadCount = useCallback(() => {
    apiRequest<{ totalUnreadCount: number }>('/chat/conversations')
      .then((res) => setChatUnreadCount(res.totalUnreadCount ?? 0))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDashboard();
    loadMatchedJobs();
    refreshUnreadCount();
  }, [loadDashboard, loadMatchedJobs, refreshUnreadCount]);

  useEffect(() => {
    if (activeNav === 'jobs') {
      loadMatchedJobs();
    }
  }, [activeNav, loadMatchedJobs]);

  useEffect(() => {
    const handle = createChatWebSocket({
      onEvent: (event) => {
        if (event.type === 'message_created' || event.type === 'messages_read') {
          refreshUnreadCount();
          return;
        }
        if (event.type === 'invitation_updated') {
          refreshUnreadCount();
          loadMatchedJobs();
        }
      },
    });
    return () => {
      handle.close();
    };
  }, [refreshUnreadCount, loadMatchedJobs]);

  async function handleRespondToInvitation(matchId: string, action: 'ACCEPT' | 'DECLINE') {
    setRespondingMatchId(matchId);
    setError(null);
    try {
      const res = await apiRequest<{ status: 'ACCEPTED' | 'DECLINED'; conversationId: string | null }>(
        `/matching/freelancer/invitations/${matchId}/respond`,
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        },
      );
      setMatchedJobs((prev) =>
        prev.map((j) =>
          j.matchId === matchId
            ? { ...j, status: res.status, conversationId: res.conversationId }
            : j,
        ),
      );
      if (action === 'ACCEPT' && res.conversationId) {
        setSelectedConversationId(res.conversationId);
        setActiveNav('communication');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to respond to invitation');
    } finally {
      setRespondingMatchId(null);
    }
  }

  async function handleProfileImageChange(
    e: ChangeEvent<HTMLInputElement>,
    kind: 'avatar' | 'background',
  ) {
    const file = e.target.files?.[0];
    if (!file || !data?.profile) return;
    setSavingAvatar(true);
    setError(null);
    try {
      const nextImageUrl =
        kind === 'avatar'
          ? await readAvatarFileAsDataUrl(file)
          : await readCoverFileAsDataUrl(file);
      await apiRequest('/profiles/freelancer/media', {
        method: 'PATCH',
        body: JSON.stringify(
          kind === 'avatar'
            ? { avatarUrl: nextImageUrl }
            : { backgroundImageUrl: nextImageUrl },
        ),
      });
      loadDashboard();
      await refreshSession();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : kind === 'avatar'
            ? 'Failed to update profile picture'
            : 'Failed to update background image',
      );
    } finally {
      setSavingAvatar(false);
      e.target.value = '';
    }
  }

  const pendingInvitesCount = matchedJobs.filter((j) => j.status === 'INVITED').length;

  const navItems = FREELANCER_BASE_NAV.map((item) => {
    if (item.id === 'communication') {
      return {
        ...item,
        badge: chatUnreadCount > 0 ? chatUnreadCount : undefined,
        badgeTone: 'purple' as const,
      };
    }
    if (item.id === 'jobs' && pendingInvitesCount > 0) {
      return {
        ...item,
        badge: pendingInvitesCount,
        badgeTone: 'purple' as const,
      };
    }
    return item;
  });

  const currentItem = navItems.find((i) => i.id === activeNav);

  const profileSummary = data?.profile
    ? [
        { label: 'Headline', value: data.profile.headline ?? 'VerifiedLog Freelancer' },
        {
          label: 'Hourly Rate',
          value: `$${data.profile.hourlyRateMin ?? 0}–$${data.profile.hourlyRateMax ?? 0} ${data.profile.currency}/hr`,
        },
        {
          label: 'Availability',
          value: `${data.profile.availabilityStatus} (${data.profile.weeklyHours ?? 0} hrs/wk)`,
        },
        { label: 'Location', value: data.profile.location ?? 'Remote' },
      ]
    : [{ label: 'Status', value: 'Loading profile...' }];

  return (
    <DashboardShell
      roleLabel="Freelancer"
      workspaceSectionLabel="Freelancer Details"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={setActiveNav}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
    >
      {error && (
        <div className="mb-4 rounded-xl border border-[#EA5455]/40 bg-[#EA5455]/10 px-4 py-3 text-xs text-[#FCA5A5]">
          {error}
        </div>
      )}

      {activeNav === 'dashboard' ? (
        <VerifyLogDashboardView
          userName={user?.fullName || 'Freelancer'}
          role="FREELANCER"
          monthlyLabel="Your monthly earnings"
          monthlyValue="$48.9k"
          ctaLabel="View Earnings"
          onCtaClick={() => setActiveNav('financials')}
          quickStats={[
            { label: 'Matched Jobs', value: data?.stats.matchedJobs ?? 0, tone: 'purple' },
            { label: 'Active Applications', value: data?.stats.activeApplications ?? 0, tone: 'teal' },
            { label: 'Active Milestones', value: data?.stats.activeMilestones ?? 0, tone: 'red' },
            { label: 'Delivery Score', value: '85%', tone: 'green' },
          ]}
          counterpartyHeader="Client"
          projects={FREELANCER_PROJECT_ROWS}
          recentActivity={data?.recentActivity ?? []}
          profileSummary={profileSummary}
          searchQuery={searchQuery}
          onRefresh={loadDashboard}
        />
      ) : activeNav === 'communication' ? (
        <CommunicationWorkspace
          initialConversationId={selectedConversationId}
          searchQuery={searchQuery}
          onUnreadCountChange={setChatUnreadCount}
          onOpenRelatedWorkspace={() => setActiveNav('jobs')}
        />
      ) : (
        <div className="rounded-2xl border border-[#323652] bg-[#25283E] p-8 space-y-4 shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">{currentItem?.label}</h2>
              <p className="text-xs text-[#8E93B4] mt-1">
                VerifyLog Freelancer Workspace · {currentItem?.phaseBadge ?? 'Active Profile'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('dashboard')}
              className="rounded-lg bg-[#7367F0] hover:bg-[#6256E3] px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              Back to Dashboard
            </button>
          </div>
          {activeNav === 'jobs' ? (
            loadingJobs ? (
              <p className="text-xs text-[#A2A6C3] pt-2">Loading AI-matched project briefs...</p>
            ) : matchedJobs.length === 0 ? (
              <p className="text-xs text-[#A2A6C3] pt-2">
                No AI-matched project briefs yet. Once a client approves a brief and runs Phase 3 matching, matching opportunities will appear here.
              </p>
            ) : (
              <div className="grid gap-4 pt-2">
                {matchedJobs.map((job) => (
                    <div
                      key={job.matchId}
                      className="rounded-xl border border-[#323652] bg-[#1E2136] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-bold text-white">{job.project.title}</h3>
                            {job.status === 'INVITED' && (
                              <span className="rounded-full bg-[#FF9F43]/20 border border-[#FF9F43]/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FFB976]">
                                Client Invited You
                              </span>
                            )}
                            {job.status === 'ACCEPTED' && (
                              <span className="rounded-full bg-[#28C76F]/20 border border-[#28C76F]/45 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#55E392]">
                                Accepted · Chat Open
                              </span>
                            )}
                            {job.status === 'DECLINED' && (
                              <span className="rounded-full bg-[#EA5455]/15 border border-[#EA5455]/40 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#FCA5A5]">
                                Declined
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#8E93B4] mt-0.5">
                            {job.project.companyName || job.project.clientName} · Target Budget:{' '}
                            {job.project.clientTargetBudget || 'Flexible'} · Timeline:{' '}
                            {job.project.estimatedTimeline || 'Flexible'}
                          </p>
                        </div>
                        <span className="rounded-full bg-[#7367F0]/15 border border-[#7367F0]/40 px-2.5 py-0.5 text-xs font-bold text-[#D3CEFF]">
                          {job.matchScore}% Match
                        </span>
                      </div>
                      <p className="text-xs text-[#C7CBE6] leading-relaxed">{job.project.summary}</p>
                      <p className="text-xs text-[#A9AEE0]">{job.explanation}</p>
                      {job.matchedSkills.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {job.matchedSkills.map((s) => (
                            <span
                              key={s}
                              className="rounded-md bg-[#28C76F]/15 border border-[#28C76F]/35 px-2 py-0.5 text-[11px] text-[#55E392]"
                            >
                              {s}
                            </span>
                          ))}
                        </div>
                      )}

                      {(job.status === 'INVITED' || job.status === 'ACCEPTED') && (
                        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#2E3350]">
                          {job.status === 'INVITED' && (
                            <>
                              <button
                                type="button"
                                disabled={respondingMatchId === job.matchId}
                                onClick={() => void handleRespondToInvitation(job.matchId, 'DECLINE')}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#EA5455]/45 bg-[#EA5455]/10 hover:bg-[#EA5455]/20 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-[#FCA5A5] transition cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Decline
                              </button>
                              <button
                                type="button"
                                disabled={respondingMatchId === job.matchId}
                                onClick={() => void handleRespondToInvitation(job.matchId, 'ACCEPT')}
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
                            <button
                              type="button"
                              onClick={() => {
                                if (job.conversationId) {
                                  setSelectedConversationId(job.conversationId);
                                }
                                setActiveNav('communication');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-[#7367F0] hover:bg-[#6256E3] px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                              Open Chat with Client
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                ))}
              </div>
            )
          ) : activeNav === 'profile' && data?.profile ? (
            <div className="space-y-4 pt-2">
              <div className="overflow-hidden rounded-xl border border-[#323652] bg-[#1E2136]">
                <div className="relative h-32 w-full">
                  <FreelancerCover
                    name={user?.fullName || 'Freelancer'}
                    backgroundImageUrl={data.profile.backgroundImageUrl}
                    fallbackSeed={user?.id || 'verifylog'}
                    className="h-32 w-full"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1E2136]/90 via-transparent to-transparent" />
                </div>

                <div className="p-4 pt-0 space-y-3">
                  <div className="relative -mt-8 flex flex-wrap items-end justify-between gap-3">
                    <FreelancerAvatar
                      name={user?.fullName || 'Freelancer'}
                      avatarUrl={data.profile.avatarUrl}
                      fallbackSeed={user?.id || 'verifylog'}
                      sizeClassName="h-16 w-16 ring-4 ring-[#1E2136]"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-lg bg-[#7367F0] hover:bg-[#6256E3] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        {savingAvatar ? 'Updating...' : 'Change Profile Picture'}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={savingAvatar}
                          onChange={(e) => void handleProfileImageChange(e, 'avatar')}
                          className="hidden"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#434973] bg-[#252942] hover:bg-[#2F3554] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        {savingAvatar ? 'Updating...' : 'Change Background Image'}
                        <input
                          type="file"
                          accept="image/*"
                          disabled={savingAvatar}
                          onChange={(e) => void handleProfileImageChange(e, 'background')}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-white">{user?.fullName}</div>
                    <div className="text-xs text-[#8E93B4]">
                      Avatar & background visible to clients in Find Freelancers
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3 text-xs">
                {profileSummary.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-[#323652] bg-[#1E2136] p-3.5"
                  >
                    <div className="text-[#8E93B4]">{item.label}</div>
                    <div className="text-white font-medium mt-1">{item.value}</div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <p className="text-xs text-[#A2A6C3] leading-relaxed max-w-xl">
              {currentItem?.phaseBadge
                ? `This module is scheduled in ${currentItem.phaseBadge} of the VerifyLog roadmap. Phase 1 authentication, freelancer profile enforcement, and live audit logging are active.`
                : 'Manage your VerifyLog workspace configuration and account preferences.'}
            </p>
          )}
        </div>
      )}
    </DashboardShell>
  );
}
