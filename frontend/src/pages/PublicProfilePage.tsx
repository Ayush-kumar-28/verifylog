import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  Github,
  Loader2,
  MapPin,
  ShieldCheck,
  Star,
} from 'lucide-react';
import { FreelancerAvatar } from '../components/FreelancerAvatar';
import { FreelancerCover } from '../components/FreelancerCover';
import { apiRequest, toSafeHttpUrl } from '../lib/api';
import type { AvailabilityStatus } from '../types/auth';

interface PublicFreelancerProfile {
  id: string;
  userId: string;
  publicSlug: string | null;
  fullName: string;
  emailVerified: boolean;
  memberSince: string;
  headline: string | null;
  bio: string | null;
  skills: string[];
  experienceYears: number | null;
  hourlyRateMin: number | null;
  hourlyRateMax: number | null;
  currency: string;
  availabilityStatus: AvailabilityStatus;
  weeklyHours: number | null;
  portfolioUrl: string | null;
  githubUsername: string | null;
  githubUrl: string | null;
  avatarUrl: string | null;
  backgroundImageUrl: string | null;
  location: string | null;
  completedProjectsCount: number;
  ratingAvg: number | null;
  reviewCount: number;
}

interface PublicReview {
  id: string;
  rating: number;
  communicationRating: number;
  qualityRating: number;
  timelinessRating: number;
  comment: string;
  verifiedCompleted: boolean;
  createdAt: string;
  reviewerName: string;
  reviewerCompany: string | null;
  projectTitle: string;
  contractCode: string | null;
}

const AVAILABILITY_META: Record<AvailabilityStatus, { label: string; className: string }> = {
  AVAILABLE: {
    label: 'Available for Work',
    className: 'bg-[#28C76F]/15 border-[#28C76F]/45 text-[#55E392]',
  },
  PARTIALLY_AVAILABLE: {
    label: 'Partially Available',
    className: 'bg-[#FF9F43]/15 border-[#FF9F43]/45 text-[#FFB976]',
  },
  UNAVAILABLE: {
    label: 'Currently Booked',
    className: 'bg-slate-500/15 border-slate-500/40 text-slate-300',
  },
};

export function PublicProfilePage() {
  const { idOrSlug } = useParams<{ idOrSlug: string }>();
  const [profile, setProfile] = useState<PublicFreelancerProfile | null>(null);
  const [reviews, setReviews] = useState<PublicReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!idOrSlug) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<{ profile: PublicFreelancerProfile; reviews: PublicReview[] }>(
      `/profiles/public/${encodeURIComponent(idOrSlug)}`,
    )
      .then((res) => {
        if (cancelled) return;
        setProfile(res.profile);
        setReviews(res.reviews ?? []);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Unable to load freelancer profile');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrSlug]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0C0D12] text-white flex items-center justify-center gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
        Loading verified profile...
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="min-h-screen bg-[#0C0D12] text-white flex flex-col items-center justify-center p-6 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 text-indigo-400" />
        <h1 className="text-xl font-semibold">Profile Not Found</h1>
        <p className="text-sm text-slate-400 max-w-md">
          {error || 'This VerifyLog freelancer profile is unavailable or incomplete.'}
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 px-4 py-2 text-xs font-semibold text-white transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to VerifyLog
        </Link>
      </div>
    );
  }

  const avail = AVAILABILITY_META[profile.availabilityStatus];
  const safePortfolio = toSafeHttpUrl(profile.portfolioUrl);
  const safeGithub =
    toSafeHttpUrl(profile.githubUrl) ||
    (profile.githubUsername
      ? `https://github.com/${encodeURIComponent(profile.githubUsername)}`
      : null);

  return (
    <div className="min-h-screen bg-[#0C0D12] text-white">
      <header className="border-b border-white/[0.08] bg-[#11131B]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-5xl mx-auto px-5 py-3.5 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-[#8191FF] to-[#5260F2] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <span className="text-sm font-semibold tracking-wide text-slate-100">
              VerifyLog · Verified Talent
            </span>
          </Link>
          <Link
            to="/signup"
            className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white transition"
          >
            Hire on VerifyLog
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 py-8 space-y-6">
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#131622]">
          <div className="relative h-44 w-full">
            <FreelancerCover
              name={profile.fullName}
              backgroundImageUrl={profile.backgroundImageUrl}
              fallbackSeed={profile.githubUsername || profile.userId}
              className="h-44 w-full"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#131622] via-[#131622]/40 to-transparent" />
          </div>

          <div className="px-6 pb-6 -mt-12 relative space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <FreelancerAvatar
                  name={profile.fullName}
                  avatarUrl={profile.avatarUrl}
                  fallbackSeed={profile.githubUsername || profile.userId}
                  sizeClassName="h-24 w-24 ring-4 ring-[#131622]"
                />
                <div className="space-y-1 pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold text-white">{profile.fullName}</h1>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#28C76F]/15 border border-[#28C76F]/40 px-2.5 py-0.5 text-[11px] font-semibold text-[#55E392]">
                      <BadgeCheck className="w-3.5 h-3.5" />
                      VerifyLog Profile
                    </span>
                    {profile.emailVerified && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 border border-indigo-400/40 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-200">
                        <CheckCircle2 className="w-3 h-3" />
                        Email Verified
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-300">
                    {profile.headline || 'VerifiedLog Specialist'}
                  </p>
                </div>
              </div>

              <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${avail.className}`}>
                {avail.label}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3">
                <div className="text-[10.5px] text-slate-400">Hourly Rate</div>
                <div className="text-sm font-bold text-white mt-0.5">
                  {profile.hourlyRateMin ?? 0}–{profile.hourlyRateMax ?? 0} {profile.currency}/hr
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3">
                <div className="text-[10.5px] text-slate-400">Completed Projects</div>
                <div className="text-sm font-bold text-[#55E392] mt-0.5 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  {profile.completedProjectsCount} verified
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3">
                <div className="text-[10.5px] text-slate-400">Client Rating</div>
                <div className="text-sm font-bold text-[#FFB976] mt-0.5 flex items-center gap-1.5">
                  <Star className="w-4 h-4 fill-[#FF9F43] text-[#FF9F43]" />
                  {profile.reviewCount > 0 && profile.ratingAvg !== null
                    ? `${Number(profile.ratingAvg).toFixed(1)} (${profile.reviewCount})`
                    : 'No reviews yet'}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-3">
                <div className="text-[10.5px] text-slate-400">Capacity &amp; Location</div>
                <div className="text-xs font-medium text-slate-200 mt-1 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-indigo-400" />
                    {profile.weeklyHours ?? 0}h/wk
                  </span>
                  {profile.location && (
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <MapPin className="w-3.5 h-3.5 text-slate-400" />
                      {profile.location}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {profile.bio && (
              <div className="space-y-1.5 pt-2">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  About
                </h2>
                <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">
                  {profile.bio}
                </p>
              </div>
            )}

            {profile.skills.length > 0 && (
              <div className="space-y-2 pt-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Verified Skills &amp; Stack
                </h2>
                <div className="flex flex-wrap gap-2">
                  {profile.skills.map((skill, sIdx) => (
                    <span
                      key={`${skill}-${sIdx}`}
                      className="rounded-lg border border-[#383E63] bg-[#1D2034] px-3 py-1 text-xs font-medium text-[#E2DFFF]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {(safePortfolio || safeGithub || profile.experienceYears !== null) && (
              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/[0.08]">
                {profile.experienceYears !== null && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <Briefcase className="w-3.5 h-3.5 text-indigo-400" />
                    {profile.experienceYears} years experience
                  </span>
                )}
                {safePortfolio && (
                  <a
                    href={safePortfolio}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0E1019] hover:border-indigo-400 px-3 py-1.5 text-xs text-slate-200"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-indigo-400" />
                    Portfolio
                  </a>
                )}
                {safeGithub && (
                  <a
                    href={safeGithub}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#0E1019] hover:border-indigo-400 px-3 py-1.5 text-xs text-slate-200"
                  >
                    <Github className="w-3.5 h-3.5 text-slate-300" />
                    {profile.githubUsername || 'GitHub'}
                  </a>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Verified Reviews */}
        <section className="rounded-2xl border border-white/[0.08] bg-[#131622] p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-white">
              Verified Project Reviews ({reviews.length})
            </h2>
            <span className="text-[11px] text-slate-400">
              Reviews come exclusively from completed VerifyLog escrow contracts
            </span>
          </div>

          {reviews.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">
              No completed project reviews yet.
            </p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {reviews.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0E1019] p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-semibold text-white">{r.projectTitle}</div>
                      <div className="text-[11px] text-slate-400">
                        {r.reviewerName}
                        {r.reviewerCompany ? ` · ${r.reviewerCompany}` : ''}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#FF9F43]/15 border border-[#FF9F43]/40 px-2 py-0.5 text-[11px] font-bold text-[#FFB976]">
                      <Star className="w-3 h-3 fill-[#FF9F43] text-[#FF9F43]" />
                      {r.rating}.0
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{r.comment}</p>
                  <div className="flex flex-wrap gap-3 text-[10.5px] text-slate-400 pt-1">
                    <span>Comm: {r.communicationRating}/5</span>
                    <span>Quality: {r.qualityRating}/5</span>
                    <span>Timeliness: {r.timelinessRating}/5</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
