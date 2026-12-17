import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  DollarSign,
  FileSignature,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  Lightbulb,
  MessageSquare,
  Scale,
  Settings,
  Users,
  Wrench,
} from 'lucide-react';
import { ClientProjectsWorkspace } from '../components/ClientProjectsWorkspace';
import { CommunicationWorkspace } from '../components/CommunicationWorkspace';
import { ContractsWorkspace } from '../components/ContractsWorkspace';
import { DashboardShell, type DashboardNotification, type NavItem } from '../components/DashboardShell';
import { DashboardSubViews } from '../components/DashboardSubViews';
import { DisputesWorkspace } from '../components/DisputesWorkspace';
import { FindFreelancersWorkspace } from '../components/FindFreelancersWorkspace';
import { FinancialsLedgerWorkspace } from '../components/FinancialsLedgerWorkspace';
import { IdeaExplainerWorkspace } from '../components/IdeaExplainerWorkspace';
import { MilestonesWorkspace } from '../components/MilestonesWorkspace';
import { VerifyLogDashboardView } from '../components/VerifyLogDashboardView';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { createChatWebSocket } from '../lib/chatSocket';
import type { ClientDashboardData } from '../types/auth';

const CLIENT_BASE_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'primary' },
  { id: 'idea-explain', label: 'Idea Explain', icon: Lightbulb, section: 'workspace', hasChevron: true, phaseBadge: 'AI Scoper' },
  { id: 'client-projects', label: 'Projects', icon: FolderKanban, section: 'workspace', hasChevron: true, phaseBadge: 'Shortlist' },
  { id: 'projects', label: 'Find Freelancers', icon: Users, section: 'workspace', hasChevron: true, phaseBadge: 'AI Matching' },
  { id: 'communication', label: 'Communication', icon: MessageSquare, section: 'workspace', hasChevron: true, phaseBadge: 'Live Chat' },
  { id: 'contracts', label: 'Contracts', icon: FileSignature, section: 'workspace', hasChevron: true, phaseBadge: 'AI Contracts' },
  { id: 'timeline', label: 'Milestones', icon: Clock, section: 'reports', hasChevron: true, phaseBadge: 'Verification' },
  { id: 'financials', label: 'Financials', icon: DollarSign, section: 'reports', hasChevron: true, phaseBadge: 'Ledger' },
  { id: 'disputes', label: 'Disputes', icon: Scale, section: 'reports', hasChevron: true, phaseBadge: 'Mediation' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, section: 'reports', hasChevron: true, phaseBadge: 'Insights' },
  { id: 'resources', label: 'Resources', icon: Wrench, section: 'reports', hasChevron: true },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'misc' },
  { id: 'help', label: 'Help & Support', icon: HelpCircle, section: 'misc' },
];

export function ClientDashboardPage() {
  const { user } = useAuth();
  const [activeNav, setActiveNav] = useState('dashboard');
  const [selectedMatchSessionId, setSelectedMatchSessionId] = useState<string | null>(null);
  const [selectedMatchRoleId, setSelectedMatchRoleId] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedTeamSessionId, setSelectedTeamSessionId] = useState<string | null>(null);
  const [selectedContractMatchId, setSelectedContractMatchId] = useState<string | null>(null);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);
  const [selectedMilestoneContractId, setSelectedMilestoneContractId] = useState<string | null>(null);
  const [selectedDisputeContractId, setSelectedDisputeContractId] = useState<string | null>(null);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [findFreelancersMode, setFindFreelancersMode] = useState<'ai-match' | 'all-freelancers'>(
    'all-freelancers',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<ClientDashboardData | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buildingTeam, setBuildingTeam] = useState(false);

  function handleSelectNav(navId: string) {
    if (navId === 'communication') {
      setSelectedConversationId(null);
      setSelectedTeamSessionId(null);
    }
    if (navId === 'projects') {
      setSelectedMatchSessionId(null);
      setSelectedMatchRoleId(null);
      setFindFreelancersMode('all-freelancers');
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

  function handleOpenFindFreelancersForBrief(sessionId: string, roleId?: string | null) {
    setSelectedMatchSessionId(sessionId);
    setSelectedMatchRoleId(roleId ?? null);
    setFindFreelancersMode('ai-match');
    setActiveNav('projects');
  }

  async function handleBuildTeamForBrief(sessionId: string) {
    if (buildingTeam) return;
    setBuildingTeam(true);
    setError(null);
    try {
      const existing = await apiRequest<{
        session: { hiringMode?: 'SINGLE' | 'TEAM'; teamRoles?: Array<{ id: string }> };
      }>(`/matching/sessions/${sessionId}`);
      if (
        existing.session?.hiringMode !== 'TEAM' ||
        (existing.session?.teamRoles?.length ?? 0) === 0
      ) {
        await apiRequest(`/matching/sessions/${sessionId}/team/plan`, {
          method: 'POST',
          body: JSON.stringify({ mode: 'TEAM' }),
        });
      }
      setSelectedMatchSessionId(sessionId);
      setSelectedMatchRoleId(null);
      setFindFreelancersMode('ai-match');
      setActiveNav('projects');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to build project team');
    } finally {
      setBuildingTeam(false);
    }
  }

  function handleOpenChat(conversationId?: string | null) {
    setSelectedTeamSessionId(null);
    if (conversationId) {
      setSelectedConversationId(conversationId);
    }
    setActiveNav('communication');
  }

  function handleOpenTeamChat(sessionId: string) {
    setSelectedConversationId(null);
    setSelectedTeamSessionId(sessionId);
    setActiveNav('communication');
  }

  function handleOpenContracts(matchId?: string | null, contractId?: string | null) {
    setSelectedContractMatchId(matchId ?? null);
    setSelectedContractId(contractId ?? null);
    setActiveNav('contracts');
  }

  const loadDashboard = useCallback(() => {
    apiRequest<ClientDashboardData>('/dashboard/client')
      .then((res) => {
        setData(res);
        setLastUpdatedAt(new Date());
        setError(null);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  const refreshUnreadCount = useCallback(() => {
    apiRequest<{ totalUnreadCount: number }>('/chat/conversations')
      .then((res) => setChatUnreadCount(res.totalUnreadCount ?? 0))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadDashboard();
    refreshUnreadCount();
  }, [loadDashboard, refreshUnreadCount]);

  useEffect(() => {
    const handle = createChatWebSocket({
      onEvent: (event) => {
        if (
          event.type === 'message_created' ||
          event.type === 'messages_read' ||
          event.type === 'team_message_created' ||
          event.type === 'team_messages_read' ||
          event.type === 'invitation_updated' ||
          event.type === 'contract_updated' ||
          event.type === 'milestone_updated' ||
          event.type === 'escrow_updated' ||
          event.type === 'review_submitted' ||
          event.type === 'dispute_updated'
        ) {
          refreshUnreadCount();
          if (
            event.type === 'contract_updated' ||
            event.type === 'invitation_updated' ||
            event.type === 'milestone_updated' ||
            event.type === 'escrow_updated' ||
            event.type === 'review_submitted' ||
            event.type === 'dispute_updated'
          ) {
            loadDashboard();
          }
        }
      },
    });
    return () => {
      handle.close();
    };
  }, [refreshUnreadCount, loadDashboard]);

  const overview = data?.overview;
  const stats = data?.stats;
  const actionRequiredContracts =
    (overview?.contractStatusCounts.CHANGES_REQUESTED ?? 0) +
    (overview?.contractStatusCounts.SENT_FOR_REVIEW ?? 0);

  const navItems = CLIENT_BASE_NAV.map((item) => {
    if (item.id === 'communication') {
      return {
        ...item,
        badge: chatUnreadCount > 0 ? chatUnreadCount : undefined,
        badgeTone: 'purple' as const,
      };
    }
    if (item.id === 'contracts' && actionRequiredContracts > 0) {
      return {
        ...item,
        badge: actionRequiredContracts,
        badgeTone: 'red' as const,
      };
    }
    if (
      item.id === 'timeline' &&
      (overview?.milestoneStatusCounts.SUBMITTED ?? 0) > 0
    ) {
      return {
        ...item,
        badge: overview?.milestoneStatusCounts.SUBMITTED,
        badgeTone: 'red' as const,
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
    if (chatUnreadCount > 0) {
      list.push({
        id: 'unread-chat',
        title: `${chatUnreadCount} unread project message${chatUnreadCount === 1 ? '' : 's'}`,
        description: 'Open project chat to reply to accepted freelancers.',
        tone: 'teal',
        navTarget: 'communication',
      });
    }
    if ((overview?.milestoneStatusCounts.SUBMITTED ?? 0) > 0) {
      list.push({
        id: 'milestones-review',
        title: `${overview?.milestoneStatusCounts.SUBMITTED} submitted milestone awaiting verification`,
        description: 'Inspect AI verification scorecards and approve milestone release.',
        tone: 'amber',
        navTarget: 'timeline',
      });
    }
    if ((overview?.contractStatusCounts.CHANGES_REQUESTED ?? 0) > 0) {
      list.push({
        id: 'changes-req',
        title: `${overview?.contractStatusCounts.CHANGES_REQUESTED} contract change request`,
        description: 'A freelancer requested revisions before signing.',
        tone: 'amber',
        navTarget: 'contracts',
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
    const totalContractsCreated = overview?.contractStatusCounts
      ? overview.contractStatusCounts.DRAFT +
        overview.contractStatusCounts.SENT_FOR_REVIEW +
        overview.contractStatusCounts.CHANGES_REQUESTED +
        overview.contractStatusCounts.SIGNED_ACTIVE +
        overview.contractStatusCounts.COMPLETED +
        (overview.contractStatusCounts.CANCELLED ?? 0)
      : overview?.contractRows.length ?? 0;

    if ((stats?.acceptedCount ?? 0) > totalContractsCreated) {
      list.push({
        id: 'draft-contract',
        title: `${stats?.acceptedCount} accepted match ready for contract`,
        description: 'Generate an AI milestone contract in the Contracts Studio.',
        tone: 'purple',
        navTarget: 'contracts',
      });
    }
    if ((overview?.ideaStatusCounts.BRIEF_READY ?? 0) > 0) {
      list.push({
        id: 'brief-ready',
        title: `${overview?.ideaStatusCounts.BRIEF_READY} project brief ready to approve`,
        description: 'Review and approve your AI blueprint to unlock freelancer matching.',
        tone: 'green',
        navTarget: 'idea-explain',
      });
    }
    return list;
  }, [chatUnreadCount, overview, stats]);

  const profileSummary = data?.profile
    ? [
        { label: 'Client Type', value: data.profile.clientType },
        { label: 'Company', value: data.profile.companyName || 'Independent' },
        { label: 'Industry', value: data.profile.industry || 'Not specified' },
        { label: 'Country', value: data.profile.country ?? 'Not specified' },
        { label: 'Budget Range', value: data.profile.preferredBudgetRange || 'Not specified' },
      ]
    : [{ label: 'Status', value: 'Loading profile...' }];

  const committedValue = overview?.committedContractValue ?? 0;
  const pipelineValue = overview?.pipelineContractValue ?? 0;
  const totalMilestones = overview?.totalMilestones ?? 0;
  const activeOrDoneMilestones =
    (overview?.milestoneStatusCounts.IN_PROGRESS ?? 0) +
    (overview?.milestoneStatusCounts.SUBMITTED ?? 0) +
    (overview?.milestoneStatusCounts.APPROVED ?? 0);
  const readinessPct =
    totalMilestones > 0
      ? Math.round((activeOrDoneMilestones / totalMilestones) * 100)
      : (stats?.approvedIdeas ?? 0) > 0
        ? 45
        : 0;

  return (
    <DashboardShell
      roleLabel="Client"
      workspaceSectionLabel="AI & Delivery Tools"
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
          userName={user?.fullName || 'Client'}
          role="CLIENT"
          heroSubtitle="Scope ideas with AI, match verified freelancers, collaborate over live chat, and sign milestone contracts."
          primaryValueLabel="Committed Active Contracts"
          primaryValue={`$${committedValue.toLocaleString('en-US')}`}
          secondaryValueNote={
            pipelineValue > 0
              ? `+$${pipelineValue.toLocaleString('en-US')} in review / draft pipeline`
              : `${stats?.approvedIdeas ?? 0} approved project brief${(stats?.approvedIdeas ?? 0) === 1 ? '' : 's'}`
          }
          ctaLabel="New AI Idea"
          onCtaClick={() => handleSelectNav('idea-explain')}
          secondaryCtaLabel="Find Freelancers"
          onSecondaryCtaClick={() => handleSelectNav('projects')}
          workflowStages={[
            {
              step: 'Step 1 · Scope',
              title: 'Idea Explain',
              metric: `${stats?.totalIdeas ?? 0} Sessions`,
              subtitle: `${stats?.approvedIdeas ?? 0} approved · Avg clarity ${overview?.averageClarityScore ?? 0}%`,
              tone: 'purple',
              navTarget: 'idea-explain',
            },
            {
              step: 'Step 2 · Talent',
              title: 'AI Matching',
              metric: `${stats?.shortlistedCount ?? 0} Shortlisted`,
              subtitle: `${stats?.invitedCount ?? 0} invited · ${stats?.acceptedCount ?? 0} accepted`,
              tone: 'teal',
              navTarget: 'client-projects',
            },
            {
              step: 'Step 3 · Live Chat',
              title: 'Project Chat',
              metric: `${chatUnreadCount} Unread`,
              subtitle: `${stats?.acceptedCount ?? 0} unlocked client-freelancer rooms`,
              tone: 'green',
              navTarget: 'communication',
            },
            {
              step: 'Step 4 · Agreements',
              title: 'AI Contracts',
              metric: `${stats?.activeProjects ?? 0} Signed Active`,
              subtitle: `${stats?.pendingAgreements ?? 0} in draft or review · ${totalMilestones} milestones`,
              tone: 'amber',
              navTarget: 'contracts',
            },
          ]}
          quickStats={[
            { label: 'Verified Talent Pool', value: stats?.totalFreelancers ?? 0, tone: 'purple', navTarget: 'projects' },
            { label: 'Approved Briefs', value: stats?.approvedIdeas ?? 0, tone: 'teal', navTarget: 'client-projects' },
            { label: 'Pending Agreements', value: stats?.pendingAgreements ?? 0, tone: 'red', navTarget: 'contracts' },
            { label: 'Signed Contracts', value: stats?.activeProjects ?? 0, tone: 'green', navTarget: 'contracts' },
          ]}
          pipelineCard={{
            title: 'Project & Idea Pipeline',
            totalLabel: 'Total',
            segments: [
              {
                label: 'In Discovery',
                count: overview?.ideaStatusCounts.IN_DISCOVERY ?? 0,
                color: '#00CFE8',
                textClass: 'text-[#4CE4F7]',
                navTarget: 'idea-explain',
              },
              {
                label: 'Brief Ready',
                count: overview?.ideaStatusCounts.BRIEF_READY ?? 0,
                color: '#FF9F43',
                textClass: 'text-[#FFB976]',
                navTarget: 'idea-explain',
              },
              {
                label: 'Approved',
                count: overview?.ideaStatusCounts.APPROVED ?? 0,
                color: '#7367F0',
                textClass: 'text-[#B8B2FF]',
                navTarget: 'client-projects',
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
            title: 'Milestone Execution',
            subtitle: 'Contract Deliverables',
            percentage: totalMilestones > 0 ? readinessPct : 0,
            caption: `${totalMilestones} scoped milestone${totalMilestones === 1 ? '' : 's'}`,
            footerText:
              totalMilestones > 0
                ? `${overview?.milestoneStatusCounts.PENDING ?? 0} pending · ${overview?.milestoneStatusCounts.APPROVED ?? 0} approved`
                : 'Draft a contract to split payouts into milestones',
          }}
          volumeStatCard={{
            title: 'AI Fit & Clarity',
            subtitle: 'Avg Brief Clarity',
            value:
              overview?.averageClarityScore !== null && overview?.averageClarityScore !== undefined
                ? `${overview.averageClarityScore}%`
                : '—',
            deltaLabel:
              overview?.averageMatchScore !== null && overview?.averageMatchScore !== undefined
                ? `${overview.averageMatchScore}% match`
                : 'Ready',
            bars: [
              Math.max(25, (overview?.ideaStatusCounts.IN_DISCOVERY ?? 0) * 25),
              Math.max(30, (overview?.ideaStatusCounts.APPROVED ?? 0) * 30),
              Math.max(25, (stats?.shortlistedCount ?? 0) * 25),
              Math.max(30, (stats?.acceptedCount ?? 0) * 35),
              Math.max(35, overview?.averageClarityScore ?? 40),
              Math.max(35, overview?.averageMatchScore ?? 45),
            ],
          }}
          valueBreakdownCard={{
            title: 'Contract Value Pipeline',
            headlineValue: `$${(committedValue + pipelineValue).toLocaleString('en-US')}`,
            subtitle: 'Total Scoped Agreement Value',
            footerLabel: 'Escrow Readiness',
            footerHighlight:
              (stats?.activeProjects ?? 0) > 0
                ? `${stats?.activeProjects} Dual-Signed Active Agreement${(stats?.activeProjects ?? 0) === 1 ? '' : 's'}`
                : 'Awaiting dual e-signature',
            bars: [
              {
                label: 'Signed & Active Contracts',
                amount: overview?.contractValueByStatus.SIGNED_ACTIVE ?? 0,
                color: '#28C76F',
              },
              {
                label: 'Completed Contracts',
                amount: overview?.contractValueByStatus.COMPLETED ?? 0,
                color: '#34D399',
              },
              {
                label: 'Sent for Freelancer Review',
                amount: overview?.contractValueByStatus.SENT_FOR_REVIEW ?? 0,
                color: '#00CFE8',
              },
              {
                label: 'Changes Requested',
                amount: overview?.contractValueByStatus.CHANGES_REQUESTED ?? 0,
                color: '#FF9F43',
              },
              {
                label: 'AI Drafts (Unsent)',
                amount: overview?.contractValueByStatus.DRAFT ?? 0,
                color: '#7367F0',
              },
            ],
          }}
          contractRows={overview?.contractRows ?? []}
          recentIdeas={overview?.recentIdeas ?? []}
          counterpartyHeader="Freelancer"
          recentActivity={data?.recentActivity ?? []}
          profileSummary={profileSummary}
          searchQuery={searchQuery}
          lastUpdatedAt={lastUpdatedAt}
          onRefresh={loadDashboard}
          onNavigate={handleSelectNav}
          onOpenContract={(contractId) => handleOpenContracts(null, contractId)}
          onOpenChat={handleOpenChat}
        />
      ) : activeNav === 'idea-explain' ? (
        <IdeaExplainerWorkspace
          searchQuery={searchQuery}
          onSessionChanged={loadDashboard}
          onFindFreelancers={(sessionId) => handleOpenFindFreelancersForBrief(sessionId)}
          onBuildTeam={handleBuildTeamForBrief}
        />
      ) : activeNav === 'client-projects' ? (
        <ClientProjectsWorkspace
          searchQuery={searchQuery}
          onOpenIdeaExplain={() => handleSelectNav('idea-explain')}
          onOpenFindFreelancers={handleOpenFindFreelancersForBrief}
          onOpenChat={handleOpenChat}
          onOpenTeamChat={handleOpenTeamChat}
          onOpenContracts={(matchId) => handleOpenContracts(matchId, null)}
        />
      ) : activeNav === 'projects' ? (
        <FindFreelancersWorkspace
          initialSessionId={selectedMatchSessionId}
          initialRoleId={selectedMatchRoleId}
          initialMode={findFreelancersMode}
          searchQuery={searchQuery}
          onOpenIdeaExplain={() => handleSelectNav('idea-explain')}
          onOpenChat={handleOpenChat}
          onOpenTeamChat={handleOpenTeamChat}
        />
      ) : activeNav === 'communication' ? (
        <CommunicationWorkspace
          initialConversationId={selectedConversationId}
          initialTeamSessionId={selectedTeamSessionId}
          searchQuery={searchQuery}
          onUnreadCountChange={setChatUnreadCount}
          onOpenRelatedWorkspace={() => handleSelectNav('client-projects')}
          onOpenContracts={handleOpenContracts}
        />
      ) : activeNav === 'contracts' ? (
        <ContractsWorkspace
          initialMatchId={selectedContractMatchId}
          initialContractId={selectedContractId}
          searchQuery={searchQuery}
          onOpenChat={handleOpenChat}
          onOpenRelatedWorkspace={() => handleSelectNav('client-projects')}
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
          role="CLIENT"
          searchQuery={searchQuery}
          initialContractId={selectedMilestoneContractId}
          onOpenContract={(contractId) => handleOpenContracts(null, contractId)}
          onOpenChat={handleOpenChat}
          onDashboardRefresh={loadDashboard}
        />
      ) : activeNav === 'financials' ? (
        <FinancialsLedgerWorkspace
          role="CLIENT"
          searchQuery={searchQuery}
          onOpenContract={(contractId) => handleOpenContracts(null, contractId)}
          onOpenMilestones={(contractId) => {
            setSelectedMilestoneContractId(contractId);
            setActiveNav('timeline');
          }}
          onDashboardRefresh={loadDashboard}
        />
      ) : activeNav === 'disputes' ? (
        <DisputesWorkspace
          role="CLIENT"
          searchQuery={searchQuery}
          initialContractId={selectedDisputeContractId}
          onOpenContract={(contractId) => handleOpenContracts(null, contractId)}
          onDashboardRefresh={loadDashboard}
        />
      ) : (
        <DashboardSubViews
          section={activeNav}
          role="CLIENT"
          clientData={data}
          searchQuery={searchQuery}
          onNavigate={handleSelectNav}
          onOpenContract={(contractId) => handleOpenContracts(null, contractId)}
          onProfileUpdated={loadDashboard}
        />
      )}
    </DashboardShell>
  );
}
