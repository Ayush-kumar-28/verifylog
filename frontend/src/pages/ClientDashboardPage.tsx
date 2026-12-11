import { useCallback, useEffect, useState } from 'react';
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
  Settings,
  Users,
  Wrench,
} from 'lucide-react';
import { ClientProjectsWorkspace } from '../components/ClientProjectsWorkspace';
import { CommunicationWorkspace } from '../components/CommunicationWorkspace';
import { ContractsWorkspace } from '../components/ContractsWorkspace';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { FindFreelancersWorkspace } from '../components/FindFreelancersWorkspace';
import { IdeaExplainerWorkspace } from '../components/IdeaExplainerWorkspace';
import {
  VerifyLogDashboardView,
  type ProjectRow,
} from '../components/VerifyLogDashboardView';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import { createChatWebSocket } from '../lib/chatSocket';
import type { ClientDashboardData } from '../types/auth';

const CLIENT_BASE_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'primary' },
  { id: 'idea-explain', label: 'Idea Explain', icon: Lightbulb, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 2' },
  { id: 'client-projects', label: 'Projects', icon: FolderKanban, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 3' },
  { id: 'projects', label: 'Find Freelancers', icon: Users, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 3' },
  { id: 'communication', label: 'Communication', icon: MessageSquare, section: 'workspace', hasChevron: true, phaseBadge: 'Live Chat' },
  { id: 'contracts', label: 'Contracts', icon: FileSignature, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 4' },
  { id: 'financials', label: 'Financials', icon: DollarSign, section: 'reports', hasChevron: true, phaseBadge: 'Phase 6' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, section: 'reports', hasChevron: true, phaseBadge: 'Phase 5' },
  { id: 'timeline', label: 'Timeline', icon: Clock, section: 'reports', badge: 2, badgeTone: 'red', hasChevron: true, phaseBadge: 'Phase 4' },
  { id: 'resources', label: 'Resources', icon: Wrench, section: 'reports', hasChevron: true },
  { id: 'settings', label: 'Settings', icon: Settings, section: 'misc' },
  { id: 'help', label: 'Help & Support', icon: HelpCircle, section: 'misc' },
];

const CLIENT_PROJECT_ROWS: ProjectRow[] = [
  {
    id: '#VL-4323',
    counterparty: 'Wade Warren',
    initials: 'WW',
    avatarGradient: 'from-indigo-400 to-violet-600',
    status: 'VERIFIED',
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
    amount: '$ 1,385',
  },
];

export function ClientDashboardPage() {
  const { user } = useAuth();
  const [activeNav, setActiveNav] = useState('dashboard');
  const [selectedMatchSessionId, setSelectedMatchSessionId] = useState<string | null>(null);
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [selectedContractMatchId, setSelectedContractMatchId] = useState<string | null>(null);
  const [selectedContractId, setSelectedContractId] = useState<string | null>(null);
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [findFreelancersMode, setFindFreelancersMode] = useState<'ai-match' | 'all-freelancers'>(
    'all-freelancers',
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<ClientDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  function handleSelectNav(navId: string) {
    if (navId === 'projects') {
      setSelectedMatchSessionId(null);
      setFindFreelancersMode('all-freelancers');
    }
    setActiveNav(navId);
  }

  function handleOpenFindFreelancersForBrief(sessionId: string) {
    setSelectedMatchSessionId(sessionId);
    setFindFreelancersMode('ai-match');
    setActiveNav('projects');
  }

  function handleOpenChat(conversationId?: string | null) {
    if (conversationId) {
      setSelectedConversationId(conversationId);
    }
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
          event.type === 'invitation_updated' ||
          event.type === 'contract_updated'
        ) {
          refreshUnreadCount();
          if (event.type === 'contract_updated') {
            loadDashboard();
          }
        }
      },
    });
    return () => {
      handle.close();
    };
  }, [refreshUnreadCount, loadDashboard]);

  const navItems = CLIENT_BASE_NAV.map((item) =>
    item.id === 'communication'
      ? {
          ...item,
          badge: chatUnreadCount > 0 ? chatUnreadCount : undefined,
          badgeTone: 'purple' as const,
        }
      : item,
  );

  const currentItem = navItems.find((i) => i.id === activeNav);

  const profileSummary = data?.profile
    ? [
        { label: 'Client Type', value: data.profile.clientType },
        { label: 'Company', value: data.profile.companyName || 'Independent' },
        { label: 'Country', value: data.profile.country ?? 'Not specified' },
        { label: 'Budget Range', value: data.profile.preferredBudgetRange || 'Not specified' },
      ]
    : [{ label: 'Status', value: 'Loading profile...' }];

  return (
    <DashboardShell
      roleLabel="Client"
      workspaceSectionLabel="Tools"
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={handleSelectNav}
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
          userName={user?.fullName || 'Client'}
          role="CLIENT"
          monthlyLabel="Your monthly verified spend"
          monthlyValue="$48.9k"
          ctaLabel="Find Freelancers"
          onCtaClick={() => handleSelectNav('projects')}
          quickStats={[
            { label: 'Total Freelancers', value: data?.stats.totalFreelancers ?? 0, tone: 'purple' },
            { label: 'Active Projects', value: data?.stats.activeProjects ?? 0, tone: 'teal' },
            { label: 'Pending Agreements', value: data?.stats.pendingAgreements ?? 0, tone: 'red' },
            { label: 'Retention Rate', value: '85%', tone: 'green' },
          ]}
          counterpartyHeader="Freelancer"
          projects={CLIENT_PROJECT_ROWS}
          recentActivity={data?.recentActivity ?? []}
          profileSummary={profileSummary}
          searchQuery={searchQuery}
          onRefresh={loadDashboard}
        />
      ) : activeNav === 'idea-explain' ? (
        <IdeaExplainerWorkspace
          searchQuery={searchQuery}
          onSessionChanged={loadDashboard}
          onFindFreelancers={handleOpenFindFreelancersForBrief}
        />
      ) : activeNav === 'client-projects' ? (
        <ClientProjectsWorkspace
          searchQuery={searchQuery}
          onOpenIdeaExplain={() => handleSelectNav('idea-explain')}
          onOpenFindFreelancers={handleOpenFindFreelancersForBrief}
          onOpenChat={handleOpenChat}
        />
      ) : activeNav === 'projects' ? (
        <FindFreelancersWorkspace
          initialSessionId={selectedMatchSessionId}
          initialMode={findFreelancersMode}
          searchQuery={searchQuery}
          onOpenIdeaExplain={() => handleSelectNav('idea-explain')}
          onOpenChat={handleOpenChat}
        />
      ) : activeNav === 'communication' ? (
        <CommunicationWorkspace
          initialConversationId={selectedConversationId}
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
          onContractsChanged={loadDashboard}
        />
      ) : (
        <div className="rounded-2xl border border-[#323652] bg-[#25283E] p-8 space-y-4 shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-white">{currentItem?.label}</h2>
              <p className="text-xs text-[#8E93B4] mt-1">
                VerifyLog Client Workspace · {currentItem?.phaseBadge ?? 'Active Module'}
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
          <p className="text-xs text-[#A2A6C3] leading-relaxed max-w-xl">
            {currentItem?.phaseBadge
              ? `This module is scheduled in ${currentItem.phaseBadge} of the VerifyLog roadmap. Phase 1 authentication, client profile enforcement, and live audit logging are active.`
              : 'Manage your VerifyLog workspace configuration and verified project settings.'}
          </p>
        </div>
      )}
    </DashboardShell>
  );
}
