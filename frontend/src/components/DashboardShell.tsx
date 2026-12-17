import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  ChevronRight,
  LayoutGrid,
  LogOut,
  MailCheck,
  Menu,
  Search,
  ShieldCheck,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../lib/api';
import type { FreelancerProfile } from '../types/auth';
import { FreelancerAvatar } from './FreelancerAvatar';

export interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  section: 'primary' | 'workspace' | 'reports' | 'misc';
  badge?: string | number;
  badgeTone?: 'purple' | 'red';
  hasChevron?: boolean;
  phaseBadge?: string;
}

export interface DashboardNotification {
  id: string;
  title: string;
  description: string;
  tone?: 'purple' | 'teal' | 'amber' | 'green';
  navTarget?: string;
}

interface DashboardShellProps {
  roleLabel: string;
  workspaceSectionLabel: string;
  navItems: NavItem[];
  activeNav: string;
  onSelectNav: (id: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  notifications?: DashboardNotification[];
  children: ReactNode;
}

const NOTIF_TONE_DOT: Record<NonNullable<DashboardNotification['tone']>, string> = {
  purple: 'bg-[#7367F0]',
  teal: 'bg-[#00CFE8]',
  amber: 'bg-[#FF9F43]',
  green: 'bg-[#28C76F]',
};

export function DashboardShell({
  roleLabel,
  workspaceSectionLabel,
  navItems,
  activeNav,
  onSelectNav,
  searchQuery,
  onSearchChange,
  notifications = [],
  children,
}: DashboardShellProps) {
  const { user, profile, logout } = useAuth();
  const freelancerAvatarUrl =
    user?.primaryRole === 'FREELANCER'
      ? (profile as FreelancerProfile | null)?.avatarUrl
      : null;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const notifContainerRef = useRef<HTMLDivElement>(null);
  const [showNotifications, setShowNotifications] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dismissVerifyBanner, setDismissVerifyBanner] = useState(false);
  const [resendingVerify, setResendingVerify] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);
  const [verifyPreviewUrl, setVerifyPreviewUrl] = useState<string | null>(null);

  async function handleResendVerification() {
    setResendingVerify(true);
    setVerifyNotice(null);
    setVerifyPreviewUrl(null);
    try {
      const res = await apiRequest<{ sent: boolean; alreadyVerified?: boolean; previewUrl?: string }>(
        '/auth/resend-verification',
        { method: 'POST' },
      );
      if (res.alreadyVerified) {
        setVerifyNotice('Your email is already verified.');
      } else {
        setVerifyNotice('Verification email sent! Check your inbox.');
        if (res.previewUrl) setVerifyPreviewUrl(res.previewUrl);
      }
    } catch (err) {
      setVerifyNotice(err instanceof Error ? err.message : 'Could not send verification email');
    } finally {
      setResendingVerify(false);
    }
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setShowNotifications(false);
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    if (!showNotifications) return;
    function handleClickOutside(e: MouseEvent) {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(e.target as Node)
      ) {
        setShowNotifications(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showNotifications]);

  const primaryItems = navItems.filter((i) => i.section === 'primary');
  const workspaceItems = navItems.filter((i) => i.section === 'workspace');
  const reportItems = navItems.filter((i) => i.section === 'reports');
  const miscItems = navItems.filter((i) => i.section === 'misc');

  const initials = (user?.fullName || 'VL')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');

  const activeNavItem = navItems.find((i) => i.id === activeNav);

  function handleNavClick(id: string) {
    onSelectNav(id);
    setMobileMenuOpen(false);
  }

  function renderNavButton(item: NavItem) {
    const Icon = item.icon;
    const active = item.id === activeNav;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNavClick(item.id)}
        className={`group relative w-full flex items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors cursor-pointer ${
          active
            ? 'bg-white/[0.08] text-white font-medium'
            : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100 font-normal'
        }`}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-indigo-500"
          />
        )}
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 transition-colors ${
              active ? 'text-indigo-400' : 'text-slate-500 group-hover:text-slate-300'
            }`}
          />
          <span className="truncate">{item.label}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {item.badge !== undefined && (
            <span
              className={`min-w-[18px] h-[18px] px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-semibold tabular-nums ${
                item.badgeTone === 'red'
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                  : 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/30'
              }`}
            >
              {item.badge}
            </span>
          )}
          {item.hasChevron && !active && (
            <ChevronRight className="w-3.5 h-3.5 text-slate-600 opacity-0 group-hover:opacity-100 transition-opacity" />
          )}
        </span>
      </button>
    );
  }

  const sidebarContent = (
    <>
      {/* VerifyLog Brand */}
      <div className="h-14 px-4 shrink-0 flex items-center justify-between border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center gap-2.5 cursor-pointer"
        >
          <div className="h-7 w-7 rounded-lg bg-indigo-600 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-white">VerifyLog</span>
        </button>
        <span className="rounded-md bg-white/[0.04] border border-white/[0.08] px-2 py-0.5 text-[10px] font-medium text-slate-300">
          {roleLabel}
        </span>
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-3 py-3.5 space-y-5">
        <div className="space-y-0.5">{primaryItems.map(renderNavButton)}</div>

        {workspaceItems.length > 0 && (
          <div>
            <div className="px-3 pb-1.5 text-[10.5px] font-medium uppercase tracking-wider text-slate-500">
              {workspaceSectionLabel}
            </div>
            <div className="space-y-0.5">{workspaceItems.map(renderNavButton)}</div>
          </div>
        )}

        {reportItems.length > 0 && (
          <div>
            <div className="px-3 pb-1.5 text-[10.5px] font-medium uppercase tracking-wider text-slate-500">
              Tracking &amp; Account
            </div>
            <div className="space-y-0.5">{reportItems.map(renderNavButton)}</div>
          </div>
        )}

        {miscItems.length > 0 && (
          <div>
            <div className="px-3 pb-1.5 text-[10.5px] font-medium uppercase tracking-wider text-slate-500">
              Workspace
            </div>
            <div className="space-y-0.5">{miscItems.map(renderNavButton)}</div>
          </div>
        )}
      </div>

      {/* Bottom User Card + Logout */}
      <div className="p-3 shrink-0 border-t border-white/[0.06] space-y-1.5 bg-[#0B0D14]">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
          {freelancerAvatarUrl ? (
            <FreelancerAvatar
              name={user?.fullName || 'VL'}
              avatarUrl={freelancerAvatarUrl}
              fallbackSeed={user?.id || 'verifylog'}
              sizeClassName="h-7 w-7"
            />
          ) : (
            <div className="h-7 w-7 rounded-full bg-indigo-600/80 border border-indigo-400/30 flex items-center justify-center text-[10.5px] font-semibold text-white shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-slate-100 truncate">{user?.fullName}</div>
            <div className="text-[10.5px] text-slate-500 truncate">{user?.email}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-[12.5px] font-medium text-slate-400 hover:bg-white/[0.04] hover:text-rose-300 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="vl-dark-theme h-screen overflow-hidden bg-[#0B0D14] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 h-screen shrink-0 bg-[#0D1018] border-r border-white/[0.06] flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[#0D1018] border-r border-white/[0.08] flex flex-col shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3.5 p-1.5 rounded-lg text-slate-400 hover:text-white md:hidden"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-[#0B0D14]">
        {/* Top Utility Bar */}
        <header className="h-14 shrink-0 px-4 sm:px-6 lg:px-8 bg-[#0D1018]/90 backdrop-blur-md border-b border-white/[0.06] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.06] hover:text-white cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2 flex-1 max-w-sm rounded-lg border border-white/[0.08] bg-[#131622] px-2.5 py-1.5 focus-within:border-indigo-500/70 transition-colors">
              <Search className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search projects, contracts, talent..."
                className="w-full bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="text-[10px] font-medium text-slate-400 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              ) : (
                <kbd className="hidden sm:inline-flex items-center rounded border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 text-[9.5px] font-medium text-slate-500">
                  Ctrl+/
                </kbd>
              )}
            </div>

            {activeNavItem && activeNav !== 'dashboard' && (
              <div className="hidden lg:flex items-center gap-1.5 text-xs text-slate-400">
                <span className="text-slate-600">/</span>
                <span className="font-medium text-slate-200">{activeNavItem.label}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              title="Dashboard Overview"
              onClick={() => handleNavClick('dashboard')}
              className={`p-1.5 rounded-lg border transition cursor-pointer ${
                activeNav === 'dashboard'
                  ? 'border-white/[0.1] bg-white/[0.06] text-white'
                  : 'border-transparent text-slate-400 hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            <div className="relative" ref={notifContainerRef}>
              <button
                type="button"
                title="Notifications"
                onClick={() => setShowNotifications((prev) => !prev)}
                className="relative p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.05] hover:text-white transition cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-rose-500 text-[10px] font-semibold text-white flex items-center justify-center tabular-nums">
                    {notifications.length}
                  </span>
                )}
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 rounded-xl border border-white/[0.1] bg-[#131622] p-3 shadow-2xl z-30 text-xs space-y-2.5">
                  <div className="flex items-center justify-between px-1">
                    <span className="font-semibold text-white">Notifications</span>
                    <span className="text-[11px] text-slate-400">
                      {notifications.length > 0
                        ? `${notifications.length} pending`
                        : 'Up to date'}
                    </span>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="rounded-lg bg-[#0D1018] border border-white/[0.06] p-3 text-slate-400">
                      No pending items. Signed in as{' '}
                      <span className="text-slate-200 font-medium">{user?.fullName}</span>.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-72 overflow-y-auto">
                      {notifications.map((notif) => (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            if (notif.navTarget) {
                              handleNavClick(notif.navTarget);
                            }
                            setShowNotifications(false);
                          }}
                          className="w-full text-left rounded-lg bg-[#0D1018] hover:bg-white/[0.05] border border-white/[0.06] p-2.5 transition space-y-1 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 font-medium text-slate-100">
                            <span
                              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                                NOTIF_TONE_DOT[notif.tone ?? 'purple']
                              }`}
                            />
                            <span className="truncate">{notif.title}</span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-snug">
                            {notif.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* User Avatar */}
            <div
              className="relative flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-lg border border-white/[0.07] bg-white/[0.02]"
              title={user?.email}
            >
              <div className="relative h-6 w-6">
                {freelancerAvatarUrl ? (
                  <FreelancerAvatar
                    name={user?.fullName || 'VL'}
                    avatarUrl={freelancerAvatarUrl}
                    fallbackSeed={user?.id || 'verifylog'}
                    sizeClassName="h-6 w-6"
                  />
                ) : (
                  <div className="h-6 w-6 rounded-full bg-indigo-600 flex items-center justify-center text-[10px] font-semibold text-white">
                    {initials}
                  </div>
                )}
              </div>
              <span className="hidden sm:block max-w-[110px] truncate text-xs font-medium text-slate-200">
                {user?.fullName}
              </span>
            </div>
          </div>
        </header>

        {/* Email verification notice */}
        {user && user.emailVerified === false && !dismissVerifyBanner && (
          <div className="px-4 sm:px-6 lg:px-7 py-2 border-b border-amber-500/25 bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
            <div className="flex flex-wrap items-center gap-2">
              <MailCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>
                Verify your email address (<strong>{user.email}</strong>) for account recovery and verified trust badges.
              </span>
              {verifyNotice && <span className="text-emerald-300 font-medium">{verifyNotice}</span>}
              {verifyPreviewUrl && (
                <a
                  href={verifyPreviewUrl}
                  className="font-semibold text-indigo-300 underline"
                >
                  Open Dev Verify Link
                </a>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={resendingVerify}
                onClick={() => void handleResendVerification()}
                className="rounded-lg border border-amber-400/40 bg-amber-400/15 hover:bg-amber-400/25 disabled:opacity-50 px-2.5 py-1 text-[11px] font-semibold text-amber-100 cursor-pointer"
              >
                {resendingVerify ? 'Sending...' : 'Resend Link'}
              </button>
              <button
                type="button"
                onClick={() => setDismissVerifyBanner(true)}
                className="text-amber-300/80 hover:text-white cursor-pointer"
                aria-label="Dismiss verification banner"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Dashboard Workspace */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 overflow-y-auto">
          <div key={activeNav} className="mx-auto max-w-[1380px] vl-fade-in">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
