import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clock,
  DollarSign,
  FileSignature,
  FolderKanban,
  HelpCircle,
  Lightbulb,
  Loader2,
  MessageSquare,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../lib/api';
import type {
  AvailabilityStatus,
  ClientDashboardData,
  ClientProfile,
  ClientType,
  DashboardContractSummary,
  DashboardMilestoneSummary,
  FreelancerDashboardData,
  FreelancerProfile,
} from '../types/auth';
import type { ContractMilestoneStatus } from '../types/contract';

interface DashboardSubViewsProps {
  section: string;
  role: 'CLIENT' | 'FREELANCER';
  clientData?: ClientDashboardData | null;
  freelancerData?: FreelancerDashboardData | null;
  searchQuery: string;
  onNavigate: (navId: string) => void;
  onOpenContract: (contractId: string) => void;
  onProfileUpdated: () => void;
}

const MILESTONE_BADGE: Record<ContractMilestoneStatus, string> = {
  PENDING: 'bg-indigo-600/15 text-indigo-200 border-indigo-500/40',
  IN_PROGRESS: 'bg-[#00CFE8]/15 text-[#4CE4F7] border-[#00CFE8]/40',
  SUBMITTED: 'bg-[#FF9F43]/15 text-[#FFB976] border-[#FF9F43]/40',
  APPROVED: 'bg-[#28C76F]/15 text-[#55E392] border-[#28C76F]/40',
};

export function DashboardSubViews({
  section,
  role,
  clientData,
  freelancerData,
  searchQuery,
  onNavigate,
  onOpenContract,
  onProfileUpdated,
}: DashboardSubViewsProps) {
  const { user, profile, refreshSession } = useAuth();
  const [milestoneFilter, setMilestoneFilter] = useState<'ALL' | ContractMilestoneStatus>('ALL');

  const isClient = role === 'CLIENT';
  const overview = isClient ? clientData?.overview : freelancerData?.overview;
  const milestones: DashboardMilestoneSummary[] = overview?.milestones ?? [];
  const contracts: DashboardContractSummary[] = overview?.contractRows ?? [];
  const q = searchQuery.trim().toLowerCase();

  const filteredMilestones = useMemo(() => {
    return milestones.filter((m) => {
      if (milestoneFilter !== 'ALL' && m.status !== milestoneFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.projectTitle.toLowerCase().includes(q) ||
        m.contractCode.toLowerCase().includes(q) ||
        m.counterpartyName.toLowerCase().includes(q)
      );
    });
  }, [milestones, milestoneFilter, q]);

  const filteredContracts = useMemo(() => {
    if (!q) return contracts;
    return contracts.filter(
      (c) =>
        c.projectTitle.toLowerCase().includes(q) ||
        c.contractCode.toLowerCase().includes(q) ||
        c.counterpartyName.toLowerCase().includes(q) ||
        c.status.toLowerCase().includes(q),
    );
  }, [contracts, q]);

  // Settings profile editor state
  const clientProfile = isClient
    ? ((clientData?.profile ?? profile) as ClientProfile | null)
    : null;
  const freelancerProfile = !isClient
    ? ((freelancerData?.profile ?? profile) as FreelancerProfile | null)
    : null;

  const [clientType, setClientType] = useState<ClientType>(
    clientProfile?.clientType ?? 'STARTUP',
  );
  const [companyName, setCompanyName] = useState(clientProfile?.companyName ?? '');
  const [industry, setIndustry] = useState(clientProfile?.industry ?? '');
  const [website, setWebsite] = useState(clientProfile?.website ?? '');
  const [country, setCountry] = useState(clientProfile?.country ?? '');
  const [clientBio, setClientBio] = useState(clientProfile?.bio ?? '');
  const [preferredBudgetRange, setPreferredBudgetRange] = useState(
    clientProfile?.preferredBudgetRange ?? '',
  );

  const [headline, setHeadline] = useState(freelancerProfile?.headline ?? '');
  const [freelancerBio, setFreelancerBio] = useState(freelancerProfile?.bio ?? '');
  const [skillsText, setSkillsText] = useState(freelancerProfile?.skills?.join(', ') ?? '');
  const [hourlyRateMin, setHourlyRateMin] = useState(
    String(freelancerProfile?.hourlyRateMin ?? 35),
  );
  const [hourlyRateMax, setHourlyRateMax] = useState(
    String(freelancerProfile?.hourlyRateMax ?? 65),
  );
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>(
    freelancerProfile?.availabilityStatus ?? 'AVAILABLE',
  );
  const [weeklyHours, setWeeklyHours] = useState(
    String(freelancerProfile?.weeklyHours ?? 30),
  );
  const [location, setLocation] = useState(freelancerProfile?.location ?? '');
  const [publicSlug, setPublicSlug] = useState(freelancerProfile?.publicSlug ?? '');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const lastSettingsSyncKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (section !== 'settings') {
      lastSettingsSyncKeyRef.current = null;
      setSettingsMessage(null);
      setSettingsError(null);
      return;
    }

    const activeProfileId = isClient ? (clientProfile?.id ?? '') : (freelancerProfile?.id ?? '');
    const nextSyncKey = `settings:${activeProfileId}`;
    if (lastSettingsSyncKeyRef.current === nextSyncKey) {
      return;
    }
    lastSettingsSyncKeyRef.current = nextSyncKey;

    if (clientProfile) {
      setClientType(clientProfile.clientType ?? 'STARTUP');
      setCompanyName(clientProfile.companyName ?? '');
      setIndustry(clientProfile.industry ?? '');
      setWebsite(clientProfile.website ?? '');
      setCountry(clientProfile.country ?? '');
      setClientBio(clientProfile.bio ?? '');
      setPreferredBudgetRange(clientProfile.preferredBudgetRange ?? '');
    }
    if (freelancerProfile) {
      setHeadline(freelancerProfile.headline ?? '');
      setFreelancerBio(freelancerProfile.bio ?? '');
      setSkillsText(freelancerProfile.skills?.join(', ') ?? '');
      setHourlyRateMin(String(freelancerProfile.hourlyRateMin ?? 35));
      setHourlyRateMax(String(freelancerProfile.hourlyRateMax ?? 65));
      setAvailabilityStatus(freelancerProfile.availabilityStatus ?? 'AVAILABLE');
      setWeeklyHours(String(freelancerProfile.weeklyHours ?? 30));
      setLocation(freelancerProfile.location ?? '');
      setPublicSlug(freelancerProfile.publicSlug ?? '');
    }
  }, [section, isClient, clientProfile, freelancerProfile]);

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsError(null);
    setSettingsMessage(null);
    try {
      if (isClient) {
        await apiRequest('/profiles/client', {
          method: 'PUT',
          body: JSON.stringify({
            clientType,
            companyName,
            industry,
            website,
            country,
            bio: clientBio,
            preferredBudgetRange,
            projectPreferencesNote: clientProfile?.projectPreferencesNote ?? '',
          }),
        });
      } else {
        const skills = skillsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        await apiRequest('/profiles/freelancer', {
          method: 'PUT',
          body: JSON.stringify({
            headline,
            bio: freelancerBio,
            skills,
            experienceYears: freelancerProfile?.experienceYears ?? 2,
            hourlyRateMin: Number(hourlyRateMin),
            hourlyRateMax: Number(hourlyRateMax),
            currency: freelancerProfile?.currency ?? 'USD',
            availabilityStatus,
            weeklyHours: Number(weeklyHours),
            portfolioUrl: freelancerProfile?.portfolioUrl ?? '',
            githubUsername: freelancerProfile?.githubUsername ?? '',
            githubUrl: freelancerProfile?.githubUrl ?? '',
            avatarUrl: freelancerProfile?.avatarUrl ?? '',
            backgroundImageUrl: freelancerProfile?.backgroundImageUrl ?? '',
            location,
            publicSlug: publicSlug.trim().toLowerCase(),
          }),
        });
      }
      await refreshSession();
      onProfileUpdated();
      setSettingsMessage('Profile settings saved.');
    } catch (err) {
      if (err instanceof ApiError) {
        const firstDetail = err.details ? Object.values(err.details).flat()[0] : null;
        setSettingsError(firstDetail ?? err.message);
      } else {
        setSettingsError('Could not update profile settings');
      }
    } finally {
      setSavingSettings(false);
    }
  }

  if (section === 'timeline') {
    return (
      <div className="space-y-5">
        <div className="rounded-xl border border-white/[0.08] bg-[#131622] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-indigo-400">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {isClient ? 'Project Timeline & Milestones' : 'Contract Milestones'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Live milestone deliverables, acceptance criteria, and payouts from your contracts.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ALL', 'PENDING', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setMilestoneFilter(st)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                  milestoneFilter === st
                    ? 'border-indigo-500 bg-indigo-600 text-white'
                    : 'border-white/[0.08] bg-[#0E1019] text-slate-300 hover:border-indigo-500'
                }`}
              >
                {st === 'ALL' ? `All (${milestones.length})` : st.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        {filteredMilestones.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-10 text-center space-y-3">
            <Clock className="w-9 h-9 text-[#00CFE8] mx-auto" />
            <h3 className="text-sm font-bold text-white">No Milestones to Display Yet</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Milestones appear here automatically as soon as AI Contracts are generated and shared.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
            >
              Open Contracts Workspace
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredMilestones.map((ms) => (
              <div
                key={ms.id}
                className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-3 shadow-[0_8px_24px_rgba(10,12,26,0.25)]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[10.5px] text-[#4CE4F7]">
                        {ms.contractCode} · Phase {ms.orderIndex}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${MILESTONE_BADGE[ms.status]}`}
                      >
                        {ms.status.replace('_', ' ')}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white">{ms.title}</h3>
                    <div className="text-[11px] text-slate-400">
                      {ms.projectTitle} · {ms.counterpartyName}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-bold text-[#55E392]">
                      {ms.currency} {ms.amount.toLocaleString('en-US')}
                    </div>
                    <div className="text-[10.5px] text-slate-400">{ms.estimatedDuration}</div>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{ms.description}</p>

                {ms.deliverables.length > 0 && (
                  <div className="rounded-xl bg-[#0E1019] border border-white/[0.08] p-3 space-y-1">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                      Deliverables
                    </div>
                    {ms.deliverables.map((d) => (
                      <div key={d} className="text-[11px] text-slate-300">
                        • {d}
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10.5px] text-slate-400">
                    Contract: {ms.contractStatus.replace(/_/g, ' ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenContract(ms.contractId)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600/20 border border-indigo-500/45 hover:bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-indigo-200 hover:text-white transition cursor-pointer"
                  >
                    View Contract
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === 'financials') {
    const committed = isClient
      ? clientData?.overview?.committedContractValue ?? 0
      : freelancerData?.overview?.activeContractValue ?? 0;
    const pending = isClient
      ? clientData?.overview?.pipelineContractValue ?? 0
      : freelancerData?.overview?.pendingReviewValue ?? 0;

    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#28C76F] to-[#00CFE8] flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                {isClient ? 'Contract Financials & Escrow Summary' : 'Contract Earnings & Payout Schedule'}
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Live contract amounts and milestone-backed escrow allocations across your agreements.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('contracts')}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
          >
            Manage Contracts
          </button>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5">
            <div className="text-xs text-slate-400">
              {isClient ? 'Active Committed Value' : 'Active Signed Value'}
            </div>
            <div className="text-2xl font-bold text-[#55E392] mt-1">
              ${committed.toLocaleString('en-US')}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Backed by dual-signed active contracts
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5">
            <div className="text-xs text-slate-400">Pending Review / Draft Pipeline</div>
            <div className="text-2xl font-bold text-[#4CE4F7] mt-1">
              ${pending.toLocaleString('en-US')}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Awaiting final review or dual signature
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5">
            <div className="text-xs text-slate-400">Total Scoped Milestones</div>
            <div className="text-2xl font-bold text-white mt-1">
              {overview?.totalMilestones ?? 0}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              Balanced to equal contract totals
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">Contract Ledger ({filteredContracts.length})</h3>
          {filteredContracts.length === 0 ? (
            <p className="text-xs text-slate-400">
              {contracts.length === 0
                ? 'No contracts available yet. Generate or accept a contract to see milestone payouts here.'
                : 'No contracts match your current search query.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {filteredContracts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-bold text-white">
                      {c.projectTitle}{' '}
                      <span className="font-mono text-[11px] text-[#4CE4F7]">({c.contractCode})</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {c.counterpartyName} · {c.milestoneCount} milestones · {c.estimatedTimeline}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-sm font-bold text-[#55E392]">
                        {c.currency} {c.totalAmount.toLocaleString('en-US')}
                      </div>
                      <div className="text-[10.5px] text-slate-400">
                        {c.status.replace(/_/g, ' ')}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenContract(c.id)}
                      className="rounded-lg border border-white/[0.08] bg-[#131622] hover:border-indigo-500 px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'analytics') {
    const avgMatch = overview?.averageMatchScore;
    const avgClarity = isClient ? clientData?.overview?.averageClarityScore : null;
    const milestoneCounts = overview?.milestoneStatusCounts ?? {
      PENDING: 0,
      IN_PROGRESS: 0,
      SUBMITTED: 0,
      APPROVED: 0,
    };

    const funnelItems = isClient
      ? [
          {
            label: 'Total Idea Sessions',
            count: clientData?.stats.totalIdeas ?? 0,
            color: '#7367F0',
          },
          {
            label: 'Approved Project Briefs',
            count: clientData?.stats.approvedIdeas ?? 0,
            color: '#00CFE8',
          },
          {
            label: 'Shortlisted / Invited Freelancers',
            count:
              (clientData?.stats.shortlistedCount ?? 0) +
              (clientData?.stats.invitedCount ?? 0) +
              (clientData?.stats.acceptedCount ?? 0),
            color: '#FF9F43',
          },
          {
            label: 'Accepted & Active Contracts',
            count:
              (clientData?.stats.acceptedCount ?? 0) +
              (clientData?.stats.activeProjects ?? 0),
            color: '#28C76F',
          },
        ]
      : [
          {
            label: 'AI Matched Briefs',
            count: freelancerData?.stats.matchedJobs ?? 0,
            color: '#7367F0',
          },
          {
            label: 'Client Invitations',
            count:
              (freelancerData?.overview?.matchStatusCounts.INVITED ?? 0) +
              (freelancerData?.overview?.matchStatusCounts.ACCEPTED ?? 0),
            color: '#FF9F43',
          },
          {
            label: 'Accepted Engagements',
            count: freelancerData?.stats.acceptedProjects ?? 0,
            color: '#00CFE8',
          },
          {
            label: 'Signed Active Contracts',
            count: freelancerData?.stats.activeApplications ?? 0,
            color: '#28C76F',
          },
        ];

    const maxFunnel = Math.max(1, ...funnelItems.map((i) => i.count));
    const earnedThisMonth = !isClient ? freelancerData?.overview?.earnedThisMonth ?? 0 : 0;
    const totalEarned = !isClient ? freelancerData?.overview?.totalEarned ?? 0 : 0;
    const ratingAvg = !isClient
      ? freelancerData?.overview?.reviewStats?.ratingAvg ?? freelancerData?.profile?.ratingAvg ?? null
      : null;
    const reviewCount = !isClient
      ? freelancerData?.overview?.reviewStats?.reviewCount ?? freelancerData?.profile?.reviewCount ?? 0
      : 0;

    return (
      <div className="space-y-5">
        <div className="rounded-xl border border-white/[0.08] bg-[#131622] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center text-indigo-400">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Workspace Analytics</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                {isClient
                  ? 'Conversion metrics across project scoping, talent matching, and active contracts.'
                  : 'Monthly payout totals, verified client ratings, and milestone delivery status.'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-2">
            <div className="text-xs text-slate-400">
              {isClient ? 'Average Idea Clarity Score' : 'Earned This Month'}
            </div>
            <div
              className={`text-3xl font-bold tabular-nums ${
                isClient ? 'text-sky-400' : 'text-emerald-400'
              }`}
            >
              {isClient
                ? avgClarity !== null && avgClarity !== undefined
                  ? `${avgClarity}%`
                  : '—'
                : `$${Math.round(earnedThisMonth).toLocaleString('en-US')}`}
            </div>
            <div className="text-[11px] text-slate-400">
              {isClient
                ? 'Calculated across your active Idea Explain sessions'
                : `$${Math.round(totalEarned).toLocaleString('en-US')} total released payouts`}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-2">
            <div className="text-xs text-slate-400">
              {isClient ? 'Average Talent Match Score' : 'Verified Client Rating'}
            </div>
            <div
              className={`text-3xl font-bold tabular-nums ${
                isClient ? 'text-emerald-400' : 'text-amber-300'
              }`}
            >
              {isClient
                ? avgMatch !== null && avgMatch !== undefined
                  ? `${avgMatch}%`
                  : '—'
                : reviewCount > 0 && ratingAvg !== null
                  ? `${ratingAvg.toFixed(1)} ★`
                  : 'New'}
            </div>
            <div className="text-[11px] text-slate-400">
              {isClient
                ? `${clientData?.stats.acceptedCount ?? 0} accepted · ${clientData?.stats.invitedCount ?? 0} pending invites`
                : `${reviewCount} client review${reviewCount === 1 ? '' : 's'} · ${freelancerData?.stats.acceptedProjects ?? 0} active`}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#131622] p-5 space-y-2">
            <div className="text-xs text-slate-400">Milestone Progress</div>
            <div className="text-3xl font-bold tabular-nums text-white">
              {overview?.totalMilestones ?? 0}
            </div>
            <div className="text-[11px] text-slate-400">
              {milestoneCounts.APPROVED} approved · {milestoneCounts.IN_PROGRESS} active ·{' '}
              {milestoneCounts.PENDING} pending
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">
                {isClient ? 'Idea-to-Contract Conversion Funnel' : 'Match-to-Contract Funnel'}
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Live stage progression across your VerifyLog workspace
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="text-xs font-semibold text-[#4CE4F7] hover:underline cursor-pointer"
            >
              Open Contracts →
            </button>
          </div>
          <div className="space-y-3">
            {funnelItems.map((item) => {
              const widthPct =
                item.count > 0 ? Math.max(8, Math.round((item.count / maxFunnel) * 100)) : 0;
              return (
                <div key={item.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300 font-medium">{item.label}</span>
                    <span className="font-bold tabular-nums text-white">{item.count}</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-[#0E1019] border border-[#2F3452] overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${widthPct}%`, backgroundColor: item.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'settings') {
    return (
      <div className="space-y-5">
        <div className="rounded-2xl border border-white/[0.08] bg-[#131622] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center">
              <Settings className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Account &amp; Profile Settings</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Keep your {isClient ? 'Client' : 'Freelancer'} profile accurate for AI Scoping, Matching, and Contracts.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#28C76F]/15 border border-[#28C76F]/40 px-3 py-1 text-[11px] font-semibold text-[#55E392]">
            {user?.email}
          </span>
        </div>

        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-white/[0.08] bg-[#131622] p-6 space-y-4 max-w-3xl"
        >
          {isClient ? (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Client Type
                  </label>
                  <select
                    value={clientType}
                    onChange={(e) => setClientType(e.target.value as ClientType)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  >
                    <option value="INDIVIDUAL">Individual</option>
                    <option value="STARTUP">Startup</option>
                    <option value="BUSINESS">Business</option>
                    <option value="ORGANIZATION">Organization</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Country
                  </label>
                  <input
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Company / Organization
                  </label>
                  <input
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Industry
                  </label>
                  <input
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Website
                  </label>
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Preferred Budget Range
                  </label>
                  <input
                    value={preferredBudgetRange}
                    onChange={(e) => setPreferredBudgetRange(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  About Your Goals
                </label>
                <textarea
                  required
                  rows={3}
                  value={clientBio}
                  onChange={(e) => setClientBio(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Professional Headline
                </label>
                <input
                  required
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Bio</label>
                <textarea
                  required
                  rows={3}
                  value={freelancerBio}
                  onChange={(e) => setFreelancerBio(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Skills (comma-separated)
                </label>
                <input
                  required
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Min Rate ($/hr)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={hourlyRateMin}
                    onChange={(e) => setHourlyRateMin(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Max Rate ($/hr)
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={hourlyRateMax}
                    onChange={(e) => setHourlyRateMax(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Availability
                  </label>
                  <select
                    value={availabilityStatus}
                    onChange={(e) => setAvailabilityStatus(e.target.value as AvailabilityStatus)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="PARTIALLY_AVAILABLE">Partial</option>
                    <option value="UNAVAILABLE">Unavailable</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Weekly Hours
                  </label>
                  <input
                    type="number"
                    min={availabilityStatus === 'UNAVAILABLE' ? 0 : 1}
                    max={80}
                    required
                    value={weeklyHours}
                    onChange={(e) => setWeeklyHours(e.target.value)}
                    className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Location
                </label>
                <input
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Public Profile Handle (Optional · e.g. jane-doe)
                </label>
                <input
                  value={publicSlug}
                  onChange={(e) => setPublicSlug(e.target.value)}
                  placeholder="your-handle (shares at /freelancers/your-handle)"
                  className="w-full rounded-xl border border-white/[0.08] bg-[#0E1019] px-3 py-2 text-xs text-white"
                />
              </div>
            </>
          )}

          {settingsError && (
            <div className="rounded-xl border border-[#EA5455]/45 bg-[#EA5455]/10 px-3 py-2 text-xs text-[#FCA5A5]">
              {settingsError}
            </div>
          )}
          {settingsMessage && (
            <div className="rounded-xl border border-[#28C76F]/45 bg-[#28C76F]/10 px-3 py-2 text-xs text-[#55E392]">
              {settingsMessage}
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-5 py-2.5 text-xs font-semibold text-white transition cursor-pointer"
            >
              {savingSettings ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {savingSettings ? 'Saving...' : 'Save Profile Changes'}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // Resources / Help & Support
  const guideCards = isClient
    ? [
        {
          title: '1. AI Idea Explainer',
          desc: 'Describe your idea in plain English. VerifyLog structures features, market estimates, and verifiable milestones.',
          icon: Lightbulb,
          navTarget: 'idea-explain',
        },
        {
          title: '2. AI Freelancer Matching',
          desc: 'Rank verified talent by skill fit, hourly rate fit, and availability, then shortlist or invite.',
          icon: Users,
          navTarget: 'projects',
        },
        {
          title: '3. Real-Time Project Chat',
          desc: 'Once a freelancer accepts your invitation, collaborate instantly over authenticated WebSockets.',
          icon: MessageSquare,
          navTarget: 'communication',
        },
        {
          title: '4. AI Contracts & Dual E-Sign',
          desc: 'Auto-generate milestone-backed agreements from your brief and chat, refine with AI, and sign.',
          icon: FileSignature,
          navTarget: 'contracts',
        },
      ]
    : [
        {
          title: '1. Verified Talent Profile',
          desc: 'Keep your skills, hourly rates, avatar, and weekly hours updated so AI matching ranks you accurately.',
          icon: ShieldCheck,
          navTarget: 'profile',
        },
        {
          title: '2. AI Matched Jobs & Invitations',
          desc: 'Inspect full project briefs, core features, and suggested milestones before accepting client invites.',
          icon: FolderKanban,
          navTarget: 'jobs',
        },
        {
          title: '3. Real-Time Client Chat',
          desc: 'Discuss deliverables, timelines, and expectations over live WebSocket project chat.',
          icon: MessageSquare,
          navTarget: 'communication',
        },
        {
          title: '4. AI Contract Review & E-Sign',
          desc: 'Ask the AI Contract Advisor to audit terms and milestone payouts, request changes, or sign.',
          icon: FileSignature,
          navTarget: 'contracts',
        },
      ];

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-white/[0.08] bg-[#131622] px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center">
            {section === 'help' ? (
              <HelpCircle className="w-5 h-5 text-white" />
            ) : (
              <Sparkles className="w-5 h-5 text-white" />
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              {section === 'help' ? 'VerifyLog Help & Workflow Guide' : 'VerifyLog Playbooks & Resources'}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              End-to-end verified delivery workflow from idea scoping to signed agreements.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('dashboard')}
          className="rounded-xl bg-indigo-600 hover:bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white transition cursor-pointer"
        >
          Back to Dashboard
        </button>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        {guideCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.title}
              type="button"
              onClick={() => onNavigate(card.navTarget)}
              className="group text-left rounded-2xl border border-white/[0.08] bg-[#131622] hover:border-indigo-500 p-5 space-y-2.5 transition cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <div className="h-10 w-10 rounded-xl bg-indigo-600/15 border border-indigo-500/35 flex items-center justify-center text-[#B8B2FF]">
                  <Icon className="w-5 h-5" />
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-white transition" />
              </div>
              <div className="text-sm font-bold text-white">{card.title}</div>
              <p className="text-xs text-slate-400 leading-relaxed">{card.desc}</p>
            </button>
          );
        })}
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#0E1019] p-4 flex items-center gap-3 text-xs text-slate-300">
        <CheckCircle2 className="w-4 h-4 text-[#28C76F] shrink-0" />
        <span>
          All profile updates, brief approvals, invitations, chat messages, and contract signatures are recorded with full audit traceability.
        </span>
      </div>
    </div>
  );
}
