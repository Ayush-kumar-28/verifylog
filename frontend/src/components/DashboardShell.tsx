import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Bell,
  ChevronRight,
  Globe,
  LayoutGrid,
  LogOut,
  Search,
  ShieldCheck,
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

interface DashboardShellProps {
  roleLabel: string;
  workspaceSectionLabel: string;
  navItems: NavItem[];
  activeNav: string;
  onSelectNav: (id: string) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  children: ReactNode;
}

export function DashboardShell({
  roleLabel,
  workspaceSectionLabel,
  navItems,
  activeNav,
  onSelectNav,
  searchQuery,
  onSearchChange,
  children,
}: DashboardShellProps) {
  const { user, profile, logout } = useAuth();
  const freelancerAvatarUrl =
    user?.primaryRole === 'FREELANCER'
      ? (profile as FreelancerProfile | null)?.avatarUrl
      : null;
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [showNotifications, setShowNotifications] = useState(false);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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

  function renderNavButton(item: NavItem) {
    const Icon = item.icon;
    const active = item.id === activeNav;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelectNav(item.id)}
        className={`w-full flex items-center justify-between rounded-xl px-3.5 py-2.5 text-[13px] transition cursor-pointer ${
          active
            ? 'bg-gradient-to-r from-[#7367F0] to-[#6355E8] text-white font-semibold shadow-[0_6px_18px_rgba(115,103,240,0.35)]'
            : 'text-[#A2A6C3] hover:bg-[#2C3049] hover:text-white font-medium'
        }`}
      >
        <span className="flex items-center gap-3 min-w-0">
          <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#8E93B4]'}`} />
          <span className="truncate">{item.label}</span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          {item.badge !== undefined && (
            <span
              className={`min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center rounded-full text-[10px] font-semibold text-white ${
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

  return (
    <div className="h-screen overflow-hidden bg-[#1A1C2C] text-[#E6E8F6] flex">
      {/* Left Sidebar (Fixed Height, Does Not Scroll With Main Screen) */}
      <aside className="w-60 lg:w-64 h-screen shrink-0 bg-[#23263A] border-r border-[#30344E] flex flex-col">
        {/* VerifyLog Brand */}
        <div className="h-16 px-5 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#7367F0] via-[#5E72E4] to-[#00CFE8] flex items-center justify-center shadow-[0_4px_14px_rgba(115,103,240,0.4)]">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <span className="text-[17px] font-bold tracking-wide text-white">
              VerifyLog
            </span>
          </div>
          <span className="rounded-md bg-[#2E324C] px-2 py-0.5 text-[10px] font-medium text-[#A9AEE0]">
            {roleLabel}
          </span>
        </div>

        {/* Navigation Groups */}
        <div className="flex-1 overflow-y-auto px-3.5 py-2 space-y-5">
          <div className="space-y-1">{primaryItems.map(renderNavButton)}</div>

          {workspaceItems.length > 0 && (
            <div>
              <div className="px-3 pb-2 text-[11px] font-medium text-[#6F7495]">
                {workspaceSectionLabel}
              </div>
              <div className="space-y-1">{workspaceItems.map(renderNavButton)}</div>
            </div>
          )}

          {reportItems.length > 0 && (
            <div>
              <div className="px-3 pb-2 text-[11px] font-medium text-[#6F7495]">
                Reports
              </div>
              <div className="space-y-1">{reportItems.map(renderNavButton)}</div>
            </div>
          )}

          {miscItems.length > 0 && (
            <div>
              <div className="px-3 pb-2 text-[11px] font-medium text-[#6F7495]">
                Miscellaneous
              </div>
              <div className="space-y-1">{miscItems.map(renderNavButton)}</div>
            </div>
          )}
        </div>

        {/* Bottom Logout */}
        <div className="p-3.5 shrink-0 border-t border-[#30344E]">
          <button
            type="button"
            onClick={logout}
            className="w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-medium text-[#A2A6C3] hover:bg-[#2C3049] hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#8E93B4]" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-[#1C1E30]">
        {/* Top Utility Bar */}
        <header className="h-16 shrink-0 px-5 lg:px-7 bg-[#23263A]/90 border-b border-[#30344E] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#8E93B4] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search (Ctrl+/)"
              className="w-full bg-transparent text-[13px] text-[#E6E8F6] placeholder:text-[#787DA0] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3.5">
            <button
              type="button"
              title="Language"
              className="p-2 rounded-lg text-[#A2A6C3] hover:bg-[#2D314B] hover:text-white transition cursor-pointer"
            >
              <Globe className="w-4 h-4" />
            </button>
            <button
              type="button"
              title="Workspace Apps"
              onClick={() => onSelectNav('dashboard')}
              className="p-2 rounded-lg text-[#A2A6C3] hover:bg-[#2D314B] hover:text-white transition cursor-pointer"
            >
              <LayoutGrid className="w-4 h-4" />
            </button>

            <div className="relative">
              <button
                type="button"
                title="Notifications"
                onClick={() => setShowNotifications((prev) => !prev)}
                className="relative p-2 rounded-lg text-[#A2A6C3] hover:bg-[#2D314B] hover:text-white transition cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                <span className="absolute top-1 right-1 h-4 min-w-[16px] px-1 rounded-full bg-[#EA5455] text-[10px] font-bold text-white flex items-center justify-center">
                  5
                </span>
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-72 rounded-xl border border-[#363B59] bg-[#25283E] p-3 shadow-2xl z-30 text-xs space-y-2">
                  <div className="font-semibold text-white">VerifyLog Activity</div>
                  <div className="rounded-lg bg-[#1E2033] p-2.5 text-[#A2A6C3]">
                    Signed in as <span className="text-white font-medium">{user?.fullName}</span> ({roleLabel})
                  </div>
                  <div className="rounded-lg bg-[#1E2033] p-2.5 text-[#A2A6C3]">
                    Milestone verification & escrow logs are active.
                  </div>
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
                <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full bg-[#28C76F] ring-2 ring-[#23263A]" />
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Dashboard Workspace */}
        <main className="flex-1 p-5 lg:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
