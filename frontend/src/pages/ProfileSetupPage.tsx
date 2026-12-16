import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Check, LogOut, Save, ShieldCheck, Upload } from 'lucide-react';
import { FreelancerAvatar } from '../components/FreelancerAvatar';
import { FreelancerCover } from '../components/FreelancerCover';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiRequest } from '../lib/api';
import {
  getDefaultAvatarUrl,
  getDefaultCoverUrl,
  readAvatarFileAsDataUrl,
  readCoverFileAsDataUrl,
} from '../lib/avatar';
import type { AvailabilityStatus, ClientProfile, ClientType, FreelancerProfile } from '../types/auth';

export function ProfileSetupPage() {
  const { user, profile, refreshSession, logout } = useAuth();
  const isClient = user?.primaryRole === 'CLIENT';
  const clientData = isClient ? (profile as ClientProfile | null) : null;
  const freelancerData = !isClient ? (profile as FreelancerProfile | null) : null;

  // Client state
  const [clientType, setClientType] = useState<ClientType>(clientData?.clientType ?? 'STARTUP');
  const [companyName, setCompanyName] = useState(clientData?.companyName ?? '');
  const [industry, setIndustry] = useState(clientData?.industry ?? '');
  const [website, setWebsite] = useState(clientData?.website ?? '');
  const [country, setCountry] = useState(clientData?.country ?? '');
  const [clientBio, setClientBio] = useState(clientData?.bio ?? '');
  const [preferredBudgetRange, setPreferredBudgetRange] = useState(clientData?.preferredBudgetRange ?? '');
  const [projectPreferencesNote, setProjectPreferencesNote] = useState(clientData?.projectPreferencesNote ?? '');

  // Freelancer state
  const [headline, setHeadline] = useState(freelancerData?.headline ?? '');
  const [freelancerBio, setFreelancerBio] = useState(freelancerData?.bio ?? '');
  const [skillsText, setSkillsText] = useState(freelancerData?.skills?.join(', ') ?? '');
  const [experienceYears, setExperienceYears] = useState(String(freelancerData?.experienceYears ?? 2));
  const [hourlyRateMin, setHourlyRateMin] = useState(String(freelancerData?.hourlyRateMin ?? 30));
  const [hourlyRateMax, setHourlyRateMax] = useState(String(freelancerData?.hourlyRateMax ?? 60));
  const [availabilityStatus, setAvailabilityStatus] = useState<AvailabilityStatus>(
    freelancerData?.availabilityStatus ?? 'AVAILABLE',
  );
  const [weeklyHours, setWeeklyHours] = useState(String(freelancerData?.weeklyHours ?? 30));
  const [portfolioUrl, setPortfolioUrl] = useState(freelancerData?.portfolioUrl ?? '');
  const [githubUsername, setGithubUsername] = useState(freelancerData?.githubUsername ?? '');
  const [githubUrl, setGithubUrl] = useState(freelancerData?.githubUrl ?? '');
  const [avatarUrl, setAvatarUrl] = useState(freelancerData?.avatarUrl ?? '');
  const [backgroundImageUrl, setBackgroundImageUrl] = useState(
    freelancerData?.backgroundImageUrl ?? '',
  );
  const [location, setLocation] = useState(freelancerData?.location ?? '');

  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    if (isClient) {
      const c = profile as ClientProfile;
      setClientType(c.clientType ?? 'STARTUP');
      setCompanyName(c.companyName ?? '');
      setIndustry(c.industry ?? '');
      setWebsite(c.website ?? '');
      setCountry(c.country ?? '');
      setClientBio(c.bio ?? '');
      setPreferredBudgetRange(c.preferredBudgetRange ?? '');
      setProjectPreferencesNote(c.projectPreferencesNote ?? '');
    } else {
      const f = profile as FreelancerProfile;
      setHeadline(f.headline ?? '');
      setFreelancerBio(f.bio ?? '');
      setSkillsText(f.skills?.join(', ') ?? '');
      setExperienceYears(String(f.experienceYears ?? 2));
      setHourlyRateMin(String(f.hourlyRateMin ?? 30));
      setHourlyRateMax(String(f.hourlyRateMax ?? 60));
      setAvailabilityStatus(f.availabilityStatus ?? 'AVAILABLE');
      setWeeklyHours(String(f.weeklyHours ?? 30));
      setPortfolioUrl(f.portfolioUrl ?? '');
      setGithubUsername(f.githubUsername ?? '');
      setGithubUrl(f.githubUrl ?? '');
      setAvatarUrl(f.avatarUrl ?? '');
      setBackgroundImageUrl(f.backgroundImageUrl ?? '');
      setLocation(f.location ?? '');
    }
  }, [profile, isClient]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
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
            projectPreferencesNote,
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
            experienceYears: Number(experienceYears),
            hourlyRateMin: Number(hourlyRateMin),
            hourlyRateMax: Number(hourlyRateMax),
            currency: 'USD',
            availabilityStatus,
            weeklyHours: Number(weeklyHours),
            portfolioUrl,
            githubUsername,
            githubUrl,
            avatarUrl,
            backgroundImageUrl,
            location,
          }),
        });
      }
      await refreshSession();
    } catch (err) {
      if (err instanceof ApiError) {
        const detail = err.details ? Object.values(err.details).flat()[0] : null;
        setError(detail ?? err.message);
      } else {
        setError('Could not save profile');
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readAvatarFileAsDataUrl(file);
      setAvatarUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process profile image');
    } finally {
      e.target.value = '';
    }
  }

  async function handleCoverUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const dataUrl = await readCoverFileAsDataUrl(file);
      setBackgroundImageUrl(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process background image');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="relative min-h-screen bg-[#0C0D12] text-white py-8 px-5 sm:px-8 overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-[680px] rounded-full opacity-45 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(115,103,240,0.3) 0%, rgba(0,207,232,0.12) 55%, transparent 100%)',
        }}
      />

      <div className="relative z-10 max-w-3xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-[#7367F0] via-[#5E72E4] to-[#00CFE8] flex items-center justify-center shadow-[0_6px_20px_rgba(115,103,240,0.45)]">
              <ShieldCheck className="w-4 h-4 text-white" />
            </div>
            <span className="text-sm font-bold tracking-wide text-white">VerifyLog</span>
          </div>

          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.08] px-3.5 py-2 text-xs font-medium text-[#A6ABD0] hover:text-white transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#28C76F]/15 border border-[#28C76F]/35 px-3 py-1 font-semibold text-[#55E392]">
            <Check className="w-3 h-3" />
            1. Account
          </span>
          <span className="h-px w-4 bg-white/15" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#28C76F]/15 border border-[#28C76F]/35 px-3 py-1 font-semibold text-[#55E392]">
            <Check className="w-3 h-3" />
            2. {isClient ? 'Client' : 'Freelancer'} Role
          </span>
          <span className="h-px w-4 bg-white/15" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7367F0]/20 border border-[#7367F0]/50 px-3 py-1 font-semibold text-[#D3CEFF]">
            3. Profile Setup
          </span>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Complete your {isClient ? 'Client' : 'Freelancer'} Profile
          </h1>
          <p className="text-xs sm:text-sm text-[#9AA0C2] mt-1">
            {isClient
              ? 'This context powers AI Idea Scoping and helps matched freelancers understand your organization.'
              : 'Your verified skills, rates, and availability power AI Freelancer Matching.'}
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-white/10 bg-[#171A28]/95 p-6 sm:p-7 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
        >
          {isClient ? (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Client Type</label>
                  <select
                    value={clientType}
                    onChange={(e) => setClientType(e.target.value as ClientType)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="INDIVIDUAL">Individual</option>
                    <option value="STARTUP">Startup</option>
                    <option value="BUSINESS">Business</option>
                    <option value="ORGANIZATION">Organization</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Country *</label>
                  <input
                    required
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="India / United States"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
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
                    placeholder="Acme Labs"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Industry</label>
                  <input
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value)}
                    placeholder="FinTech, SaaS, E-commerce"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Website</label>
                  <input
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://example.com"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Preferred Budget Range
                  </label>
                  <input
                    value={preferredBudgetRange}
                    onChange={(e) => setPreferredBudgetRange(e.target.value)}
                    placeholder="$2,000 - $10,000"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  About Your Goals *
                </label>
                <textarea
                  required
                  rows={3}
                  value={clientBio}
                  onChange={(e) => setClientBio(e.target.value)}
                  placeholder="Describe the products or initiatives you plan to build..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Collaboration Preferences
                </label>
                <textarea
                  rows={2}
                  value={projectPreferencesNote}
                  onChange={(e) => setProjectPreferencesNote(e.target.value)}
                  placeholder="Preferred timezone overlap, review cadence, documentation style..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>
            </>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
                <div className="relative h-28 w-full">
                  <FreelancerCover
                    name={user?.fullName || 'Freelancer'}
                    backgroundImageUrl={
                      backgroundImageUrl || getDefaultCoverUrl(user?.id || 'verifylog')
                    }
                    fallbackSeed={user?.id || 'verifylog'}
                    className="h-28 w-full"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent" />
                </div>

                <div className="p-4 pt-0 space-y-3">
                  <div className="relative -mt-8 flex flex-wrap items-end justify-between gap-3">
                    <FreelancerAvatar
                      name={user?.fullName || 'Freelancer'}
                      avatarUrl={avatarUrl || getDefaultAvatarUrl(user?.id || 'verifylog')}
                      fallbackSeed={user?.id || 'verifylog'}
                      sizeClassName="h-16 w-16 ring-4 ring-slate-950"
                    />
                    <div className="flex flex-wrap items-center gap-2 pb-0.5">
                      <label className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Profile Photo
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleAvatarUpload(e)}
                          className="hidden"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Background Image
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => void handleCoverUpload(e)}
                          className="hidden"
                        />
                      </label>
                      {((avatarUrl && !avatarUrl.startsWith('/api/profiles/avatar/')) ||
                        (backgroundImageUrl &&
                          !backgroundImageUrl.startsWith('/api/profiles/cover/'))) && (
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarUrl('');
                            setBackgroundImageUrl('');
                          }}
                          className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white cursor-pointer"
                        >
                          Reset Defaults
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-3">
                    <input
                      value={
                        avatarUrl.startsWith('data:') ||
                        avatarUrl.startsWith('/api/profiles/avatar/')
                          ? ''
                          : avatarUrl
                      }
                      onChange={(e) => setAvatarUrl(e.target.value)}
                      placeholder={
                        avatarUrl.startsWith('data:')
                          ? 'Custom profile photo uploaded (or paste URL to replace)'
                          : 'Profile photo URL (https://...)'
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                    />
                    <input
                      value={
                        backgroundImageUrl.startsWith('data:') ||
                        backgroundImageUrl.startsWith('/api/profiles/cover/')
                          ? ''
                          : backgroundImageUrl
                      }
                      onChange={(e) => setBackgroundImageUrl(e.target.value)}
                      placeholder={
                        backgroundImageUrl.startsWith('data:')
                          ? 'Custom background uploaded (or paste URL to replace)'
                          : 'Background banner URL (https://...)'
                      }
                      className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder:text-slate-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Professional Headline *
                </label>
                <input
                  required
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="Full-Stack TypeScript & PostgreSQL Engineer"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Bio *</label>
                <textarea
                  required
                  rows={3}
                  value={freelancerBio}
                  onChange={(e) => setFreelancerBio(e.target.value)}
                  placeholder="Summarize your core strengths, project delivery experience, and domain focus..."
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Skills (comma-separated) *
                </label>
                <input
                  required
                  value={skillsText}
                  onChange={(e) => setSkillsText(e.target.value)}
                  placeholder="React, TypeScript, Node.js, PostgreSQL, Prisma"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Experience (Years) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    required
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Min Rate (USD/hr) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={hourlyRateMin}
                    onChange={(e) => setHourlyRateMin(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Max Rate (USD/hr) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={hourlyRateMax}
                    onChange={(e) => setHourlyRateMax(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Availability *
                  </label>
                  <select
                    value={availabilityStatus}
                    onChange={(e) => setAvailabilityStatus(e.target.value as AvailabilityStatus)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="PARTIALLY_AVAILABLE">Partially Available</option>
                    <option value="UNAVAILABLE">Unavailable</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Weekly Hours *
                  </label>
                  <input
                    type="number"
                    min={availabilityStatus === 'UNAVAILABLE' ? 0 : 1}
                    max={80}
                    required
                    value={weeklyHours}
                    onChange={(e) => setWeeklyHours(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Location *</label>
                  <input
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Bengaluru, India"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Portfolio URL
                  </label>
                  <input
                    type="url"
                    value={portfolioUrl}
                    onChange={(e) => setPortfolioUrl(e.target.value)}
                    placeholder="https://portfolio.dev"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    GitHub Username
                  </label>
                  <input
                    value={githubUsername}
                    onChange={(e) => setGithubUsername(e.target.value)}
                    placeholder="octocat"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    GitHub Profile URL
                  </label>
                  <input
                    type="url"
                    value={githubUrl}
                    onChange={(e) => setGithubUrl(e.target.value)}
                    placeholder="https://github.com/octocat"
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7367F0] to-[#5E72E4] hover:brightness-110 disabled:opacity-50 px-6 py-3 text-sm font-semibold text-white shadow-[0_10px_28px_rgba(115,103,240,0.35)] transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Profile...' : 'Save & Enter Dashboard'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
