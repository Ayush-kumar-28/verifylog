import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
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
  Scale,
  Settings,
  Upload,
  UserCircle,
} from 'lucide-react';
import { CommunicationWorkspace } from '../components/CommunicationWorkspace';
import { ContractsWorkspace } from '../components/ContractsWorkspace';
import { DashboardShell, type DashboardNotification, type NavItem } from '../components/DashboardShell';
import { DashboardSubViews } from '../components/DashboardSubViews';
import { DisputesWorkspace } from '../components/DisputesWorkspace';
import { FinancialsLedgerWorkspace } from '../components/FinancialsLedgerWorkspace';
import { FreelancerAvatar } from '../components/FreelancerAvatar';
import { FreelancerCover } from '../components/FreelancerCover';
import { FreelancerJobsWorkspace } from '../components/FreelancerJobsWorkspace';
import { MilestonesWorkspace } from '../components/MilestonesWorkspace';
import { VerifyLogDashboardView } from '../components/VerifyLogDashboardView';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import {
  readAvatarFileAsDataUrl,
  readCoverFileAsDataUrl,
} from '../lib/avatar';
import { createChatWebSocket } from '../lib/chatSocket';
import type { FreelancerDashboardData } from '../types/auth';
import type { FreelancerMatchedJob } from '../types/matching';

const FREELANCER_BASE_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'primary' },
  { id: 'jobs', label: 'Matched Jobs', icon: Briefcase, section: 'workspace', hasChevron: true, phaseBadge: 'AI Matching' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, section: 'workspace', hasChevron: true, phaseBadge: 'Invitations' },
  { id: 'communication', label: 'Communication', icon: MessageSquare, section: 'workspace', hasChevron: true, phaseBadge: 'Live Chat' },
  { id: 'contracts', label: 'Contracts', icon: FileSignature, section: 'workspace', hasChevron: true, phaseBadge: 'AI Contracts' },
  { id: 'timeline', label: 'Milestones', icon: Clock, section: 'reports', hasChevron: true, phaseBadge: 'Verification' },
  { id: 'financials', label: 'Earnings', icon: DollarSign, section: 'reports', hasChevron: true, phaseBadge: 'Ledger' },
  { id: 'disputes', label: 'Disputes', icon: Scale, section: 'reports', hasChevron: true, phaseBadge: 'Mediation' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, section: 'reports', hasChevron: true, phaseBadge: 'Insights' },
  { id: 'profile', label: 'My Profile', icon: UserCircle, section: 'reports', hasChevron: true },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'misc' },
  { id: 'help', label: 'Help & Support', icon: HelpCircle, section: 'misc' },
];

export function FreelancerDashboardPage() {
  const { user, refreshSession } = useAuth();
  const [activeNav, setActiveNav] = useState('dashboard');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedContractMatchId, setSelectedContractMatchId] = useState<string | null>(null);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);
  const [selectedMilestoneContractId, setSelectedMilestoneContractId] = useState<string | null>(null);
  const [selectedDisputeContractId, setSelectedDisputeContractId] = useState<string | null>(null);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<FreelancerDashboardData | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [matchedJobs, setMatchedJobs] = useState<FreelancerMatchedJob[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(false);
  const [respondingMatchId, setRespondingMatchId] = useState<string | null>(null);
  const [savingAvatar, setSavingAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(() => {
    apiRequest<FreelancerDashboardData>('/dashboard/freelancer')
      .then((res) => {
        setData(res);
        setLastUpdatedAt(new Date());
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
        if (
          event.type === 'invitation_updated' ||
          event.type === 'contract_updated' ||
          event.type === 'milestone_updated' ||
          event.type === 'escrow_updated' ||
          event.type === 'review_submitted' ||
          event.type === 'dispute_updated'
        ) {
          refreshUnreadCount();
          loadMatchedJobs();
          loadDashboard();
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
      loadDashboard();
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
  const overview = data?.overview;
  const stats = data?.stats;
  const contractsAwaitingReview = overview?.contractStatusCounts.SENT_FOR_REVIEW ?? 0;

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
    if (item.id === 'contracts' && contractsAwaitingReview > 0) {
      return {
        ...item,
        badge: contractsAwaitingReview,
        badgeTone: 'red' as const,
      };
    }
    if (
      item.id === 'timeline' &&
      ((overview?.milestoneStatusCounts.IN_PROGRESS ?? 0) +
        (overview?.milestoneStatusCounts.PENDING ?? 0)) >
        0
    ) {
      return {
        ...item,
        badge:
          (overview?.milestoneStatusCounts.IN_PROGRESS ?? 0) +
          (overview?.milestoneStatusCounts.PENDING ?? 0),
        badgeTone: 'purple' as const,
      };
    }
    if (item.id === 'disputes' && (stats?.openDisputes ?? 0) > 0) {
      return {
        ...item,
        badge: stats?.openDisputes,
        badgeTone: 'red' as const,
      };
    }
    return item;
  });

  const notifications = useMemo<DashboardNotification[]>(() => {
    const list: DashboardNotification[] = [];
    if (pendingInvitesCount > 0) {
      list.push({
        id: 'invites',
        title: `${pendingInvitesCount} pending project invitation${pendingInvitesCount === 1 ? '' : 's'}`,
        description: 'Review the project brief, features, and milestones before responding.',
        tone: 'amber',
        navTarget: 'jobs',
      });
    }
    if (contractsAwaitingReview > 0) {
      list.push({
        id: 'contracts-review',
        title: `${contractsAwaitingReview} contract awaiting your review`,
        description: 'Analyze terms with the AI Contract Advisor or e-sign to begin.',
        tone: 'purple',
        navTarget: 'contracts',
      });
    }
    if (chatUnreadCount > 0) {
      list.push({
        id: 'unread-chat',
        title: `${chatUnreadCount} unread client message${chatUnreadCount === 1 ? '' : 's'}`,
        description: 'Jump into real-time WebSocket chat to reply.',
        tone: 'teal',
        navTarget: 'communication',
      });
    }
    if ((stats?.openDisputes ?? 0) > 0) {
      list.push({
        id: 'open-disputes',
        title: `${stats?.openDisputes} open contract dispute${stats?.openDisputes === 1 ? '' : 's'}`,
        description: 'Review AI mediation notes and respond or propose an escrow settlement.',
        tone: 'amber',
        navTarget: 'disputes',
      });
    }
    return list;
  }, [pendingInvitesCount, contractsAwaitingReview, chatUnreadCount, stats?.openDisputes]);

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
        {
          label: 'Verified Rating',
          value:
            (data.profile.reviewCount ?? 0) > 0 && data.profile.ratingAvg != null
              ? `${Number(data.profile.ratingAvg).toFixed(1)} / 5.0 (${data.profile.reviewCount} review${data.profile.reviewCount === 1 ? '' : 's'})`
              : 'No verified reviews yet',
        },
        {
          label: 'Completed Contracts',
          value: `${data.profile.completedProjectsCount ?? 0} completed`,
        },
      ]
    : [{ label: 'Status', value: 'Loading profile...' }];

  const activeContractValue = overview?.activeContractValue ?? 0;
  const pendingReviewValue = overview?.pendingReviewValue ?? 0;
  const totalMilestones = overview?.totalMilestones ?? 0;
  const activeOrDoneMilestones =
    (overview?.milestoneStatusCounts.IN_PROGRESS ?? 0) +
    (overview?.milestoneStatusCounts.SUBMITTED ?? 0) +
    (overview?.milestoneStatusCounts.APPROVED ?? 0);
  const readinessPct =
    totalMilestones > 0
      ? Math.round((activeOrDoneMilestones / totalMilestones) * 100)
      : (stats?.activeApplications ?? 0) > 0
        ? 50
        : 0;

  function handleSelectNav(navId: string) {
    if (navId === 'contracts') {
      setSelectedContractMatchId(null);
      setSelectedContractId(null);
    }
    if (navId === 'timeline') {
      setSelectedMilestoneContractId(null);
    }
    if (navId === 'disputes') {
      setSelectedDisputeContractId(null);
    }
    setActiveNav(navId);
  }

  return (
    <DashboardShell
      roleLabel="Freelancer"
      workspaceSectionLabel="Talent Workspace"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={handleSelectNav}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      notifications={notifications}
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
          heroSubtitle="Review AI-matched project briefs, respond to client invitations, align in real-time chat, and sign milestone contracts."
          primaryValueLabel="Active Signed Contracts"
          primaryValue={`$${activeContractValue.toLocaleString('en-US')}`}
          secondaryValueNote={
            pendingReviewValue > 0
              ? `+$${pendingReviewValue.toLocaleString('en-US')} awaiting review or signature`
              : `${pendingInvitesCount} pending invitation${pendingInvitesCount === 1 ? '' : 's'}`
          }
          ctaLabel={pendingInvitesCount > 0 ? 'Review Invitations' : 'Browse Matched Jobs'}
          onCtaClick={() => handleSelectNav('jobs')}
          secondaryCtaLabel="Open Contracts"
          onSecondaryCtaClick={() => handleSelectNav('contracts')}
          workflowStages={[
            {
              step: 'Step 1 · Identity',
              title: 'Verified Profile',
              metric: `$${data?.profile?.hourlyRateMin ?? 0}–$${data?.profile?.hourlyRateMax ?? 0}/hr`,
              subtitle: `${data?.profile?.skills?.length ?? 0} skills · ${data?.profile?.weeklyHours ?? 0} hrs/wk`,
              tone: 'purple',
              navTarget: 'profile',
            },
            {
              step: 'Step 2 · Matching',
              title: 'Matched Jobs',
              metric: `${stats?.matchedJobs ?? 0} Matches`,
              subtitle: `${pendingInvitesCount} pending invites · ${stats?.acceptedProjects ?? 0} accepted`,
              tone: 'teal',
              navTarget: 'jobs',
            },
            {
              step: 'Step 3 · Live Chat',
              title: 'Client Chat',
              metric: `${chatUnreadCount} Unread`,
              subtitle: `${stats?.acceptedProjects ?? 0} active project conversations`,
              tone: 'green',
              navTarget: 'communication',
            },
            {
              step: 'Step 4 · Agreements',
              title: 'AI Contracts',
              metric: `${stats?.activeApplications ?? 0} Signed Active`,
              subtitle: `${contractsAwaitingReview} awaiting review · ${stats?.activeMilestones ?? 0} milestones`,
              tone: 'amber',
              navTarget: 'contracts',
            },
          ]}
          quickStats={[
            { label: 'AI Matched Jobs', value: stats?.matchedJobs ?? 0, tone: 'purple', navTarget: 'jobs' },
            { label: 'Pending Invites', value: pendingInvitesCount, tone: 'red', navTarget: 'jobs' },
            { label: 'Signed Contracts', value: stats?.activeApplications ?? 0, tone: 'green', navTarget: 'contracts' },
            { label: 'Active Milestones', value: stats?.activeMilestones ?? 0, tone: 'teal', navTarget: 'timeline' },
          ]}
          pipelineCard={{
            title: 'Job & Engagement Pipeline',
            totalLabel: 'Matches',
            segments: [
              {
                label: 'AI Recommended',
                count:
                  (overview?.matchStatusCounts.SUGGESTED ?? 0) +
                  (overview?.matchStatusCounts.SHORTLISTED ?? 0),
                color: '#7367F0',
                textClass: 'text-[#B8B2FF]',
                navTarget: 'jobs',
              },
              {
                label: 'Invited',
                count: overview?.matchStatusCounts.INVITED ?? pendingInvitesCount,
                color: '#FF9F43',
                textClass: 'text-[#FFB976]',
                navTarget: 'jobs',
              },
              {
                label: 'Accepted',
                count: overview?.matchStatusCounts.ACCEPTED ?? 0,
                color: '#00CFE8',
                textClass: 'text-[#4CE4F7]',
                navTarget: 'communication',
              },
              {
                label: 'Signed Contracts',
                count: overview?.contractStatusCounts.SIGNED_ACTIVE ?? 0,
                color: '#28C76F',
                textClass: 'text-[#55E392]',
                navTarget: 'contracts',
              },
            ],
          }}
          readinessCard={{
            title: 'Milestone Readiness',
            subtitle: 'Active Contract Phases',
            percentage: totalMilestones > 0 ? readinessPct : 0,
            caption: `${totalMilestones} contract milestone${totalMilestones === 1 ? '' : 's'}`,
            footerText:
              totalMilestones > 0
                ? `${overview?.milestoneStatusCounts.PENDING ?? 0} pending · ${overview?.milestoneStatusCounts.APPROVED ?? 0} approved`
                : 'Sign a client contract to track milestones',
          }}
          volumeStatCard={{
            title: 'AI Fit Score',
            subtitle: 'Avg Across Matches',
            value:
              overview?.averageMatchScore !== null && overview?.averageMatchScore !== undefined
                ? `${overview.averageMatchScore}%`
                : '—',
            deltaLabel: `${stats?.acceptedProjects ?? 0} active`,
            bars: [
              Math.max(25, (overview?.matchStatusCounts.SUGGESTED ?? 0) * 20),
              Math.max(30, (overview?.matchStatusCounts.SHORTLISTED ?? 0) * 30),
              Math.max(25, pendingInvitesCount * 35),
              Math.max(35, (overview?.matchStatusCounts.ACCEPTED ?? 0) * 35),
              Math.max(40, overview?.averageMatchScore ?? 45),
              Math.max(30, (stats?.activeApplications ?? 0) * 40),
            ],
          }}
          valueBreakdownCard={{
            title: 'Contract Value & Review Status',
            headlineValue: `$${(activeContractValue + pendingReviewValue).toLocaleString('en-US')}`,
            subtitle: 'Total Visible Agreement Value',
            footerLabel: 'Signature Status',
            footerHighlight:
              contractsAwaitingReview > 0
                ? `${contractsAwaitingReview} Contract${contractsAwaitingReview === 1 ? '' : 's'} Awaiting Your Review`
                : (stats?.activeApplications ?? 0) > 0
                  ? `${stats?.activeApplications} Dual-Signed Active Agreement${(stats?.activeApplications ?? 0) === 1 ? '' : 's'}`
                  : 'Waiting for client contract',
            bars: [
              {
                label: 'Signed & Active Contracts',
                amount: overview?.contractValueByStatus.SIGNED_ACTIVE ?? 0,
                color: '#28C76F',
              },
              {
                label: 'Sent for Your Review',
                amount: overview?.contractValueByStatus.SENT_FOR_REVIEW ?? 0,
                color: '#00CFE8',
              },
              {
                label: 'Changes Requested',
                amount: overview?.contractValueByStatus.CHANGES_REQUESTED ?? 0,
                color: '#FF9F43',
              },
              {
                label: 'Completed Contracts',
                amount: overview?.contractValueByStatus.COMPLETED ?? 0,
                color: '#7367F0',
              },
            ],
          }}
          contractRows={overview?.contractRows ?? []}
          counterpartyHeader="Client"
          recentActivity={data?.recentActivity ?? []}
          profileSummary={profileSummary}
          searchQuery={searchQuery}
          lastUpdatedAt={lastUpdatedAt}
          onRefresh={() => {
            loadDashboard();
            loadMatchedJobs();
          }}
          onNavigate={handleSelectNav}
          onOpenContract={(contractId) => {
            setSelectedContractMatchId(null);
            setSelectedContractId(contractId);
            setActiveNav('contracts');
          }}
          onOpenChat={(conversationId) => {
            setSelectedConversationId(conversationId);
            setActiveNav('communication');
          }}
        />
      ) : activeNav === 'communication' ? (
        <CommunicationWorkspace
          initialConversationId={selectedConversationId}
          searchQuery={searchQuery}
          onUnreadCountChange={setChatUnreadCount}
          onOpenRelatedWorkspace={() => handleSelectNav('jobs')}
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
          onOpenRelatedWorkspace={() => handleSelectNav('jobs')}
          onOpenMilestones={(contractId) => {
            setSelectedMilestoneContractId(contractId);
            setActiveNav('timeline');
          }}
          onOpenDispute={(contractId) => {
            setSelectedDisputeContractId(contractId);
            setActiveNav('disputes');
          }}
          onContractsChanged={loadDashboard}
        />
      ) : activeNav === 'timeline' ? (
        <MilestonesWorkspace
          role="FREELANCER"
          searchQuery={searchQuery}
          initialContractId={selectedMilestoneContractId}
          onOpenContract={(contractId) => {
            setSelectedContractMatchId(null);
            setSelectedContractId(contractId);
            setActiveNav('contracts');
          }}
          onOpenChat={(conversationId) => {
            if (conversationId) {
              setSelectedConversationId(conversationId);
            }
            setActiveNav('communication');
          }}
          onDashboardRefresh={loadDashboard}
        />
      ) : activeNav === 'financials' ? (
        <FinancialsLedgerWorkspace
          role="FREELANCER"
          searchQuery={searchQuery}
          onOpenContract={(contractId) => {
            setSelectedContractMatchId(null);
            setSelectedContractId(contractId);
            setActiveNav('contracts');
          }}
          onOpenMilestones={(contractId) => {
            setSelectedMilestoneContractId(contractId);
            setActiveNav('timeline');
          }}
          onDashboardRefresh={loadDashboard}
        />
      ) : activeNav === 'disputes' ? (
        <DisputesWorkspace
          role="FREELANCER"
          searchQuery={searchQuery}
          initialContractId={selectedDisputeContractId}
          onOpenContract={(contractId) => {
            setSelectedContractMatchId(null);
            setSelectedContractId(contractId);
            setActiveNav('contracts');
          }}
          onDashboardRefresh={loadDashboard}
        />
      ) : activeNav === 'jobs' || activeNav === 'projects' ? (
        <div className="rounded-2xl border border-[#323652] bg-[#25283E] p-6 space-y-4 shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">
                {activeNav === 'jobs' ? 'Matched Jobs' : 'Projects & Invitations'}
              </h2>
              <p className="text-xs text-[#8E93B4] mt-1">
                VerifyLog Freelancer Workspace · AI Matching
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectNav('dashboard')}
              className="rounded-xl bg-[#7367F0] hover:bg-[#6256E3] px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              Back to Dashboard
            </button>
          </div>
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
        </div>
      ) : activeNav === 'profile' && data?.profile ? (
        <div className="rounded-2xl border border-[#323652] bg-[#25283E] p-6 space-y-4 shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">My Freelancer Profile</h2>
              <p className="text-xs text-[#8E93B4] mt-1">
                Manage your avatar, banner, and verified profile summary
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleSelectNav('settings')}
                className="rounded-xl border border-[#434973] bg-[#1E2136] hover:border-[#7367F0] px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                Edit Profile Details
              </button>
              <button
                type="button"
                onClick={() => handleSelectNav('dashboard')}
                className="rounded-xl bg-[#7367F0] hover:bg-[#6256E3] px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                Back to Dashboard
              </button>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            <div className="overflow-hidden rounded-xl border border-[#323652] bg-[#1E2136]">
              <div className="relative h-36 w-full">
                <FreelancerCover
                  name={user?.fullName || 'Freelancer'}
                  backgroundImageUrl={data.profile.backgroundImageUrl}
                  fallbackSeed={user?.id || 'verifylog'}
                  className="h-36 w-full"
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
                    Avatar &amp; background visible to clients in Find Freelancers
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
        </div>
      ) : (
        <DashboardSubViews
          section={activeNav}
          role="FREELANCER"
          freelancerData={data}
          searchQuery={searchQuery}
          onNavigate={handleSelectNav}
          onOpenContract={(contractId) => {
            setSelectedContractMatchId(null);
            setSelectedContractId(contractId);
            setActiveNav('contracts');
          }}
          onProfileUpdated={loadDashboard}
        />
      )}
    </DashboardShell>
  );
}
