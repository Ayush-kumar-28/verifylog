import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Clock,
  DollarSign,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  MessageSquare,
  Settings,
  UserCircle,
} from 'lucide-react';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import {
  VerifyLogDashboardView,
  type ProjectRow,
} from '../components/VerifyLogDashboardView';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { FreelancerDashboardData } from '../types/auth';

const FREELANCER_NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, section: 'primary' },
  { id: 'jobs', label: 'Matched Jobs', icon: Briefcase, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 3' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, section: 'workspace', hasChevron: true, phaseBadge: 'Phase 4' },
  { id: 'communication', label: 'Communication', icon: MessageSquare, section: 'workspace', badge: 12, badgeTone: 'purple', hasChevron: true, phaseBadge: 'Phase 5' },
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
  const { user } = useAuth();
  const [activeNav, setActiveNav] = useState('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [data, setData] = useState<FreelancerDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(() => {
    apiRequest<FreelancerDashboardData>('/dashboard/freelancer')
      .then((res) => {
        setData(res);
        setError(null);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const currentItem = FREELANCER_NAV.find((i) => i.id === activeNav);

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
      navItems={FREELANCER_NAV}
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
            { label: 'Matched Jobs', value: data?.stats.matchedJobs ?? 150, tone: 'purple' },
            { label: 'Active Applications', value: data?.stats.activeApplications ?? 75, tone: 'teal' },
            { label: 'Active Milestones', value: data?.stats.activeMilestones ?? 8, tone: 'red' },
            { label: 'Delivery Score', value: '85%', tone: 'green' },
          ]}
          counterpartyHeader="Client"
          projects={FREELANCER_PROJECT_ROWS}
          recentActivity={data?.recentActivity ?? []}
          profileSummary={profileSummary}
          searchQuery={searchQuery}
          onRefresh={loadDashboard}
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
          {activeNav === 'profile' && data?.profile ? (
            <div className="grid sm:grid-cols-2 gap-3 text-xs pt-2">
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
