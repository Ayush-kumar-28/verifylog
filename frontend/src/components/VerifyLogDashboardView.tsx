import { useState } from 'react';
import {
  ArrowUpDown,
  ChevronDown,
  FileText,
  FolderKanban,
  RefreshCw,
  ShieldCheck,
  User,
  Users,
} from 'lucide-react';
import type { AuditActivity } from '../types/auth';

export interface QuickStatItem {
  label: string;
  value: string | number;
  tone: 'purple' | 'teal' | 'red' | 'green';
}

export interface ProjectRow {
  id: string;
  counterparty: string;
  initials: string;
  avatarGradient: string;
  status: 'VERIFIED' | 'SENT' | 'IN PROGRESS';
  submissionDate: string;
  orderedOn: string;
  amount: string;
}

interface VerifyLogDashboardViewProps {
  userName: string;
  role: 'CLIENT' | 'FREELANCER';
  monthlyLabel: string;
  monthlyValue: string;
  ctaLabel: string;
  onCtaClick: () => void;
  quickStats: QuickStatItem[];
  counterpartyHeader: string;
  projects: ProjectRow[];
  recentActivity: AuditActivity[];
  profileSummary: { label: string; value: string }[];
  searchQuery: string;
  onRefresh: () => void;
}

const REVENUE_DATA: Record<
  '2026' | '2025',
  {
    total: string;
    budget: string;
    onTrackText: string;
    months: { label: string; earning: number; expense: number }[];
  }
> = {
  '2026': {
    total: '$25,825',
    budget: '56,800',
    onTrackText: '90% On Track',
    months: [
      { label: 'Jan', earning: 265, expense: 145 },
      { label: 'Feb', earning: 215, expense: 165 },
      { label: 'Mar', earning: 175, expense: 185 },
      { label: 'Apr', earning: 195, expense: 155 },
      { label: 'May', earning: 245, expense: 105 },
      { label: 'Jun', earning: 285, expense: 68 },
      { label: 'Jul', earning: 245, expense: 105 },
      { label: 'Aug', earning: 265, expense: 95 },
      { label: 'Sep', earning: 145, expense: 185 },
    ],
  },
  '2025': {
    total: '$21,490',
    budget: '48,000',
    onTrackText: '86% On Track',
    months: [
      { label: 'Jan', earning: 210, expense: 130 },
      { label: 'Feb', earning: 190, expense: 140 },
      { label: 'Mar', earning: 230, expense: 120 },
      { label: 'Apr', earning: 205, expense: 150 },
      { label: 'May', earning: 255, expense: 95 },
      { label: 'Jun', earning: 240, expense: 110 },
      { label: 'Jul', earning: 225, expense: 100 },
      { label: 'Aug', earning: 250, expense: 85 },
      { label: 'Sep', earning: 195, expense: 135 },
    ],
  },
};

const TONE_RING: Record<QuickStatItem['tone'], string> = {
  purple: 'bg-[#7367F0]/15 text-[#7367F0] border-[#7367F0]/35',
  teal: 'bg-[#00CFE8]/15 text-[#00CFE8] border-[#00CFE8]/35',
  red: 'bg-[#EA5455]/15 text-[#EA5455] border-[#EA5455]/35',
  green: 'bg-[#28C76F]/15 text-[#28C76F] border-[#28C76F]/35',
};

const STATUS_CLASS: Record<ProjectRow['status'], string> = {
  VERIFIED: 'text-[#28C76F]',
  SENT: 'text-[#28C76F]',
  'IN PROGRESS': 'text-[#00CFE8]',
};

function QuickStatIcon({ tone }: { tone: QuickStatItem['tone'] }) {
  if (tone === 'purple') return <User className="w-4 h-4" />;
  if (tone === 'teal') return <FileText className="w-4 h-4" />;
  if (tone === 'red') return <Users className="w-4 h-4" />;
  return <ShieldCheck className="w-4 h-4" />;
}

export function VerifyLogDashboardView({
  userName,
  role,
  monthlyLabel,
  monthlyValue,
  ctaLabel,
  onCtaClick,
  quickStats,
  counterpartyHeader,
  projects,
  recentActivity,
  profileSummary,
  searchQuery,
  onRefresh,
}: VerifyLogDashboardViewProps) {
  const [selectedYear, setSelectedYear] = useState<'2026' | '2025'>('2026');
  const [showYearMenu, setShowYearMenu] = useState(false);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);
  const [bottomTab, setBottomTab] = useState<'projects' | 'audit'>('projects');
  const [sortAsc, setSortAsc] = useState(true);

  const firstName = userName.trim().split(/\s+/)[0] || 'Member';
  const revenue = REVENUE_DATA[selectedYear];

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredProjects = projects
    .filter(
      (p) =>
        !normalizedQuery ||
        p.id.toLowerCase().includes(normalizedQuery) ||
        p.counterparty.toLowerCase().includes(normalizedQuery) ||
        p.status.toLowerCase().includes(normalizedQuery),
    )
    .sort((a, b) =>
      sortAsc ? a.id.localeCompare(b.id) : b.id.localeCompare(a.id),
    );

  return (
    <div className="space-y-5">
      {/* Row 1: Welcome Card + Quick Stats */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Welcome Greeting Card */}
        <div className="lg:col-span-5 relative overflow-hidden rounded-2xl bg-[#25283E] border border-[#323652] p-5 sm:p-6 flex items-center justify-between shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
          <div className="relative z-10 space-y-2 max-w-[62%]">
            <h2 className="text-[18px] font-semibold text-white tracking-tight">
              Hello {firstName}! <span aria-hidden="true">🎉</span>
            </h2>
            <p className="text-xs text-[#8E93B4]">{monthlyLabel}</p>
            <div className="text-[28px] font-bold text-[#7367F0] leading-tight pt-0.5">
              {monthlyValue}
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={onCtaClick}
                className="rounded-lg bg-[#7367F0] hover:bg-[#6256E3] px-4 py-2 text-xs font-semibold text-white shadow-[0_6px_18px_rgba(115,103,240,0.35)] transition cursor-pointer"
              >
                {ctaLabel}
              </button>
            </div>
          </div>

          {/* Stylized 3D-inspired Character Illustration */}
          <div className="relative shrink-0 self-end -mb-6 -mr-2 w-32 h-36 flex items-end justify-center">
            <svg viewBox="0 0 130 145" className="w-full h-full drop-shadow-xl">
              <defs>
                <linearGradient id="vlShirt" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#867BF8" />
                  <stop offset="100%" stopColor="#5D4FE0" />
                </linearGradient>
                <linearGradient id="vlSkin" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F6C5A8" />
                  <stop offset="100%" stopColor="#E19F7E" />
                </linearGradient>
              </defs>
              {/* Soft glow behind figure */}
              <circle cx="66" cy="70" r="46" fill="#7367F0" opacity="0.14" />
              {/* Shoulders / Shirt */}
              <path
                d="M28 145 C28 106, 42 94, 65 94 C88 94, 102 106, 102 145 Z"
                fill="url(#vlShirt)"
              />
              {/* Thumbs-up arm */}
              <path
                d="M92 108 C105 106, 114 97, 112 87 C110 81, 103 82, 102 89 L99 95 L88 99 Z"
                fill="url(#vlSkin)"
              />
              <rect x="104" y="77" width="6" height="12" rx="3" fill="url(#vlSkin)" />
              {/* Neck */}
              <rect x="57" y="78" width="16" height="18" rx="7" fill="url(#vlSkin)" />
              {/* Head */}
              <ellipse cx="65" cy="57" rx="22" ry="24" fill="url(#vlSkin)" />
              {/* Hair */}
              <path
                d="M42 54 C41 34, 54 24, 68 25 C82 26, 90 38, 88 54 C84 44, 75 40, 64 41 C54 42, 47 46, 42 54 Z"
                fill="#1F2235"
              />
              {/* Eyes & Smile */}
              <circle cx="57" cy="57" r="2.2" fill="#1F2235" />
              <circle cx="73" cy="57" r="2.2" fill="#1F2235" />
              <path
                d="M59 67 Q65 72 71 67"
                stroke="#A55E4B"
                strokeWidth="2.2"
                strokeLinecap="round"
                fill="none"
              />
            </svg>
          </div>
        </div>

        {/* Quick Stats Card */}
        <div className="lg:col-span-7 rounded-2xl bg-[#25283E] border border-[#323652] p-5 sm:p-6 flex flex-col justify-between shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-[16px] font-semibold text-white">Quick Stats</h3>
            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 text-[11px] text-[#7E84A6] hover:text-white transition cursor-pointer"
            >
              <span>Updated just now</span>
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4">
            {quickStats.map((stat) => (
              <div key={stat.label} className="space-y-2.5">
                <div className="text-[11.5px] font-medium text-[#8E93B4]">
                  {stat.label}
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`h-10 w-10 rounded-full border flex items-center justify-center shrink-0 ${TONE_RING[stat.tone]}`}
                  >
                    <QuickStatIcon tone={stat.tone} />
                  </span>
                  <span className="text-[20px] font-bold text-white tracking-tight">
                    {stat.value}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 2: Project Overview + Billing/Revenue Mini Cards (Left) & Revenue Report (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left 4 columns */}
        <div className="lg:col-span-4 space-y-5">
          {/* Project Overview Card */}
          <div className="rounded-2xl bg-[#25283E] border border-[#323652] p-5 flex items-center justify-between gap-4 shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
            <div className="space-y-3">
              <h3 className="text-[15px] font-semibold text-white">Project Overview</h3>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-[#8E93B4]">Project A : </span>
                  <span className="font-medium text-[#28C76F]">On Track</span>
                </div>
                <div>
                  <span className="text-[#8E93B4]">Project B : </span>
                  <span className="font-medium text-[#B8BCD6]">At Risk</span>
                </div>
                <div>
                  <span className="text-[#8E93B4]">Project C : </span>
                  <span className="font-medium text-[#EA5455]">Delayed</span>
                </div>
              </div>
            </div>

            {/* Segmented SVG Donut */}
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
                {/* Green segment */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#28C76F"
                  strokeWidth="12"
                  strokeDasharray="105 239"
                  strokeDashoffset="0"
                />
                {/* Warm cream segment */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#FBD3A8"
                  strokeWidth="12"
                  strokeDasharray="62 239"
                  strokeDashoffset="-105"
                />
                {/* Coral red segment */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#EA5455"
                  strokeWidth="12"
                  strokeDasharray="42 239"
                  strokeDashoffset="-167"
                />
                {/* Indigo segment */}
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke="#7367F0"
                  strokeWidth="12"
                  strokeDasharray="30 239"
                  strokeDashoffset="-209"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[18px] font-bold text-white leading-none">
                  184
                </span>
                <span className="text-[10px] text-[#8E93B4] mt-1">Total</span>
              </div>
            </div>
          </div>

          {/* 2 Mini Cards: Billing Status & Total Revenue */}
          <div className="grid grid-cols-2 gap-4">
            {/* Billing Status Semi-Gauge */}
            <div className="rounded-2xl bg-[#25283E] border border-[#323652] p-4 flex flex-col justify-between shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
              <div>
                <h4 className="text-[14px] font-semibold text-white">Billing Status</h4>
                <p className="text-[11px] text-[#8E93B4] mt-0.5">
                  {role === 'CLIENT' ? 'Paid Invoice' : 'Verified Payout'}
                </p>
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
                  <path
                    d="M 14 60 A 46 46 0 0 1 94 28"
                    fill="none"
                    stroke="#28C76F"
                    strokeWidth="9"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="text-[17px] font-bold text-white -mt-6">78%</span>
              </div>

              <p className="text-[11px] text-[#8E93B4] leading-snug">
                $200k verified escrow balance
              </p>
            </div>

            {/* Total Revenue Sparkline */}
            <div className="rounded-2xl bg-[#25283E] border border-[#323652] p-4 flex flex-col justify-between shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
              <div>
                <h4 className="text-[14px] font-semibold text-white">Total Volume</h4>
                <p className="text-[11px] text-[#8E93B4] mt-0.5">This Quarter</p>
              </div>

              <div className="my-2">
                <svg viewBox="0 0 130 58" className="w-full h-14 overflow-visible">
                  <polyline
                    fill="none"
                    stroke="#00CFE8"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points="6,48 28,36 48,40 72,22 94,30 120,10"
                  />
                  <circle cx="28" cy="36" r="2.8" fill="#00CFE8" />
                  <circle cx="72" cy="22" r="2.8" fill="#00CFE8" />
                  <circle
                    cx="120"
                    cy="10"
                    r="3.8"
                    fill="#25283E"
                    stroke="#00CFE8"
                    strokeWidth="2.5"
                  />
                </svg>
              </div>

              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[17px] font-bold text-white">$ 2.5m</span>
                <span className="text-[11px] font-semibold text-[#28C76F]">+8.24%</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right 8 columns: Revenue Report */}
        <div className="lg:col-span-8 rounded-2xl bg-[#25283E] border border-[#323652] grid grid-cols-1 md:grid-cols-12 shadow-[0_10px_30px_rgba(12,14,28,0.28)] overflow-hidden">
          {/* Diverging Bar Chart Panel */}
          <div className="md:col-span-8 p-5 sm:p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-[15px] font-semibold text-white">Revenue Report</h3>
              <div className="flex items-center gap-4 text-xs text-[#A2A6C3]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#7367F0]" />
                  Earning
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF9F43]" />
                  Expense
                </span>
              </div>
            </div>

            <div className="mt-6 flex items-stretch gap-3">
              {/* Y Axis Labels */}
              <div className="flex flex-col justify-between text-[10px] text-[#7E84A6] py-1 text-right w-7 shrink-0 h-[215px]">
                <span>300</span>
                <span>200</span>
                <span>100</span>
                <span>0</span>
                <span>-100</span>
                <span>-200</span>
              </div>

              {/* Diverging Bars */}
              <div className="flex-1 grid grid-cols-9 gap-2 items-center h-[215px]">
                {revenue.months.map((m) => {
                  const posPct = Math.min(100, (m.earning / 300) * 100);
                  const negPct = Math.min(100, (m.expense / 200) * 100);
                  const isHovered = hoveredMonth === m.label;
                  return (
                    <div
                      key={m.label}
                      onMouseEnter={() => setHoveredMonth(m.label)}
                      onMouseLeave={() => setHoveredMonth(null)}
                      className="relative flex flex-col items-center h-full justify-center group"
                    >
                      {isHovered && (
                        <div className="absolute -top-8 z-20 whitespace-nowrap rounded-md bg-[#161827] border border-[#3B4063] px-2 py-1 text-[10px] text-white shadow-lg">
                          +{m.earning} / -{m.expense}
                        </div>
                      )}
                      {/* Positive upper half (60% of chart height) */}
                      <div className="h-[58%] w-full flex items-end justify-center pb-1">
                        <div
                          className="w-2 rounded-full bg-[#7367F0] group-hover:bg-[#8B80FF] transition-all"
                          style={{ height: `${posPct}%` }}
                        />
                      </div>
                      {/* Negative lower half (42% of chart height) */}
                      <div className="h-[42%] w-full flex items-start justify-center pt-1">
                        <div
                          className="w-2 rounded-full bg-[#FF9F43] group-hover:bg-[#FFB26B] transition-all"
                          style={{ height: `${negPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* X-axis month labels */}
            <div className="mt-2 pl-10 grid grid-cols-9 gap-2 text-center text-[10px] text-[#7E84A6]">
              {revenue.months.map((m) => (
                <span key={m.label}>{m.label}</span>
              ))}
            </div>
          </div>

          {/* Right Budget vs Actuals Sub-Panel */}
          <div className="md:col-span-4 border-t md:border-t-0 md:border-l border-[#323652] p-5 sm:p-6 flex flex-col items-center justify-between text-center">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowYearMenu((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#474D70] bg-[#2B2F4A] px-3 py-1 text-xs font-medium text-[#A9AEE0] hover:text-white transition cursor-pointer"
              >
                {selectedYear}
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              {showYearMenu && (
                <div className="absolute left-1/2 -translate-x-1/2 mt-1 w-20 rounded-lg border border-[#3B4063] bg-[#1E2136] p-1 shadow-xl z-20">
                  {(['2026', '2025'] as const).map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => {
                        setSelectedYear(yr);
                        setShowYearMenu(false);
                      }}
                      className="w-full rounded px-2 py-1 text-xs text-[#C7CBE6] hover:bg-[#7367F0] hover:text-white"
                    >
                      {yr}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="my-3">
              <div className="text-[24px] font-bold text-white tracking-tight">
                {revenue.total}
              </div>
              <div className="text-xs text-[#8E93B4] mt-1">
                Budget: {revenue.budget}
              </div>
            </div>

            {/* Dual Wave Comparison Sparkline */}
            <svg viewBox="0 0 180 65" className="w-full max-w-[180px] h-16">
              <path
                d="M 5 52 Q 25 18, 42 42 T 78 32 T 112 24 T 145 45 T 175 18"
                fill="none"
                stroke="#4F5475"
                strokeWidth="1.6"
                strokeDasharray="3 4"
              />
              <path
                d="M 5 46 Q 24 22, 42 40 T 78 24 T 112 42 T 145 20 T 175 26"
                fill="none"
                stroke="#7367F0"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>

            <div className="text-[11px] text-[#8E93B4] leading-relaxed">
              <div>Project Budget vs. Actuals:</div>
              <div className="font-semibold text-[#C7CBE6]">{revenue.onTrackText}</div>
            </div>
          </div>
        </div>
      </div>

      {/* Row 3: Project Status Table & Live VerifyLog Audit Log Tab */}
      <div className="rounded-2xl bg-[#25283E] border border-[#323652] p-5 sm:p-6 shadow-[0_10px_30px_rgba(12,14,28,0.28)]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4">
          <div className="flex items-center gap-3">
            <h3 className="text-[15px] font-semibold text-white">Project Status</h3>
            <div className="inline-flex rounded-lg bg-[#1D2034] p-0.5 border border-[#323652] text-[11px]">
              <button
                type="button"
                onClick={() => setBottomTab('projects')}
                className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  bottomTab === 'projects'
                    ? 'bg-[#7367F0] text-white'
                    : 'text-[#8E93B4] hover:text-white'
                }`}
              >
                Projects
              </button>
              <button
                type="button"
                onClick={() => setBottomTab('audit')}
                className={`rounded-md px-2.5 py-1 font-medium transition cursor-pointer ${
                  bottomTab === 'audit'
                    ? 'bg-[#7367F0] text-white'
                    : 'text-[#8E93B4] hover:text-white'
                }`}
              >
                VerifyLog Audit & Profile ({recentActivity.length})
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 text-[11px] text-[#7E84A6] hover:text-white transition cursor-pointer"
          >
            <span>Updated 1 hour ago</span>
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {bottomTab === 'projects' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-y border-[#323652] text-[11px] font-semibold uppercase tracking-wider text-[#8E93B4]">
                  <th className="py-3 pr-4">
                    <button
                      type="button"
                      onClick={() => setSortAsc((prev) => !prev)}
                      className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                    >
                      Project ID
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3 px-4">{counterpartyHeader}</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Submission Date</th>
                  <th className="py-3 px-4">Ordered On</th>
                  <th className="py-3 pl-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2E324C] text-[13px]">
                {filteredProjects.map((row) => (
                  <tr key={`${row.id}-${row.counterparty}`} className="hover:bg-[#2A2E47]/60">
                    <td className="py-3.5 pr-4 font-semibold text-[#7367F0]">{row.id}</td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-7 w-7 rounded-full bg-gradient-to-br ${row.avatarGradient} flex items-center justify-center text-[10px] font-bold text-white shrink-0`}
                        >
                          {row.initials}
                        </span>
                        <span className="text-[#E6E8F6] font-medium">{row.counterparty}</span>
                      </div>
                    </td>
                    <td className={`py-3.5 px-4 text-xs font-semibold ${STATUS_CLASS[row.status]}`}>
                      {row.status}
                    </td>
                    <td className="py-3.5 px-4 text-[#B6BBD6]">{row.submissionDate}</td>
                    <td className="py-3.5 px-4 text-[#B6BBD6]">{row.orderedOn}</td>
                    <td className="py-3.5 pl-4 text-right font-semibold text-[#E6E8F6]">
                      {row.amount}
                    </td>
                  </tr>
                ))}
                {filteredProjects.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-xs text-[#8E93B4]">
                      {searchQuery ? `No projects match "${searchQuery}".` : 'No projects yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid lg:grid-cols-2 gap-5 pt-2">
            <div className="rounded-xl border border-[#323652] bg-[#1E2136] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <FolderKanban className="w-4 h-4 text-[#7367F0]" />
                VerifyLog Profile Summary
              </div>
              <div className="space-y-1.5 text-xs">
                {profileSummary.map((item) => (
                  <div key={item.label} className="flex justify-between gap-4">
                    <span className="text-[#8E93B4]">{item.label}</span>
                    <span className="text-[#E6E8F6] font-medium text-right">{item.value}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#323652] bg-[#1E2136] p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <ShieldCheck className="w-4 h-4 text-[#28C76F]" />
                Recent Security & Audit Log
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {recentActivity.length > 0 ? (
                  recentActivity.map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-center justify-between rounded-lg bg-[#25283E] px-3 py-2 text-xs border border-[#323652]"
                    >
                      <span className="font-mono text-[#A9AEE0]">{entry.action}</span>
                      <span className="text-[#7E84A6]">
                        {new Date(entry.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-[#8E93B4]">No recent audit events recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
