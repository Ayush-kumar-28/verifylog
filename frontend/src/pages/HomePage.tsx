import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Code2,
  Cpu,
  FileCheck2,
  Lock,
  Menu,
  Palette,
  PenTool,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
  Video,
  X,
} from 'lucide-react';

interface HomePageProps {
  onNavigateAuth: (mode: 'login' | 'register') => void;
}

const CATEGORIES = [
  {
    name: 'Development & IT',
    count: '12.4k verified builders',
    icon: Code2,
    accent: 'bg-indigo-50 text-[#4B3DF5]',
  },
  {
    name: 'AI & Automation',
    count: '6.8k specialists',
    icon: Cpu,
    accent: 'bg-orange-50 text-[#FF7629]',
  },
  {
    name: 'Design & Creative',
    count: '9.2k product designers',
    icon: Palette,
    accent: 'bg-violet-50 text-violet-600',
  },
  {
    name: 'Product & Strategy',
    count: '4.5k leads & PMs',
    icon: TrendingUp,
    accent: 'bg-emerald-50 text-emerald-600',
  },
  {
    name: 'Writing & Content',
    count: '5.1k technical writers',
    icon: PenTool,
    accent: 'bg-sky-50 text-sky-600',
  },
  {
    name: 'Video & Animation',
    count: '3.9k motion studios',
    icon: Video,
    accent: 'bg-rose-50 text-rose-600',
  },
];

const HERO_PILLARS = [
  { value: '01 · Brief', label: 'Structured Scope & Milestones' },
  { value: '02 · Team', label: 'Single Lead or Multi-Role Squad' },
  { value: '03 · Sign', label: 'Dual-Signed Legal Agreement' },
  { value: '04 · Escrow', label: 'Verified Milestone Releases' },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Scope & Structure Requirements',
    description:
      'Turn raw project ideas into clear milestones, deliverables, and acceptance criteria before hiring begins.',
    icon: FileCheck2,
  },
  {
    step: '02',
    title: 'Match With Verified Talent',
    description:
      'Discover vetted freelancers with explainable skill matching, transparent rates, and verified work history.',
    icon: Users,
  },
  {
    step: '03',
    title: 'Approve Evidence-Based Delivery',
    description:
      'Review milestone proofs, digital agreements, and repository logs with human approval at every release.',
    icon: ShieldCheck,
  },
];

export function HomePage({ onNavigateAuth }: HomePageProps) {
  const [navSearch, setNavSearch] = useState('');
  const [heroSearch, setHeroSearch] = useState('');
  const [searchScope, setSearchScope] = useState<'Jobs' | 'Talent' | 'Projects'>('Jobs');
  const [showScopeMenu, setShowScopeMenu] = useState(false);
  const [showCategories, setShowCategories] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchBanner, setSearchBanner] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setShowCategories(false);
        setShowScopeMenu(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setShowCategories(false);
        setShowScopeMenu(false);
        setMobileNavOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, []);

  function scrollToSection(id: string) {
    setShowCategories(false);
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  function handleSearchSubmit(e: FormEvent, query: string) {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      setSearchBanner(
        `Intelligent Search ready for "${trimmed}" in ${searchScope}. Sign up or log in to view verified matches.`,
      );
    } else {
      onNavigateAuth('register');
    }
  }

  return (
    <div className="min-h-screen w-full bg-white text-slate-900 overflow-x-hidden">
      {/* Full-Width Sticky Website Header */}
      <header
        ref={headerRef}
        className="sticky top-0 z-40 w-full bg-white/90 backdrop-blur-md border-b border-slate-100"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand + Nav Links */}
          <div className="flex items-center gap-7 lg:gap-9">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="flex items-center gap-2 shrink-0"
            >
              <div className="h-8 w-8 rounded-lg bg-[#4B3DF5] flex items-center justify-center shadow-sm">
                <ShieldCheck className="w-4 h-4 text-white" />
              </div>
              <span className="text-[16px] font-bold tracking-tight text-slate-900">
                VerifyLog
              </span>
            </a>

            <nav className="hidden lg:flex items-center gap-6 text-[13.5px] font-medium text-slate-600">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowCategories((prev) => !prev);
                    setShowScopeMenu(false);
                  }}
                  className="inline-flex items-center gap-1 text-slate-700 hover:text-[#4B3DF5] transition cursor-pointer"
                >
                  Categories
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                </button>
                {showCategories && (
                  <div className="absolute left-0 top-full mt-3 w-56 rounded-xl border border-slate-100 bg-white p-1.5 shadow-xl z-50">
                    {CATEGORIES.map((category) => (
                      <button
                        key={category.name}
                        type="button"
                        onClick={() => {
                          setHeroSearch(category.name);
                          setShowCategories(false);
                          scrollToSection('categories');
                        }}
                        className="w-full text-left rounded-lg px-3 py-2 text-xs font-medium text-slate-700 hover:bg-indigo-50 hover:text-[#4B3DF5] transition cursor-pointer"
                      >
                        {category.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onNavigateAuth('register')}
                className="hover:text-[#4B3DF5] transition cursor-pointer"
              >
                Find Candidates
              </button>
              <button
                type="button"
                onClick={() => onNavigateAuth('register')}
                className="hover:text-[#4B3DF5] transition cursor-pointer"
              >
                Browse Jobs
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('how-it-works')}
                className="hover:text-[#4B3DF5] transition cursor-pointer"
              >
                How It Works
              </button>
              <button
                type="button"
                onClick={() => scrollToSection('pricing')}
                className="hover:text-[#4B3DF5] transition cursor-pointer"
              >
                Pricing
              </button>
            </nav>
          </div>

          {/* Right: Search + Log In + Sign Up */}
          <div className="flex items-center gap-4">
            <form
              onSubmit={(e) => handleSearchSubmit(e, navSearch)}
              className="hidden md:flex items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)]"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" />
              <input
                type="text"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder="Search"
                className="w-28 lg:w-36 bg-transparent text-xs text-slate-700 placeholder:text-slate-400 focus:outline-none"
              />
              <div className="relative border-l border-slate-200 pl-2.5 ml-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowScopeMenu((prev) => !prev);
                    setShowCategories(false);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-[#4B3DF5] cursor-pointer"
                >
                  {searchScope}
                  <ChevronDown className="w-3 h-3 text-slate-500" />
                </button>
                {showScopeMenu && (
                  <div className="absolute right-0 top-full mt-2 w-28 rounded-xl border border-slate-100 bg-white p-1 shadow-lg z-50">
                    {(['Jobs', 'Talent', 'Projects'] as const).map((scope) => (
                      <button
                        key={scope}
                        type="button"
                        onClick={() => {
                          setSearchScope(scope);
                          setShowScopeMenu(false);
                        }}
                        className="w-full text-left rounded-lg px-2.5 py-1.5 text-xs text-slate-700 hover:bg-indigo-50 hover:text-[#4B3DF5] cursor-pointer"
                      >
                        {scope}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </form>

            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="text-[13.5px] font-semibold text-[#4B3DF5] hover:text-[#382BD6] transition cursor-pointer"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('register')}
              className="rounded-full bg-[#4B3DF5] hover:bg-[#3E30DE] px-5 py-2 text-[13.5px] font-semibold text-white shadow-[0_8px_20px_rgba(75,61,245,0.26)] transition cursor-pointer"
            >
              Sign Up
            </button>
            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label="Toggle mobile navigation"
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              {mobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
        {mobileNavOpen && (
          <div className="lg:hidden border-t border-slate-100 bg-white px-4 py-3 space-y-2 text-sm font-medium text-slate-700">
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                scrollToSection('categories');
              }}
              className="block w-full text-left rounded-lg px-3 py-2 hover:bg-indigo-50 hover:text-[#4B3DF5]"
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                onNavigateAuth('register');
              }}
              className="block w-full text-left rounded-lg px-3 py-2 hover:bg-indigo-50 hover:text-[#4B3DF5]"
            >
              Find Candidates &amp; Browse Jobs
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                scrollToSection('how-it-works');
              }}
              className="block w-full text-left rounded-lg px-3 py-2 hover:bg-indigo-50 hover:text-[#4B3DF5]"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileNavOpen(false);
                scrollToSection('pricing');
              }}
              className="block w-full text-left rounded-lg px-3 py-2 hover:bg-indigo-50 hover:text-[#4B3DF5]"
            >
              Pricing
            </button>
          </div>
        )}
      </header>

      {/* Full-Width Hero Section */}
      <section id="top" className="relative bg-white border-b border-slate-100">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 py-14 sm:py-20 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          {/* Left Hero Column */}
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4B3DF5]" />
              Scope, Staffing, Contracts &amp; Escrow Verification
            </div>
            <h1 className="text-[36px] sm:text-[46px] lg:text-[50px] font-bold tracking-[-0.03em] leading-[1.1] text-slate-950">
              Hire verified freelancers or build a project team — with every milestone protected.
            </h1>

            <p className="text-[16px] text-slate-600 leading-relaxed max-w-xl">
              Turn project requirements into clear deliverables, assemble a single specialist or multi-role engineering team within budget, and release escrow only when work passes review.
            </p>

            {/* Clean Search Bar */}
            <form
              onSubmit={(e) => handleSearchSubmit(e, heroSearch)}
              className="flex items-center justify-between gap-2 rounded-xl bg-white p-1.5 pl-4 border border-slate-200 shadow-sm max-w-[520px] focus-within:border-[#4B3DF5] transition-colors"
            >
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder="Search roles, skills, or deliverables (e.g. React, Backend)..."
                  className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 shrink-0 rounded-lg bg-[#4B3DF5] hover:bg-[#3E30DE] px-4 sm:px-5 py-2.5 text-xs sm:text-[13px] font-semibold text-white transition-colors cursor-pointer"
              >
                Search Talent
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </form>

            {searchBanner && (
              <div className="max-w-[520px] flex items-center justify-between gap-3 rounded-xl border border-indigo-100 bg-indigo-50/80 px-4 py-2.5 text-xs text-indigo-900">
                <span>{searchBanner}</span>
                <button
                  type="button"
                  onClick={() => onNavigateAuth('register')}
                  className="shrink-0 font-semibold text-[#4B3DF5] hover:underline cursor-pointer"
                >
                  Sign Up →
                </button>
              </div>
            )}

            {/* 4 Grounded Workflow Pillars */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 max-w-[560px]">
              {HERO_PILLARS.map((item) => (
                <div
                  key={item.value}
                  className="rounded-xl bg-slate-50/80 border border-slate-200/80 px-3.5 py-3"
                >
                  <div className="font-mono text-[11px] font-semibold text-[#4B3DF5]">
                    {item.value}
                  </div>
                  <div className="text-[11.5px] font-medium text-slate-600 mt-1 leading-snug">
                    {item.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Showcase Column: Clean Product Workspace Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-slate-200 bg-[#0F121D] p-5 sm:p-6 text-slate-100 shadow-[0_24px_60px_rgba(15,23,42,0.14)] space-y-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">PROJECT · VL-CTR-91F2</div>
                  <div className="text-sm font-semibold text-white mt-0.5">
                    SaaS Analytics Portal — Team Plan
                  </div>
                </div>
                <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                  Escrow Funded
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                  <div className="text-[11px] text-slate-400">Frontend Developer</div>
                  <div className="font-semibold text-white mt-0.5">React · TypeScript</div>
                  <div className="text-[11px] text-indigo-300 mt-1 tabular-nums">
                    $2,700 (45% share)
                  </div>
                </div>
                <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
                  <div className="text-[11px] text-slate-400">Backend Developer</div>
                  <div className="font-semibold text-white mt-0.5">Node.js · PostgreSQL</div>
                  <div className="text-[11px] text-indigo-300 mt-1 tabular-nums">
                    $3,300 (55% share)
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-[#161A28] p-3.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-200">
                    Milestone 1 · API Auth &amp; Ledger Endpoints
                  </span>
                  <span className="text-emerald-400 font-semibold tabular-nums">92% Verified</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div className="h-full w-[92%] rounded-full bg-emerald-500" />
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>All 4 acceptance criteria matched</span>
                  <span className="text-slate-200 font-medium tabular-nums">USD 1,650 released</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-slate-400" />
                  Dual e-signature &amp; dispute mediation included
                </span>
                <button
                  type="button"
                  onClick={() => onNavigateAuth('register')}
                  className="font-semibold text-indigo-300 hover:text-white transition-colors cursor-pointer"
                >
                  Open workspace →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Popular Categories Section */}
      <section id="categories" className="border-t border-slate-100 bg-slate-50/70 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-[#4B3DF5]">
                Explore Categories
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                Verified specialists across every discipline
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateAuth('register')}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#4B3DF5] hover:text-[#382BD6] cursor-pointer"
            >
              Browse all talent
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {CATEGORIES.map((category) => {
              const Icon = category.icon;
              return (
                <button
                  key={category.name}
                  type="button"
                  onClick={() => onNavigateAuth('register')}
                  className="group text-left rounded-2xl bg-white border border-slate-200/80 p-5 hover:-translate-y-0.5 hover:border-[#4B3DF5]/40 hover:shadow-[0_14px_34px_rgba(75,61,245,0.1)] transition-all duration-200 flex items-center gap-4 cursor-pointer"
                >
                  <div
                    className={`h-12 w-12 rounded-xl flex items-center justify-center shrink-0 ${category.accent}`}
                  >
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 group-hover:text-[#4B3DF5] transition">
                      {category.name}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{category.count}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-[#4B3DF5] transition" />
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* How VerifyLog Works Section */}
      <section id="how-it-works" className="py-16 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div className="max-w-2xl mb-10">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#FF7629]">
              How VerifyLog Works
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
              Ideas to delivery, with every step verified
            </h2>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {HOW_IT_WORKS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.step}
                  className="group rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)] hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-[0_16px_36px_rgba(75,61,245,0.08)] transition-all duration-200 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="h-11 w-11 rounded-xl bg-indigo-50 text-[#4B3DF5] flex items-center justify-center">
                      <Icon className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold text-slate-300">{item.step}</span>
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Pricing / CTA Banner */}
      <section id="pricing" className="pb-16 pt-4 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-8">
          <div
            className="rounded-3xl p-8 sm:p-12 border border-indigo-100 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-8"
            style={{
              background:
                'linear-gradient(120deg, rgba(243,244,255,0.95) 0%, rgba(255,244,236,0.95) 100%)',
            }}
          >
            <div className="space-y-3 max-w-xl">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-semibold text-[#4B3DF5] shadow-xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                Free to join for Clients & Freelancers
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-slate-900">
                Ready to start your next verified project?
              </h2>
              <p className="text-sm text-slate-600">
                Create your VerifyLog account in seconds, choose your Client or Freelancer workspace, and collaborate with full milestone accountability.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onNavigateAuth('login')}
                className="rounded-full border border-slate-200 bg-white hover:bg-slate-50 px-6 py-3 text-sm font-semibold text-slate-800 transition cursor-pointer"
              >
                Log In
              </button>
              <button
                type="button"
                onClick={() => onNavigateAuth('register')}
                className="inline-flex items-center gap-2 rounded-full bg-[#4B3DF5] hover:bg-[#3E30DE] px-7 py-3 text-sm font-semibold text-white shadow-[0_10px_24px_rgba(75,61,245,0.28)] transition cursor-pointer"
              >
                Get Started Free
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Website Footer */}
      <footer className="border-t border-slate-100 bg-white py-8">
        <div className="mx-auto max-w-7xl px-4 sm:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <ShieldCheck className="w-4 h-4 text-[#4B3DF5]" />
            VerifyLog — Ideas to Delivery. Every Step Verified.
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => scrollToSection('categories')}
              className="hover:text-slate-800 cursor-pointer"
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('how-it-works')}
              className="hover:text-slate-800 cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('login')}
              className="hover:text-slate-800 cursor-pointer"
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => onNavigateAuth('register')}
              className="hover:text-slate-800 cursor-pointer"
            >
              Sign Up
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
