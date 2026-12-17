import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  FileSignature,
  FileText,
  FolderKanban,
  Lightbulb,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import type {
  AuditActivity,
  DashboardContractSummary,
  DashboardIdeaSummary,
} from '../types/auth';
import type { ContractStatus } from '../types/contract';
import { formatInitials } from '../lib/avatar';
import { FreelancerAvatar } from './FreelancerAvatar';

export interface QuickStatItem {
  label: string;
  value: string | number;
  tone: 'purple' | 'teal' | 'red' | 'green';
  navTarget?: string;
}

export interface WorkflowStageItem {
  step: string;
  title: string;
  metric: string;
  subtitle: string;
  tone: 'purple' | 'teal' | 'green' | 'amber';
  navTarget: string;
}

export interface PipelineSegment {
  label: string;
  count: number;
  color: string;
  textClass: string;
  navTarget?: string;
}

export interface ValueBarItem {
  label: string;
  amount: number;
  color: string;
}

interface VerifyLogDashboardViewProps {
  userName: string;
  role: 'CLIENT' | 'FREELANCER';
  heroSubtitle: string;
  primaryValueLabel: string;
  primaryValue: string;
  secondaryValueNote?: string;
  ctaLabel: string;
  onCtaClick: () => void;
  secondaryCtaLabel?: string;
  onSecondaryCtaClick?: () => void;
  workflowStages: WorkflowStageItem[];
  quickStats: QuickStatItem[];
  pipelineCard: {
    title: string;
    totalLabel: string;
    segments: PipelineSegment[];
  };
  readinessCard: {
    title: string;
    subtitle: string;
    percentage: number;
    caption: string;
    footerText: string;
  };
  volumeStatCard: {
    title: string;
    subtitle: string;
    value: string;
    deltaLabel: string;
    bars: number[];
  };
  valueBreakdownCard: {
    title: string;
    headlineValue: string;
    subtitle: string;
    footerLabel: string;
    footerHighlight: string;
    bars: ValueBarItem[];
  };
  contractRows: DashboardContractSummary[];
  recentIdeas?: DashboardIdeaSummary[];
  counterpartyHeader: string;
  recentActivity: AuditActivity[];
  profileSummary: { label: string; value: string }[];
  searchQuery: string;
  lastUpdatedAt?: Date | null;
  onRefresh: () => void;
  onNavigate: (navId: string) => void;
  onOpenContract?: (contractId: string) => void;
  onOpenChat?: (conversationId: string) => void;
}

const TONE_RING: Record<QuickStatItem['tone'], string> = {
  purple: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/20',
  teal: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
  red: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  green: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
};

const STAGE_BADGE: Record<WorkflowStageItem['tone'], string> = {
  purple: 'border-white/[0.08] hover:border-indigo-500/40',
  teal: 'border-white/[0.08] hover:border-sky-500/40',
  green: 'border-white/[0.08] hover:border-emerald-500/40',
  amber: 'border-white/[0.08] hover:border-amber-500/40',
};

const STAGE_PILL: Record<WorkflowStageItem['tone'], string> = {
  purple: 'text-indigo-400',
  teal: 'text-sky-400',
  green: 'text-emerald-400',
  amber: 'text-amber-400',
};

const CONTRACT_STATUS_STYLE: Record<ContractStatus, { label: string; className: string }> = {
  DRAFT: {
    label: 'Draft',
    className: 'bg-slate-500/10 text-slate-300 border-slate-500/25',
  },
  SENT_FOR_REVIEW: {
    label: 'In Review',
    className: 'bg-sky-500/10 text-sky-300 border-sky-500/25',
  },
  CHANGES_REQUESTED: {
    label: 'Changes Req.',
    className: 'bg-amber-500/10 text-amber-300 border-amber-500/25',
  },
  SIGNED_ACTIVE: {
    label: 'Active',
    className: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
  },
  COMPLETED: {
    label: 'Completed',
    className: 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25',
  },
  CANCELLED: {
    label: 'Cancelled',
    className: 'bg-rose-500/10 text-rose-300 border-rose-500/25',
  },
};

function QuickStatIcon({ tone }: { tone: QuickStatItem['tone'] }) {
  if (tone === 'purple') return <Users className="w-4 h-4" />;
  if (tone === 'teal') return <FileText className="w-4 h-4" />;
  if (tone === 'red') return <FileSignature className="w-4 h-4" />;
  return <ShieldCheck className="w-4 h-4" />;
}

function formatAuditLabel(action: string): string {
  return action
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function formatUpdatedTime(date?: Date | null): string {
  if (!date) return 'Updating...';
  return `Updated ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

export function VerifyLogDashboardView({
  userName,
  role,
  heroSubtitle,
  primaryValueLabel,
  primaryValue,
  secondaryValueNote,
  ctaLabel,
  onCtaClick,
  secondaryCtaLabel,
  onSecondaryCtaClick,
  workflowStages,
  quickStats,
  pipelineCard,
  readinessCard,
  volumeStatCard,
  valueBreakdownCard,
  contractRows,
  recentIdeas = [],
  counterpartyHeader,
  recentActivity,
  profileSummary,
  searchQuery,
  lastUpdatedAt,
  onRefresh,
  onNavigate,
  onOpenContract,
  onOpenChat,
}: VerifyLogDashboardViewProps) {
  const [bottomTab, setBottomTab] = useState<'contracts' | 'ideas' | 'audit'>('contracts');
  const [sortAsc, setSortAsc] = useState(false);

  const firstName = userName.trim().split(/\s+/)[0] || 'Member';
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredContracts = useMemo(() => {
    const list = contractRows.filter(
      (c) =>
        !normalizedQuery ||
        c.contractCode.toLowerCase().includes(normalizedQuery) ||
        c.projectTitle.toLowerCase().includes(normalizedQuery) ||
        c.counterpartyName.toLowerCase().includes(normalizedQuery) ||
        c.status.toLowerCase().includes(normalizedQuery),
    );
    return [...list].sort((a, b) =>
      sortAsc
        ? a.contractCode.localeCompare(b.contractCode)
        : new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  }, [contractRows, normalizedQuery, sortAsc]);

  const filteredIdeas = useMemo(() => {
    if (!normalizedQuery) return recentIdeas;
    return recentIdeas.filter(
      (idea) =>
        idea.title.toLowerCase().includes(normalizedQuery) ||
        idea.status.toLowerCase().includes(normalizedQuery),
    );
  }, [recentIdeas, normalizedQuery]);

  // Dynamic SVG Donut Geometry (circumference = 2 * pi * 38 ≈ 238.76)
  const totalSegmentCount = pipelineCard.segments.reduce((s, seg) => s + seg.count, 0);
  const circumference = 238.76;
  let runningOffset = 0;
  const donutArcs =
    totalSegmentCount > 0
      ? pipelineCard.segments
          .filter((s) => s.count > 0)
          .map((seg) => {
            const len = (seg.count / totalSegmentCount) * circumference;
            const arc = {
              label: seg.label,
              color: seg.color,
              dashArray: `${len.toFixed(2)} ${circumference}`,
              dashOffset: `${(-runningOffset).toFixed(2)}`,
            };
            runningOffset += len;
            return arc;
          })
      : [];

  // Semi-gauge arc (half circle path length ~ 144.5)
  const clampedPct = Math.max(0, Math.min(100, readinessCard.percentage));
  const semiLength = 144.5;
  const semiFilled = (clampedPct / 100) * semiLength;

  const maxBarAmount = Math.max(
    1,
    ...valueBreakdownCard.bars.map((b) => b.amount),
  );

  return (
    <div className="space-y-5">
      {/* Row 1: Executive Overview Card + Quick Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl vl-surface p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {role === 'CLIENT' ? 'Client Workspace' : 'Freelancer Workspace'}
            </div>
            <h2 className="text-xl font-semibold text-white tracking-tight">
              Welcome back, {firstName}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">{heroSubtitle}</p>
          </div>

          <div className="rounded-lg vl-card px-4 py-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="text-[11px] font-medium text-slate-400">{primaryValueLabel}</div>
              <div className="text-[28px] font-semibold tabular-nums text-white tracking-tight leading-tight mt-0.5">
                {primaryValue}
              </div>
            </div>
            {secondaryValueNote && (
              <div className="text-[11px] font-medium text-emerald-400">{secondaryValueNote}</div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={onCtaClick}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer"
            >
              {ctaLabel}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {secondaryCtaLabel && onSecondaryCtaClick && (
              <button
                type="button"
                onClick={onSecondaryCtaClick}
                className="rounded-lg border border-white/[0.1] bg-white/[0.03] hover:bg-white/[0.07] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                {secondaryCtaLabel}
              </button>
            )}
          </div>
        </div>

        {/* Live Quick Stats */}
        <div className="lg:col-span-7 rounded-xl vl-surface p-5 sm:p-6 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-white">Workspace Overview</h3>
              <p className="text-[11.5px] text-slate-400 mt-0.5">
                Live overview of your projects, contracts, and milestone activity
              </p>
            </div>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.02] hover:bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <span>{formatUpdatedTime(lastUpdatedAt)}</span>
              <RefreshCw className="w-3 h-3 text-slate-400" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-4">
            {quickStats.map((stat) => (
              <button
                key={stat.label}
                type="button"
                onClick={() => stat.navTarget && onNavigate(stat.navTarget)}
                className={`text-left rounded-lg border border-white/[0.07] bg-[#0E1019] p-3.5 space-y-2.5 transition-colors ${
                  stat.navTarget
                    ? 'hover:border-white/[0.16] hover:bg-[#141724] cursor-pointer'
                    : 'cursor-default'
                }`}
              >
                <div className="text-[11px] font-medium text-slate-400 truncate">
                  {stat.label}
                </div>
                <div className="flex items-center gap-2.5">
                  <span
                    className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 ${TONE_RING[stat.tone]}`}
                  >
                    <QuickStatIcon tone={stat.tone} />
                  </span>
                  <span className="text-xl font-semibold tabular-nums text-white tracking-tight">
                    {stat.value}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: 4-Stage Workflow Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {workflowStages.map((stage) => (
          <button
            key={stage.step}
            type="button"
            onClick={() => onNavigate(stage.navTarget)}
            className={`group text-left rounded-xl vl-surface p-4 transition-colors cursor-pointer ${STAGE_BADGE[stage.tone]}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`font-mono text-[11px] font-semibold tracking-wider ${STAGE_PILL[stage.tone]}`}
              >
                {stage.step}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-slate-200 group-hover:translate-x-0.5 transition-all" />
            </div>
            <div className="mt-2.5 text-[13px] font-medium text-slate-200">{stage.title}</div>
            <div className="mt-1 text-lg font-semibold text-white tracking-tight tabular-nums">
              {stage.metric}
            </div>
            <p className="mt-1 text-[11px] text-slate-400 leading-snug">{stage.subtitle}</p>
          </button>
        ))}
      </div>

      {/* Row 3: Pipeline Donut + Readiness & Volume + Contract Value Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 4 cols */}
        <div className="lg:col-span-4 space-y-5">
          {/* Dynamic Pipeline Donut */}
          <div className="rounded-2xl vl-surface p-5 flex items-center justify-between gap-4">
            <div className="space-y-3 min-w-0">
              <h3 className="text-[15px] font-semibold text-white">{pipelineCard.title}</h3>
              <div className="space-y-1.5 text-xs">
                {pipelineCard.segments.map((seg) => (
                  <button
                    key={seg.label}
                    type="button"
                    onClick={() => seg.navTarget && onNavigate(seg.navTarget)}
                    className={`flex items-center gap-2 text-left w-full ${
                      seg.navTarget ? 'hover:opacity-85 cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-[#9AA0C2] truncate">{seg.label}:</span>
                    <span className={`font-semibold ${seg.textClass}`}>{seg.count}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="relative h-28 w-28 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#313552"
                  strokeWidth="12"
                />
                {donutArcs.map((arc) => (
                  <circle
                    key={arc.label}
                    cx="50"
                    cy="50"
                    r="38"
                    fill="none"
                    stroke={arc.color}
                    strokeWidth="12"
                    strokeDasharray={arc.dashArray}
                    strokeDashoffset={arc.dashOffset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[18px] font-bold text-white leading-none">
                  {totalSegmentCount}
                </span>
                <span className="text-[10px] text-[#8E93B4] mt-1">
                  {pipelineCard.totalLabel}
                </span>
              </div>
            </div>
          </div>

          {/* 2 Mini Cards: Contract/Milestone Readiness + Volume/Fit Sparkline */}
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-2xl vl-surface p-4 flex flex-col justify-between">
              <div>
                <h4 className="text-[13.5px] font-semibold text-white">{readinessCard.title}</h4>
                <p className="text-[11px] text-[#8E93B4] mt-0.5">{readinessCard.subtitle}</p>
              </div>

              <div className="relative flex flex-col items-center my-3">
                <svg viewBox="0 0 120 70" className="w-full max-w-[120px]">
                  <path
                    d="M 14 60 A 46 46 0 0 1 106 60"
                    fill="none"
                    stroke="#343856"
                    strokeWidth="9"
                    strokeLinecap="round"
                  />
                  {clampedPct > 0 && (
                    <path
                      d="M 14 60 A 46 46 0 0 1 106 60"
                      fill="none"
                      stroke="#28C76F"
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={`${semiFilled.toFixed(1)} ${semiLength}`}
                    />
                  )}
                </svg>
                <span className="text-[17px] font-bold text-white -mt-6">
                  {clampedPct}%
                </span>
              </div>

              <div className="space-y-0.5">
                <div className="text-[11px] font-semibold text-[#55E392]">
                  {readinessCard.caption}
                </div>
                <p className="text-[10.5px] text-[#8E93B4] leading-snug">
                  {readinessCard.footerText}
                </p>
              </div>
            </div>

            <div className="rounded-2xl vl-surface p-4 flex flex-col justify-between">
              <div>
                <h4 className="text-[13.5px] font-semibold text-white">{volumeStatCard.title}</h4>
                <p className="text-[11px] text-[#8E93B4] mt-0.5">{volumeStatCard.subtitle}</p>
              </div>

              <div className="my-2 flex items-end gap-1.5 h-14 pt-2">
                {volumeStatCard.bars.map((h, i) => (
                  <div
                    key={i}
                    className="flex-1 rounded-t-md bg-gradient-to-t from-[#00CFE8]/40 to-[#00CFE8]"
                    style={{ height: `${Math.max(16, Math.min(100, h))}%` }}
                  />
                ))}
              </div>

              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[16px] font-bold text-white truncate">
                  {volumeStatCard.value}
                </span>
                <span className="text-[10.5px] font-semibold text-[#4CE4F7] shrink-0">
                  {volumeStatCard.deltaLabel}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 8 cols: Real Contract & Milestone Value Breakdown */}
        <div className="lg:col-span-8 rounded-xl vl-surface grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-between space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold text-white">
                  {valueBreakdownCard.title}
                </h3>
                <p className="text-[11.5px] text-slate-400 mt-0.5">
                  Agreement values grouped by contract lifecycle status
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('contracts')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.07] px-3 py-1.5 text-[11px] font-medium text-slate-200 transition-colors cursor-pointer"
              >
                <FileSignature className="w-3.5 h-3.5 text-slate-400" />
                Open Contracts
              </button>
            </div>

            <div className="space-y-3.5">
              {valueBreakdownCard.bars.map((bar) => {
                const pct =
                  bar.amount > 0 ? Math.max(8, Math.round((bar.amount / maxBarAmount) * 100)) : 0;
                return (
                  <div key={bar.label} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 font-medium">{bar.label}</span>
                      <span className="font-semibold tabular-nums text-white">
                        ${bar.amount.toLocaleString('en-US')}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-white/[0.05] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: bar.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-slate-400">
              <span>Balanced milestones and dual e-signature tracking per contract.</span>
              <button
                type="button"
                onClick={() => onNavigate('timeline')}
                className="font-medium text-indigo-400 hover:text-indigo-300 cursor-pointer"
              >
                Inspect Milestones →
              </button>
            </div>
          </div>

          <div className="md:col-span-4 border-t md:border-t-0 md:border-l border-white/[0.07] p-5 sm:p-6 flex flex-col items-center justify-between text-center bg-[#0E1019]/75">
            <span className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300">
              Contract Pipeline
            </span>

            <div className="my-4 space-y-1">
              <div className="text-[26px] font-semibold text-white tracking-tight tabular-nums">
                {valueBreakdownCard.headlineValue}
              </div>
              <div className="text-xs text-slate-400">{valueBreakdownCard.subtitle}</div>
            </div>

            <div className="w-full rounded-lg vl-card p-3 text-left space-y-1">
              <div className="text-[10.5px] uppercase tracking-wider text-slate-500">
                {valueBreakdownCard.footerLabel}
              </div>
              <div className="text-xs font-medium text-emerald-400">
                {valueBreakdownCard.footerHighlight}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 4: Real Contracts/Engagements, Ideas (Client), Audit & Profile */}
      <div className="rounded-xl vl-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-[15px] font-semibold text-white">Workspace Activity</h3>
            <div className="inline-flex rounded-lg bg-[#0B0D14] p-1 border border-white/[0.07] text-[11px]">
              <button
                type="button"
                onClick={() => setBottomTab('contracts')}
                className={`rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                  bottomTab === 'contracts'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Contracts ({filteredContracts.length})
              </button>
              {role === 'CLIENT' && (
                <button
                  type="button"
                  onClick={() => setBottomTab('ideas')}
                  className={`rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                    bottomTab === 'ideas'
                      ? 'bg-white/[0.1] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Idea Sessions ({filteredIdeas.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => setBottomTab('audit')}
                className={`rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                  bottomTab === 'audit'
                    ? 'bg-white/[0.1] text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Audit &amp; Profile ({recentActivity.length})
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 text-[11px] text-[#8E93B4] hover:text-white transition cursor-pointer"
          >
            <span>Refresh Data</span>
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {bottomTab === 'contracts' ? (
          filteredContracts.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-8 text-center space-y-3">
              <FileSignature className="w-8 h-8 text-indigo-400 mx-auto" />
              <div className="space-y-1">
                <h4 className="text-sm font-semibold text-white">
                  {searchQuery
                    ? `No contracts match "${searchQuery}"`
                    : 'No Contracts Generated Yet'}
                </h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  {role === 'CLIENT'
                    ? 'Scope an idea in Idea Explain, invite a matched freelancer, and once accepted, draft a milestone-backed contract.'
                    : 'Accept a project invitation in Matched Jobs, align in project chat, and review the client’s contract here.'}
                </p>
              </div>
              {!searchQuery && (
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(role === 'CLIENT' ? 'idea-explain' : 'jobs')
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                >
                  {role === 'CLIENT' ? 'Go to Idea Explain' : 'Browse Matched Jobs'}
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-y border-white/[0.06] text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    <th className="py-3 pr-4">
                      <button
                        type="button"
                        onClick={() => setSortAsc((prev) => !prev)}
                        className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                      >
                        Contract / Project
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4">{counterpartyHeader}</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Signatures</th>
                    <th className="py-3 px-4">Timeline</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 pl-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05] text-[12.5px]">
                  {filteredContracts.map((row) => {
                    const badge = CONTRACT_STATUS_STYLE[row.status];
                    return (
                      <tr key={row.id} className="hover:bg-white/[0.025] transition-colors">
                        <td className="py-3.5 pr-4">
                          <div className="font-mono text-[11px] text-[#4CE4F7]">
                            {row.contractCode}
                          </div>
                          <div className="font-semibold text-white truncate max-w-[220px]">
                            {row.projectTitle}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            {row.counterpartyAvatarUrl ? (
                              <FreelancerAvatar
                                name={row.counterpartyName}
                                avatarUrl={row.counterpartyAvatarUrl}
                                fallbackSeed={row.id}
                                sizeClassName="h-8 w-8"
                              />
                            ) : (
                              <span className="h-8 w-8 rounded-full bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center text-[10px] font-bold text-white shrink-0">
                                {formatInitials(row.counterpartyName)}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="text-[#E6E8F6] font-medium truncate max-w-[160px]">
                                {row.counterpartyName}
                              </div>
                              <div className="text-[10.5px] text-[#8E93B4] truncate max-w-[160px]">
                                {row.counterpartySubtitle}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 ${
                                row.clientSignedAt ? 'text-[#55E392]' : 'text-[#8E93B4]'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />C
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 ${
                                row.freelancerSignedAt ? 'text-[#55E392]' : 'text-[#8E93B4]'
                              }`}
                            >
                              <CheckCircle2 className="w-3 h-3" />F
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-[#B6BBD6]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-[#00CFE8]" />
                            {row.estimatedTimeline} · {row.milestoneCount}ms
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold tabular-nums text-white">
                          {row.currency} {row.totalAmount.toLocaleString('en-US')}
                        </td>
                        <td className="py-3.5 pl-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {row.conversationId && onOpenChat && (
                              <button
                                type="button"
                                onClick={() => onOpenChat(row.conversationId!)}
                                title="Open project chat"
                                className="rounded-lg border border-[#3B4063] bg-[#1A1D30] hover:border-[#00CFE8] p-1.5 text-[#4CE4F7] transition cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onOpenContract
                                  ? onOpenContract(row.id)
                                  : onNavigate('contracts')
                              }
                              className="rounded-lg bg-[#7367F0]/20 border border-[#7367F0]/45 hover:bg-[#7367F0] px-2.5 py-1 text-[11px] font-semibold text-[#D3CEFF] hover:text-white transition cursor-pointer"
                            >
                              Open
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : bottomTab === 'ideas' && role === 'CLIENT' ? (
          filteredIdeas.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-8 text-center space-y-3">
              <Lightbulb className="w-8 h-8 text-sky-400 mx-auto" />
              <p className="text-xs text-slate-400">
                No Idea Explain sessions yet. Start scoping your first project brief.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('idea-explain')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
              >
                Open Idea Explain
              </button>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredIdeas.map((idea) => (
                <button
                  key={idea.id}
                  type="button"
                  onClick={() => onNavigate('idea-explain')}
                  className="text-left rounded-xl border border-white/[0.08] bg-[#0E1019] hover:border-indigo-500/40 p-4 space-y-2.5 transition cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-white truncate">{idea.title}</div>
                    <span className="rounded-md bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[10px] font-medium text-indigo-300 shrink-0">
                      {idea.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span>Clarity: {idea.clarityScore ?? 0}%</span>
                    <span>{idea.matchesCount} matches</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {idea.platforms.map((p) => (
                      <span
                        key={p}
                        className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[10px] text-slate-300"
                      >
                        {p === 'mobile_app' ? 'Mobile App' : 'Website'}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          )
        ) : (
          <div className="grid lg:grid-cols-2 gap-5 pt-2">
            <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <User className="w-4 h-4 text-indigo-400" />
                  Verified Profile Summary
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(role === 'FREELANCER' ? 'profile' : 'settings')}
                  className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 transition cursor-pointer"
                >
                  Manage →
                </button>
              </div>
              <div className="space-y-2 text-xs">
                {profileSummary.map((item) => (
                  <div
                    key={item.label}
                    className="flex justify-between gap-4 border-b border-white/[0.06] pb-1.5 last:border-b-0 last:pb-0"
                  >
                    <span className="text-slate-400">{item.label}</span>
                    <span className="text-slate-100 font-medium text-right">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Security &amp; Activity Audit Log
              </div>
              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {recentActivity.length > 0 ? (
                  recentActivity.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between gap-3 rounded-lg bg-[#131622] px-3 py-2 text-xs border border-white/[0.08]"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-white truncate">
                          {formatAuditLabel(entry.action)}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {entry.action} · {entry.entityType}
                        </div>
                      </div>
                      <span className="text-[10.5px] text-slate-400 shrink-0">
                        {new Date(entry.createdAt).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-400">No audit events recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
