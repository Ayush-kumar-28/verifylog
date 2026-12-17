import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import {
  BarChart3,
  Briefcase,
  CheckCircle2,
  Clock,
  DollarSign,
  ExternalLink,
  FileSignature,
  FolderKanban,
  Github,
  HelpCircle,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Scale,
  Settings,
  Star,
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
import {
  FreelancerJobsWorkspace,
  type InvitationProposalPayload,
} from '../components/FreelancerJobsWorkspace';
import { MilestonesWorkspace } from '../components/MilestonesWorkspace';
import { VerifyLogDashboardView } from '../components/VerifyLogDashboardView';
import { useAuth } from '../context/AuthContext';
import { apiRequest, toSafeHttpUrl } from '../lib/api';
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
  const [selectedTeamSessionId, setSelectedTeamSessionId] = useState<string | null>(null);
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
        if (
          event.type === 'message_created' ||
          event.type === 'messages_read' ||
          event.type === 'team_message_created' ||
          event.type === 'team_messages_read'
        ) {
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

  async function handleRespondToInvitation(
    matchId: string,
    action: 'ACCEPT' | 'DECLINE',
    proposal?: InvitationProposalPayload,
  ) {
    setRespondingMatchId(matchId);
    setError(null);
    try {
      const res = await apiRequest<{
        status: 'ACCEPTED' | 'DECLINED';
        conversationId: string | null;
        proposal?: FreelancerMatchedJob['proposal'];
      }>(
        `/matching/freelancer/invitations/${matchId}/respond`,
        {
          method: 'POST',
          body: JSON.stringify({
            action,
            ...(proposal ?? {}),
          }),
        },
      );
      setMatchedJobs((prev) =>
        prev.map((j) =>
          j.matchId === matchId
            ? {
                ...j,
                status: res.status,
                conversationId: res.conversationId,
                ...(res.proposal ? { proposal: res.proposal } : {}),
              }
            : j,
        ),
      );
      loadDashboard();
      if (action === 'ACCEPT' && res.conversationId) {
        setSelectedTeamSessionId(null);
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
        description: 'Open project chat to reply to your client.',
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

  const earnedThisMonth = overview?.earnedThisMonth ?? stats?.earnedThisMonth ?? 0;
  const earnedLastMonth = overview?.earnedLastMonth ?? 0;
  const totalEarned = overview?.totalEarned ?? stats?.totalEarned ?? 0;
  const escrowHeldBalance = overview?.escrowHeldBalance ?? 0;
  const pendingApprovalEarnings = overview?.pendingApprovalEarnings ?? 0;
  const monthlyEarnings = overview?.monthlyEarnings ?? [];
  const reviewStats = overview?.reviewStats;
  const reviews = overview?.reviews ?? [];
  const ratingAvg = reviewStats?.ratingAvg ?? data?.profile?.ratingAvg ?? 0;
  const reviewCount = reviewStats?.reviewCount ?? data?.profile?.reviewCount ?? 0;
  const completedCount =
    reviewStats?.completedProjectsCount ?? data?.profile?.completedProjectsCount ?? 0;
  const ratingDisplay = reviewCount > 0 ? ratingAvg.toFixed(1) : 'New';
  const monthlyMax = Math.max(1, ...monthlyEarnings.map((entry) => entry.amount));
  const monthlyBars =
    monthlyEarnings.length > 0
      ? monthlyEarnings.map((entry) =>
          entry.amount > 0 ? Math.max(18, Math.round((entry.amount / monthlyMax) * 100)) : 8
        )
      : [12, 12, 12, 12, 12, 12];
  const monthDeltaPct =
    earnedLastMonth > 0
      ? Math.round(((earnedThisMonth - earnedLastMonth) / earnedLastMonth) * 100)
      : null;
  const monthDeltaLabel =
    monthDeltaPct !== null
      ? `${monthDeltaPct >= 0 ? '+' : ''}${monthDeltaPct}% vs last mo`
      : earnedThisMonth > 0
        ? 'Released this month'
        : `$${escrowHeldBalance.toLocaleString('en-US')} in escrow`;
  const formatUsd = (amount: number) => `$${Math.round(amount).toLocaleString('en-US')}`;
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
    if (navId === 'communication') {
      setSelectedConversationId(null);
      setSelectedTeamSessionId(null);
    }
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
          heroSubtitle="Track monthly released payouts, client ratings, escrow-backed milestones, and open client invitations."
          primaryValueLabel="Earned This Month"
          primaryValue={formatUsd(earnedThisMonth)}
          secondaryValueNote={
            `${formatUsd(totalEarned)} lifetime earned · ${formatUsd(escrowHeldBalance)} held in escrow` +
            (pendingApprovalEarnings > 0
              ? ` · ${formatUsd(pendingApprovalEarnings)} pending approval`
              : '')
          }
          ctaLabel={pendingInvitesCount > 0 ? 'Review Invitations' : 'View My Profile'}
          onCtaClick={() => handleSelectNav(pendingInvitesCount > 0 ? 'jobs' : 'profile')}
          secondaryCtaLabel="Active Contracts"
          onSecondaryCtaClick={() => handleSelectNav('contracts')}
          workflowStages={[
            {
              step: 'Earnings',
              title: 'Monthly Income',
              metric: formatUsd(earnedThisMonth),
              subtitle: `Last month ${formatUsd(earnedLastMonth)} · ${formatUsd(escrowHeldBalance)} in escrow`,
              tone: 'green',
              navTarget: 'profile',
            },
            {
              step: 'Reputation',
              title: 'Client Rating',
              metric: reviewCount > 0 ? `${ratingDisplay} ★` : 'No reviews yet',
              subtitle: `${reviewCount} review${reviewCount === 1 ? '' : 's'} · ${completedCount} completed`,
              tone: 'amber',
              navTarget: 'profile',
            },
            {
              step: 'Delivery',
              title: 'Active Contracts',
              metric: formatUsd(activeContractValue),
              subtitle: `${stats?.activeApplications ?? 0} signed · ${stats?.activeMilestones ?? 0} active milestones`,
              tone: 'teal',
              navTarget: 'contracts',
            },
            {
              step: 'Pipeline',
              title: 'Client Invites',
              metric: `${pendingInvitesCount} Pending`,
              subtitle: `${stats?.matchedJobs ?? 0} matched · ${chatUnreadCount} unread chats`,
              tone: 'purple',
              navTarget: 'jobs',
            },
          ]}
          quickStats={[
            { label: 'Client Rating', value: ratingDisplay, tone: 'purple', navTarget: 'profile' },
            { label: 'Pending Invites', value: pendingInvitesCount, tone: 'red', navTarget: 'jobs' },
            { label: 'Active Milestones', value: stats?.activeMilestones ?? 0, tone: 'teal', navTarget: 'timeline' },
            { label: 'Completed Jobs', value: completedCount, tone: 'green', navTarget: 'contracts' },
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
            title: '6-Month Earnings',
            subtitle: `Total ${formatUsd(totalEarned)}`,
            value: formatUsd(earnedThisMonth),
            deltaLabel: monthDeltaLabel,
            bars: monthlyBars,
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
            setSelectedTeamSessionId(null);
            setSelectedConversationId(conversationId);
            setActiveNav('communication');
          }}
        />
      ) : activeNav === 'communication' ? (
        <CommunicationWorkspace
          initialConversationId={selectedConversationId}
          initialTeamSessionId={selectedTeamSessionId}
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
            setSelectedTeamSessionId(null);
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
            setSelectedTeamSessionId(null);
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
        <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-6 space-y-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <h2 className="text-lg font-semibold text-white">
                {activeNav === 'jobs' ? 'Matched Jobs' : 'Projects & Invitations'}
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                VerifyLog Freelancer Workspace · Project Matches &amp; Invitations
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleSelectNav('dashboard')}
              className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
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
              setSelectedTeamSessionId(null);
              if (conversationId) {
                setSelectedConversationId(conversationId);
              }
              setActiveNav('communication');
            }}
            onOpenTeamChat={(sessionId) => {
              setSelectedConversationId(null);
              setSelectedTeamSessionId(sessionId);
              setActiveNav('communication');
            }}
            onSwitchMode={(nextMode) => setActiveNav(nextMode)}
          />
        </div>
      ) : activeNav === 'profile' ? (
        !data?.profile ? (
          <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-6 text-sm text-slate-300">
            {error ? error : 'Loading your profile...'}
          </div>
        ) : (
        <div className="space-y-6">
          {/* Header & Cover Card */}
          <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#131622]">
            <div className="relative h-40 w-full">
              <FreelancerCover
                name={user?.fullName || 'Freelancer'}
                backgroundImageUrl={data.profile.backgroundImageUrl}
                fallbackSeed={user?.id || 'verifylog'}
                className="h-40 w-full"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#131622] via-[#131622]/40 to-transparent" />
              <div className="absolute top-4 right-4 flex items-center gap-2">
                <a
                  href={`/freelancers/${encodeURIComponent(data.profile.publicSlug || data.profile.userId)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#00CFE8]/45 bg-[#0E1019]/85 hover:border-[#00CFE8] px-3 py-1.5 text-xs font-semibold text-[#4CE4F7] transition backdrop-blur-sm"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Public Profile
                </a>
                <button
                  type="button"
                  onClick={() => handleSelectNav('settings')}
                  className="rounded-lg border border-white/[0.12] bg-[#0E1019]/85 hover:border-indigo-400/50 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer backdrop-blur-sm"
                >
                  Edit Profile Details
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectNav('dashboard')}
                  className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
                >
                  Back to Dashboard
                </button>
              </div>
            </div>

            <div className="px-6 pb-6 pt-0 space-y-5">
              <div className="relative -mt-10 flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-4">
                  <FreelancerAvatar
                    name={user?.fullName || 'Freelancer'}
                    avatarUrl={data.profile.avatarUrl}
                    fallbackSeed={user?.id || 'verifylog'}
                    sizeClassName="h-20 w-20 ring-4 ring-[#131622]"
                  />
                  <div className="pb-0.5 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-semibold text-white">
                        {user?.fullName || 'Freelancer'}
                      </h2>
                      {data.profile.isCompleted && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          Verified Profile
                        </span>
                      )}
                      <span className="inline-flex items-center rounded-md border border-white/[0.08] bg-[#0E1019] px-2 py-0.5 text-[11px] font-medium text-slate-300">
                        {data.profile.availabilityStatus.replace(/_/g, ' ')} ·{' '}
                        {data.profile.weeklyHours} hrs/wk
                      </span>
                    </div>
                    <p className="text-sm text-slate-300">
                      {data.profile.headline || 'Independent Software & Product Specialist'}
                    </p>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                      {data.profile.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-500" />
                          {data.profile.location}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                        {reviewCount > 0 ? `${ratingDisplay} (${reviewCount} reviews)` : 'No reviews yet'}
                      </span>
                      <span className="text-slate-300 font-medium tabular-nums">
                        ${data.profile.hourlyRateMin}–${data.profile.hourlyRateMax}{' '}
                        {data.profile.currency}/hr
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    {savingAvatar ? 'Updating...' : 'Change Avatar'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={savingAvatar}
                      onChange={(e) => void handleProfileImageChange(e, 'avatar')}
                      className="hidden"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#0E1019] hover:border-white/25 px-3 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer transition">
                    <Upload className="w-3.5 h-3.5" />
                    {savingAvatar ? 'Updating...' : 'Change Cover'}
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

              {/* Real Freelancer KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                <div className="rounded-lg border border-white/[0.08] bg-[#0E1019] p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Earned This Month
                  </div>
                  <div className="mt-1.5 text-2xl font-semibold text-emerald-400 tabular-nums">
                    {formatUsd(earnedThisMonth)}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    Last month: {formatUsd(earnedLastMonth)}
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.08] bg-[#0E1019] p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Total Released Earnings
                  </div>
                  <div className="mt-1.5 text-2xl font-semibold text-white tabular-nums">
                    {formatUsd(totalEarned)}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {formatUsd(escrowHeldBalance)} currently in escrow
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.08] bg-[#0E1019] p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Verified Client Rating
                  </div>
                  <div className="mt-1.5 flex items-baseline gap-1.5 text-2xl font-semibold text-amber-300 tabular-nums">
                    <span>{ratingDisplay}</span>
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400 self-center" />
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {reviewCount} client review{reviewCount === 1 ? '' : 's'}
                  </div>
                </div>

                <div className="rounded-lg border border-white/[0.08] bg-[#0E1019] p-4">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Completed Contracts
                  </div>
                  <div className="mt-1.5 text-2xl font-semibold text-white tabular-nums">
                    {completedCount}
                  </div>
                  <div className="mt-1 text-xs text-slate-400">
                    {stats?.activeApplications ?? 0} active · {stats?.activeMilestones ?? 0} milestones
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Two-Column Body: Earnings + Bio/Skills | Ratings + Client Reviews */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              {/* Monthly Earnings Breakdown */}
              <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-4">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <div>
                    <h3 className="text-sm font-semibold text-white">
                      Monthly Earnings (Last 6 Months)
                    </h3>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Released milestone payouts credited to your account each month
                    </p>
                  </div>
                  {pendingApprovalEarnings > 0 && (
                    <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 tabular-nums">
                      {formatUsd(pendingApprovalEarnings)} pending client approval
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-6 gap-2.5 pt-2 items-end h-40">
                  {monthlyEarnings.length > 0 ? (
                    monthlyEarnings.map((point) => {
                      const heightPct =
                        point.amount > 0
                          ? Math.max(14, Math.round((point.amount / monthlyMax) * 100))
                          : 6;
                      return (
                        <div
                          key={point.monthKey}
                          className="flex flex-col items-center justify-end h-full gap-1.5"
                        >
                          <div className="text-[11px] font-medium text-slate-300 tabular-nums">
                            {point.amount > 0 ? formatUsd(point.amount) : '$0'}
                          </div>
                          <div className="w-full flex-1 flex items-end">
                            <div
                              style={{ height: `${heightPct}%` }}
                              className={`w-full rounded-t-md transition-all ${
                                point.amount > 0
                                  ? 'bg-emerald-500/80 hover:bg-emerald-400'
                                  : 'bg-white/[0.06]'
                              }`}
                            />
                          </div>
                          <div className="text-[11px] text-slate-400">{point.label}</div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="col-span-6 text-xs text-slate-400 self-center text-center">
                      No monthly payout history recorded yet.
                    </div>
                  )}
                </div>
              </div>

              {/* Bio, Skills & Links */}
              <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-4">
                <h3 className="text-sm font-semibold text-white">About &amp; Expertise</h3>
                <p className="text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                  {data.profile.bio || 'No bio added yet. Click Edit Profile Details to describe your specialization.'}
                </p>

                <div className="space-y-2">
                  <div className="text-xs font-medium text-slate-400">Core Skills</div>
                  <div className="flex flex-wrap gap-2">
                    {data.profile.skills.length > 0 ? (
                      data.profile.skills.map((skill, sIdx) => (
                        <span
                          key={`${skill}-${sIdx}`}
                          className="rounded-md border border-white/[0.08] bg-[#0E1019] px-2.5 py-1 text-xs text-slate-200"
                        >
                          {skill}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-500">No skills listed yet</span>
                    )}
                  </div>
                </div>

                {(toSafeHttpUrl(data.profile.portfolioUrl) ||
                  toSafeHttpUrl(data.profile.githubUrl) ||
                  data.profile.githubUsername) && (
                  <div className="flex flex-wrap gap-3 pt-1">
                    {toSafeHttpUrl(data.profile.portfolioUrl) && (
                      <a
                        href={toSafeHttpUrl(data.profile.portfolioUrl)!}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E1019] hover:border-indigo-400/50 px-3 py-1.5 text-xs text-slate-200 transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                        Portfolio
                      </a>
                    )}
                    {(toSafeHttpUrl(data.profile.githubUrl) || data.profile.githubUsername) && (
                      <a
                        href={
                          toSafeHttpUrl(data.profile.githubUrl) ||
                          `https://github.com/${encodeURIComponent(data.profile.githubUsername || '')}`
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#0E1019] hover:border-indigo-400/50 px-3 py-1.5 text-xs text-slate-200 transition"
                      >
                        <Github className="w-3.5 h-3.5 text-slate-300" />
                        {data.profile.githubUsername || 'GitHub'}
                      </a>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              {/* Rating Dimension Breakdown */}
              <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Rating Breakdown</h3>
                  <span className="inline-flex items-center gap-1 text-sm font-semibold text-amber-300 tabular-nums">
                    <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                    {ratingDisplay}
                  </span>
                </div>

                {[
                  {
                    label: 'Communication',
                    value: reviewStats?.communicationAvg ?? null,
                  },
                  {
                    label: 'Work Quality',
                    value: reviewStats?.qualityAvg ?? null,
                  },
                  {
                    label: 'Timeliness & Delivery',
                    value: reviewStats?.timelinessAvg ?? null,
                  },
                ].map((metric) => {
                  const pct = metric.value ? Math.min(100, Math.round((metric.value / 5) * 100)) : 0;
                  return (
                    <div key={metric.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{metric.label}</span>
                        <span className="font-medium text-white tabular-nums">
                          {metric.value !== null ? `${metric.value.toFixed(1)} / 5.0` : '—'}
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                        <div
                          style={{ width: `${pct}%` }}
                          className="h-full rounded-full bg-amber-400"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Verified Client Reviews */}
              <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Client Reviews</h3>
                  <span className="text-xs text-slate-400">
                    {reviewCount} total
                  </span>
                </div>

                {reviews.length > 0 ? (
                  <div className="space-y-3">
                    {reviews.map((review) => (
                      <div
                        key={review.id}
                        className="rounded-lg border border-white/[0.08] bg-[#0E1019] p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-semibold text-white truncate">
                            {review.contractTitle}
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 shrink-0 tabular-nums">
                            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                            {review.rating.toFixed(1)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {review.comment || 'Verified milestone completion review.'}
                        </p>
                        <div className="text-[11px] text-slate-500">
                          {review.reviewerName} ·{' '}
                          {new Date(review.createdAt).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-lg border border-white/[0.06] bg-[#0E1019] p-4 text-xs text-slate-400">
                    Client reviews appear here once you complete contracts and clients submit feedback.
                  </div>
                )}
              </div>

              {/* Quick Profile Details */}
              <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white">Profile Details</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {profileSummary.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg border border-white/[0.08] bg-[#0E1019] p-3"
                    >
                      <div className="text-slate-400">{item.label}</div>
                      <div className="text-slate-100 font-medium mt-0.5 truncate">{item.value}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
        )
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
