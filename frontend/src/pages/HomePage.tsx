import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Award,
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
  Sparkles,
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

const HERO_STATS = [
  { value: '834M', label: 'Total Freelancer' },
  { value: '732M', label: 'Positive Review' },
  { value: '90M', label: 'Order received' },
  { value: '236M', label: 'Total Projects' },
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

const BAR_HEIGHTS = [38, 64, 48, 86, 62];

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
      <section id="top" className="relative overflow-hidden bg-white">
        {/* Soft Lavender-to-Peach Ambient Glow across right side of hero */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[-6%] top-[-40px] h-[620px] w-[720px] rounded-full opacity-90 blur-3xl"
          style={{
            background:
              'radial-gradient(circle at 38% 55%, rgba(167, 173, 255, 0.48) 0%, rgba(196, 191, 255, 0.4) 36%, rgba(255, 198, 165, 0.55) 72%, rgba(255, 255, 255, 0) 100%)',
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-[18%] bottom-[-80px] h-80 w-80 rounded-full opacity-70 blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(165, 170, 255, 0.5) 0%, rgba(255, 200, 170, 0.35) 60%, transparent 100%)',
          }}
        />

        <div className="relative z-10 mx-auto max-w-7xl px-4 sm:px-8 py-14 sm:py-20 lg:py-24 grid lg:grid-cols-12 gap-12 items-center">
          {/* Left Hero Column */}
          <div className="lg:col-span-6 space-y-6">
            <h1 className="text-[36px] sm:text-[46px] lg:text-[52px] font-bold tracking-[-0.025em] leading-[1.12] text-[#17171F]">
              Find The Perfect Freelance Services For Your Business
            </h1>

            <p className="text-[16px] text-slate-600 leading-relaxed">
              Work with talented people at an affordable price — with every milestone verified from idea to delivery.
            </p>

            {/* Elevated Hero Search Bar */}
            <form
              onSubmit={(e) => handleSearchSubmit(e, heroSearch)}
              className="flex items-center justify-between gap-2 rounded-2xl bg-white p-2 pl-4 border border-slate-100 shadow-[0_14px_38px_rgba(15,23,42,0.07)] max-w-[520px]"
            >
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  value={heroSearch}
                  onChange={(e) => setHeroSearch(e.target.value)}
                  placeholder="Search skills, services, or verified talent..."
                  className="w-full bg-transparent text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 shrink-0 rounded-xl bg-gradient-to-r from-[#FF9045] to-[#FF7629] hover:from-[#FF8333] hover:to-[#F3681C] px-4 sm:px-5 py-2.5 text-xs sm:text-[13px] font-semibold text-white shadow-[0_8px_18px_rgba(255,126,48,0.28)] transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Intelligent Search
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

            {/* 4 Stat Cards Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 pt-2 max-w-[540px]">
              {HERO_STATS.map((stat) => (
                <div
                  key={stat.label}
                  className="relative rounded-xl bg-white/95 border border-slate-100 px-4 py-3.5 shadow-[0_10px_28px_rgba(15,23,42,0.05)]"
                >
                  <Sparkles className="w-3 h-3 text-[#4B3DF5] absolute top-2.5 right-2.5 fill-[#4B3DF5]" />
                  <div className="text-[18px] font-bold text-[#4B3DF5] tracking-tight">
                    {stat.value}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 mt-0.5 leading-tight">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Showcase Column */}
          <div className="lg:col-span-6 relative flex items-center justify-center min-h-[360px] sm:min-h-[410px]">
            {/* Frosted translucent white focal circle */}
            <div
              aria-hidden="true"
              className="relative h-[290px] w-[290px] sm:h-[340px] sm:w-[340px] rounded-full bg-white/60 backdrop-blur-xl border border-white/85 shadow-[0_24px_60px_rgba(99,102,241,0.12),inset_0_4px_24px_rgba(255,255,255,0.95)]"
            />

            {/* Floating people icon badge */}
            <div className="absolute top-[11%] left-[16%] sm:left-[20%] flex h-11 w-11 items-center justify-center rounded-full bg-white/90 border border-white shadow-[0_8px_20px_rgba(79,70,229,0.12)]">
              <Users className="w-4 h-4 text-[#4B3DF5]" />
            </div>

            {/* Card 1: 58M+ Professionals Worldwide */}
            <div className="absolute top-[10%] right-[2%] sm:right-[6%] rounded-2xl bg-white/95 backdrop-blur-md border border-white px-4 py-3.5 shadow-[0_18px_40px_rgba(15,23,42,0.08)] min-w-[220px] sm:min-w-[245px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[21px] font-bold text-[#FF8139] tracking-tight">
                  58M+
                </span>
                <div className="flex -space-x-2">
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-amber-300 to-orange-500 text-[10px] font-bold text-white shadow-sm">
                    AK
                  </span>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-indigo-400 to-violet-600 text-[10px] font-bold text-white shadow-sm">
                    SL
                  </span>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-rose-300 to-pink-500 text-[10px] font-bold text-white shadow-sm">
                    MR
                  </span>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-sky-300 to-blue-600 text-[10px] font-bold text-white shadow-sm">
                    JT
                  </span>
                </div>
              </div>
              <p className="text-[11.5px] font-medium text-slate-600 mt-1">
                Professionals Worldwide
              </p>
            </div>

            {/* Card 2: Safe and secure */}
            <div className="absolute top-[37%] left-[2%] sm:left-[7%] flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-4 py-3 shadow-[0_18px_38px_rgba(15,23,42,0.08)]">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4B3DF5] text-white shadow-sm">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-slate-800 whitespace-nowrap">
                Safe and secure
              </span>
            </div>

            {/* Card 3: Proof of quality */}
            <div className="absolute top-[48%] right-[1%] sm:right-[5%] flex items-center gap-3 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-4 py-3 shadow-[0_18px_38px_rgba(15,23,42,0.08)]">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FF8139] text-white shadow-sm">
                <Award className="w-4 h-4" />
              </div>
              <span className="text-[13px] font-semibold text-slate-800 whitespace-nowrap">
                Proof of quality
              </span>
            </div>

            {/* Card 4: 236M Order received + mini bar chart */}
            <div className="absolute bottom-[11%] left-[5%] sm:left-[11%] flex items-center justify-between gap-5 rounded-2xl bg-white/95 backdrop-blur-md border border-white px-4 py-3.5 shadow-[0_20px_44px_rgba(15,23,42,0.08)] min-w-[215px] sm:min-w-[235px]">
              <div>
                <div className="text-[18px] font-bold text-[#4B3DF5] tracking-tight">
                  236M
                </div>
                <div className="text-[11px] font-medium text-slate-600">
                  Order received
                </div>
              </div>
              <div className="flex items-end gap-1.5 h-9 pt-1" aria-hidden="true">
                {BAR_HEIGHTS.map((height, idx) => (
                  <span
                    key={idx}
                    className={`w-1.5 rounded-full ${
                      idx % 2 === 0 ? 'bg-[#4B3DF5]' : 'bg-[#C7C3FF]'
                    }`}
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
            </div>

            {/* Floating bottom-right frosted orange badges */}
            <div className="absolute bottom-[20%] right-[17%] sm:right-[19%] flex h-10 w-10 items-center justify-center rounded-full bg-white/80 backdrop-blur-md border border-white shadow-[0_10px_24px_rgba(255,129,57,0.18)]">
              <ShieldCheck className="w-4 h-4 text-[#FF8139]" />
            </div>
            <div className="absolute bottom-[10%] right-[25%] sm:right-[26%] flex h-7 w-7 items-center justify-center rounded-full bg-white/80 backdrop-blur-md border border-white shadow-[0_8px_20px_rgba(255,129,57,0.15)]">
              <Lock className="w-3.5 h-3.5 text-[#FF8139]" />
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
                  className="group text-left rounded-2xl bg-white border border-slate-200/80 p-5 hover:border-[#4B3DF5]/40 hover:shadow-[0_12px_30px_rgba(75,61,245,0.08)] transition flex items-center gap-4 cursor-pointer"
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
                  className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_8px_24px_rgba(15,23,42,0.04)] space-y-4"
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
