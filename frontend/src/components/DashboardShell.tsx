import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  ChevronRight,
  LayoutGrid,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Sparkles,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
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
        className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] transition-all cursor-pointer ${
          active
            ? 'bg-gradient-to-r from-[#7367F0] to-[#5E72E4] text-white font-semibold shadow-[0_8px_20px_rgba(115,103,240,0.35)]'
            : 'text-[#A6ABD0] hover:bg-[#2B2F4A]/80 hover:text-white font-medium'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#8E93B4]'}`} />
          <span className="truncate">{item.label}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {item.badge !== undefined && (
            <span
              className={`min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-bold text-white ${
                item.badgeTone === 'red' ? 'bg-[#EA5455]' : 'bg-[#7367F0]'
              }`}
            >
              {item.badge}
            </span>
          )}
          {item.hasChevron && !active && (
            <ChevronRight className="w-3.5 h-3.5 text-[#6E7394]" />
          )}
        </span>
      </button>
    );
  }

  const sidebarContent = (
    <>
      {/* VerifyLog Brand */}
      <div className="h-16 px-5 shrink-0 flex items-center justify-between border-b border-[#2D314B]">
        <button
          type="button"
          onClick={() => handleNavClick('dashboard')}
          className="flex items-center gap-2.5 cursor-pointer"
        >
          <div className="h-8 w-8 rounded-xl bg-gradient-to-br from-[#7367F0] via-[#5E72E4] to-[#00CFE8] flex items-center justify-center shadow-[0_4px_14px_rgba(115,103,240,0.45)]">
            <ShieldCheck className="w-4 h-4 text-white" />
          </div>
          <span className="text-[17px] font-bold tracking-wide text-white">VerifyLog</span>
        </button>
        <span className="rounded-md bg-[#2E324C] border border-[#3E4468] px-2 py-0.5 text-[10px] font-semibold text-[#C2C7F0]">
          {roleLabel}
        </span>
      </div>

      {/* Navigation Groups */}
      <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-5">
        <div className="space-y-1">{primaryItems.map(renderNavButton)}</div>

        {workspaceItems.length > 0 && (
          <div>
            <div className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#6F7495]">
              {workspaceSectionLabel}
            </div>
            <div className="space-y-1">{workspaceItems.map(renderNavButton)}</div>
          </div>
        )}

        {reportItems.length > 0 && (
          <div>
            <div className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#6F7495]">
              Tracking &amp; Account
            </div>
            <div className="space-y-1">{reportItems.map(renderNavButton)}</div>
          </div>
        )}

        {miscItems.length > 0 && (
          <div>
            <div className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-wider text-[#6F7495]">
              Workspace
            </div>
            <div className="space-y-1">{miscItems.map(renderNavButton)}</div>
          </div>
        )}
      </div>

      {/* Bottom User Card + Logout */}
      <div className="p-3.5 shrink-0 border-t border-[#2D314B] space-y-2.5 bg-[#1F2235]/60">
        <div className="flex items-center gap-2.5 px-2 py-1">
          {freelancerAvatarUrl ? (
            <FreelancerAvatar
              name={user?.fullName || 'VL'}
              avatarUrl={freelancerAvatarUrl}
              fallbackSeed={user?.id || 'verifylog'}
              sizeClassName="h-8 w-8"
            />
          ) : (
            <div className="h-8 w-8 rounded-full bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center text-[11px] font-bold text-white shrink-0">
              {initials}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-white truncate">{user?.fullName}</div>
            <div className="text-[10.5px] text-[#8E93B4] truncate">{user?.email}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="w-full flex items-center gap-3 rounded-xl px-3.5 py-2 text-[12.5px] font-medium text-[#A2A6C3] hover:bg-[#EA5455]/15 hover:text-[#FCA5A5] transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>
    </>
  );

  return (
    <div className="h-screen overflow-hidden bg-[#171928] text-[#E6E8F6] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex w-60 lg:w-64 h-screen shrink-0 bg-[#212438] border-r border-[#2F3350] flex-col">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] h-full bg-[#212438] border-r border-[#2F3350] flex flex-col shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 p-1.5 rounded-lg text-[#A2A6C3] hover:text-white md:hidden"
            >
              <X className="w-4 h-4" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-[radial-gradient(ellipse_at_top_right,_rgba(115,103,240,0.08),_transparent_45%),radial-gradient(ellipse_at_bottom_left,_rgba(0,207,232,0.05),_transparent_45%),#191B2C]">
        {/* Top Utility Bar */}
        <header className="h-16 shrink-0 px-4 sm:px-6 lg:px-7 bg-[#212438]/85 backdrop-blur-md border-b border-[#2F3350] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="md:hidden p-2 rounded-lg text-[#A2A6C3] hover:bg-[#2D314B] hover:text-white cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5 flex-1 max-w-md rounded-xl border border-[#323652] bg-[#181A2A]/90 px-3 py-1.5 focus-within:border-[#7367F0] transition">
              <Search className="w-3.5 h-3.5 text-[#8E93B4] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search workspace (Ctrl+/)"
                className="w-full bg-transparent text-[12.5px] text-[#E6E8F6] placeholder:text-[#787DA0] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="text-[10px] text-[#8E93B4] hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {activeNavItem && activeNav !== 'dashboard' && (
              <div className="hidden lg:flex items-center gap-2 rounded-full border border-[#353A5C] bg-[#1A1D30] px-3 py-1 text-[11px] text-[#B6BBD6]">
                <Sparkles className="w-3 h-3 text-[#7367F0]" />
                <span>{activeNavItem.label}</span>
                {activeNavItem.phaseBadge && (
                  <span className="text-[#4CE4F7] font-semibold">
                    · {activeNavItem.phaseBadge}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              title="Dashboard Overview"
              onClick={() => handleNavClick('dashboard')}
              className={`p-2 rounded-xl transition cursor-pointer ${
                activeNav === 'dashboard'
                  ? 'bg-[#7367F0]/20 text-[#B8B2FF]'
                  : 'text-[#A2A6C3] hover:bg-[#2D314B] hover:text-white'
              }`}
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            <div className="relative" ref={notifContainerRef}>
              <button
                type="button"
                title="Notifications"
                onClick={() => setShowNotifications((prev) => !prev)}
                className="relative p-2 rounded-xl text-[#A2A6C3] hover:bg-[#2D314B] hover:text-white transition cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 h-4 min-w-[16px] px-1 rounded-full bg-[#EA5455] text-[10px] font-bold text-white flex items-center justify-center shadow-sm">
                    {notifications.length}
                  </span>
                )}
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[#3B4063] bg-[#22253B] p-3.5 shadow-2xl z-30 text-xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">Action Center</span>
                    <span className="text-[10.5px] text-[#8E93B4]">
                      {notifications.length > 0
                        ? `${notifications.length} active`
                        : 'All caught up'}
                    </span>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="rounded-xl bg-[#1A1D30] border border-[#323652] p-3 text-[#9AA0C2]">
                      No pending notifications right now. Signed in as{' '}
                      <span className="text-white font-medium">{user?.fullName}</span>.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto">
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
                          className="w-full text-left rounded-xl bg-[#1A1D30] hover:bg-[#272B47] border border-[#323652] hover:border-[#7367F0]/50 p-2.5 transition space-y-1 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 font-semibold text-white">
                            <span
                              className={`h-2 w-2 rounded-full shrink-0 ${
                                NOTIF_TONE_DOT[notif.tone ?? 'purple']
                              }`}
                            />
                            <span className="truncate">{notif.title}</span>
                          </div>
                          <p className="text-[11px] text-[#A2A6C3] leading-snug">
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
            <div className="relative flex items-center gap-2 pl-1" title={user?.email}>
              <div className="relative h-9 w-9">
                {freelancerAvatarUrl ? (
                  <FreelancerAvatar
                    name={user?.fullName || 'VL'}
                    avatarUrl={freelancerAvatarUrl}
                    fallbackSeed={user?.id || 'verifylog'}
                    sizeClassName="h-9 w-9"
                  />
                ) : (
                  <div className="h-9 w-9 rounded-full bg-gradient-to-br from-[#7367F0] to-[#00CFE8] flex items-center justify-center text-xs font-bold text-white shadow-md">
                    {initials}
                  </div>
                )}
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[#28C76F] ring-2 ring-[#212438]" />
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Dashboard Workspace */}
        <main className="flex-1 p-4 sm:p-5 lg:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
