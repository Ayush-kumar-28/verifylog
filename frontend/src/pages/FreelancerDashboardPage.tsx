import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import {
  BarChart3,
  Briefcase,
  Clock,
  DollarSign,
  FileSignature,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  MessageSquare,
  Settings,
  Upload,
  UserCircle,
} from 'lucide-react';
import { CommunicationWorkspace } from '../components/CommunicationWorkspace';
import { ContractsWorkspace } from '../components/ContractsWorkspace';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { FreelancerAvatar } from '../components/FreelancerAvatar';
import { FreelancerCover } from '../components/FreelancerCover';
import { FreelancerJobsWorkspace } from '../components/FreelancerJobsWorkspace';
import {
  VerifyLogDashboardView,
  type ProjectRow,
} from '../components/VerifyLogDashboardView';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  formatInitials,
  readAvatarFileAsDataUrl,
  readCoverFileAsDataUrl,
} from '../lib/avatar';
import { createChatWebSocket } from '../lib/chatSocket';
import type { FreelancerDashboardData } from '../types/auth';
import type { FreelancerMatchedJob } from '../types/matching';

const FREELANCER_BASE_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'primary' },
  { id: 'jobs', label: 'Matched Jobs', icon: Briefcase, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 3' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 3' },
  { id: 'communication', label: 'Communication', icon: MessageSquare, section: 'workspace', hasChevron: true, phaseBadge: 'Live Chat' },
  { id: 'contracts', label: 'Contracts', icon: FileSignature, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 4' },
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
  const [selectedContractMatchId, setSelectedContractMatchId] = useState<string | null>(null);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);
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
    if (activeNav === 'jobs' || activeNav === 'projects') {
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
        if (event.type === 'invitation_updated' || event.type === 'contract_updated') {
          refreshUnreadCount();
          loadMatchedJobs();
          if (event.type === 'contract_updated') {
            loadDashboard();
          }
        }
      },
    });
    return () => {
      handle.close();
    };
  }, [refreshUnreadCount, loadMatchedJobs, loadDashboard]);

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
  const activeEngagements = matchedJobs.filter(
    (j) => j.status === 'INVITED' || j.status === 'ACCEPTED',
  );
  const dashboardProjects: ProjectRow[] =
    activeEngagements.length > 0
      ? activeEngagements.map((j) => {
          const counterparty = j.project.companyName || j.project.clientName;
          return {
            id: `#${j.project.id.slice(-4).toUpperCase()} · ${j.project.title}`,
            counterparty,
            initials: formatInitials(counterparty),
            avatarGradient:
              j.status === 'ACCEPTED'
                ? 'from-emerald-400 to-teal-600'
                : 'from-amber-400 to-orange-600',
            status: j.status === 'ACCEPTED' ? 'IN PROGRESS' : 'SENT',
            submissionDate: j.project.estimatedTimeline || 'Flexible',
            orderedOn: new Date(j.updatedAt).toLocaleDateString('en-GB').replace(/\//g, '-'),
            amount: j.project.clientTargetBudget || j.project.estimatedBudgetRange || 'Flexible',
          };
        })
      : FREELANCER_PROJECT_ROWS;

  const navItems = FREELANCER_BASE_NAV.map((item) => {
    if (item.id === 'communication') {
      return {
        ...item,
        badge: chatUnreadCount > 0 ? chatUnreadCount : undefined,
        badgeTone: 'purple' as const,
      };
    }
    if ((item.id === 'jobs' || item.id === 'projects') && pendingInvitesCount > 0) {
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
          projects={dashboardProjects}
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
          onOpenContracts={(matchId, contractId) => {
            setSelectedContractMatchId(matchId ?? null);
            setSelectedContractId(contractId ?? null);
            setActiveNav('contracts');
          }}
        />
      ) : activeNav === 'contracts' ? (
        <ContractsWorkspace
          initialMatchId={selectedContractMatchId}
          initialContractId={selectedContractId}
          searchQuery={searchQuery}
          onOpenChat={(conversationId) => {
            if (conversationId) {
              setSelectedConversationId(conversationId);
            }
            setActiveNav('communication');
          }}
          onOpenRelatedWorkspace={() => setActiveNav('jobs')}
          onContractsChanged={loadDashboard}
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
          {activeNav === 'jobs' || activeNav === 'projects' ? (
            <FreelancerJobsWorkspace
              mode={activeNav}
              jobs={matchedJobs}
              loading={loadingJobs}
              respondingMatchId={respondingMatchId}
              searchQuery={searchQuery}
              onRespondToInvitation={handleRespondToInvitation}
              onOpenChat={(conversationId) => {
                if (conversationId) {
                  setSelectedConversationId(conversationId);
                }
                setActiveNav('communication');
              }}
              onSwitchMode={(nextMode) => setActiveNav(nextMode)}
            />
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
