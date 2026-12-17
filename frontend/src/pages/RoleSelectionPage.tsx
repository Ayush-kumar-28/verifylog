import { useState } from 'react';
import {
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  Code2,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import type { RoleType } from '../types/auth';

export function RoleSelectionPage() {
  const { user, selectRole, logout } = useAuth();
  const [selected, setSelected] = useState<RoleType | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleConfirm() {
    if (!selected) return;
    setError(null);
    setSaving(true);
    try {
      await selectRole(selected);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to assign role');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="vl-dark-theme relative min-h-screen bg-[#0B0D14] text-white flex flex-col justify-between overflow-hidden px-5 sm:px-8 py-8">
      {/* Ambient Brand Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-[680px] rounded-full opacity-50 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(115,103,240,0.32) 0%, rgba(0,207,232,0.12) 55%, transparent 100%)',
        }}
      />

      {/* Top Bar */}
      <header className="relative z-10 w-full max-w-4xl mx-auto flex items-center justify-between">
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
      </header>

      {/* Main Content */}
      <main className="relative z-10 w-full max-w-4xl mx-auto my-auto py-8 space-y-7">
        {/* Step Progress Indicator */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#28C76F]/15 border border-[#28C76F]/35 px-3 py-1 font-semibold text-[#55E392]">
            <Check className="w-3 h-3" />
            1. Account Created
          </span>
          <span className="h-px w-5 bg-white/15" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#7367F0]/20 border border-[#7367F0]/50 px-3 py-1 font-semibold text-[#D3CEFF]">
            2. Choose Workspace Role
          </span>
          <span className="h-px w-5 bg-white/15" />
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.04] border border-white/10 px-3 py-1 font-medium text-[#8E93B4]">
            3. Profile Setup
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Welcome, {user?.fullName}. How will you use VerifyLog?
          </h1>
          <p className="text-sm text-[#9AA0C2] max-w-2xl leading-relaxed">
            In v1, each account operates a dedicated Client or Freelancer workspace tailored to your AI scoping, matching, and contracting tools.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-5">
          <button
            type="button"
            onClick={() => setSelected('CLIENT')}
            className={`group relative text-left rounded-2xl border p-6 transition-all cursor-pointer ${
              selected === 'CLIENT'
                ? 'border-[#7367F0] bg-gradient-to-br from-[#7367F0]/18 via-[#22253E] to-[#1A1D30] shadow-[0_14px_34px_rgba(115,103,240,0.22)]'
                : 'border-white/10 bg-[#171A28]/90 hover:border-[#7367F0]/50 hover:bg-[#1C2032]'
            }`}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#7367F0]/30 to-[#5E72E4]/15 border border-[#7367F0]/40 text-[#B8B2FF] flex items-center justify-center">
                <Briefcase className="w-5 h-5" />
              </div>
              <span
                className={`h-5 w-5 rounded-full border flex items-center justify-center transition ${
                  selected === 'CLIENT'
                    ? 'border-[#7367F0] bg-[#7367F0] text-white'
                    : 'border-white/20 bg-transparent'
                }`}
              >
                {selected === 'CLIENT' && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
            </div>
            <h2 className="text-lg font-bold text-white">Client Workspace</h2>
            <p className="text-xs text-[#A2A6C3] mt-1.5 leading-relaxed">
              Turn plain-English ideas into verifiable briefs, match vetted freelancers, and sign AI-drafted contracts.
            </p>
            <ul className="mt-4 space-y-2 text-xs text-[#CBD0EC]">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#7367F0] shrink-0" />
                AI Idea Explainer &amp; market estimates
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#7367F0] shrink-0" />
                Hire a Single Freelancer or build a multi-role Team
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#7367F0] shrink-0" />
                Real-time chat, milestone escrow &amp; dispute mediation
              </li>
            </ul>
          </button>

          <button
            type="button"
            onClick={() => setSelected('FREELANCER')}
            className={`group relative text-left rounded-2xl border p-6 transition-all cursor-pointer ${
              selected === 'FREELANCER'
                ? 'border-[#28C76F] bg-gradient-to-br from-[#28C76F]/16 via-[#1C2A2B] to-[#171C28] shadow-[0_14px_34px_rgba(40,199,111,0.18)]'
                : 'border-white/10 bg-[#171A28]/90 hover:border-[#28C76F]/50 hover:bg-[#1C2032]'
            }`}
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#28C76F]/25 to-[#00CFE8]/15 border border-[#28C76F]/40 text-[#55E392] flex items-center justify-center">
                <Code2 className="w-5 h-5" />
              </div>
              <span
                className={`h-5 w-5 rounded-full border flex items-center justify-center transition ${
                  selected === 'FREELANCER'
                    ? 'border-[#28C76F] bg-[#28C76F] text-[#0B1E13]'
                    : 'border-white/20 bg-transparent'
                }`}
              >
                {selected === 'FREELANCER' && <Check className="w-3 h-3 stroke-[3]" />}
              </span>
            </div>
            <h2 className="text-lg font-bold text-white">Freelancer Workspace</h2>
            <p className="text-xs text-[#A2A6C3] mt-1.5 leading-relaxed">
              Showcase verified skills, inspect scoped client projects before accepting, and sign clear milestone contracts.
            </p>
            <ul className="mt-4 space-y-2 text-xs text-[#CBD0EC]">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#28C76F] shrink-0" />
                Explainable AI job matches &amp; rate fit scores
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#28C76F] shrink-0" />
                Direct invitations with full scope &amp; milestones
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#28C76F] shrink-0" />
                AI Contract Advisor &amp; dual e-signature protection
              </li>
            </ul>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-[#EA5455]/45 bg-[#EA5455]/10 px-4 py-3 text-xs text-[#FCA5A5]">
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!selected || saving}
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#7367F0] to-[#5E72E4] hover:brightness-110 disabled:opacity-40 px-6 py-3 text-xs sm:text-sm font-semibold text-white shadow-[0_10px_28px_rgba(115,103,240,0.35)] transition cursor-pointer"
          >
            {saving ? 'Configuring workspace...' : 'Continue to Profile Setup'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </main>

      <footer className="relative z-10 w-full max-w-4xl mx-auto text-center text-[11px] text-[#6E7394]">
        VerifyLog — Ideas to Delivery. Every Step Verified.
      </footer>
    </div>
  );
}
