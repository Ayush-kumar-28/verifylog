import { useState } from 'react';
import { Briefcase, Code2, LogOut, ArrowRight } from 'lucide-react';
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
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="w-full max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs uppercase tracking-wider text-indigo-400 font-semibold">
              Step 2 of Onboarding
            </p>
            <h1 className="text-2xl font-bold text-white mt-1">
              Welcome, {user?.fullName}. Select your VerifiedLog role
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              In v1, each account uses one dedicated role so your dashboard and AI workflows fit your work.
            </p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>

        <div className="grid md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setSelected('CLIENT')}
            className={`text-left rounded-2xl border p-6 transition ${
              selected === 'CLIENT'
                ? 'border-indigo-500 bg-indigo-500/10'
                : 'border-slate-800 bg-slate-900 hover:border-slate-700'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center mb-4">
              <Briefcase className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-white">Client</h2>
            <p className="text-sm text-slate-400 mt-2">
              Describe ideas in plain language, generate structured project briefs with AI, hire
              matched freelancers, own your GitHub repository, and verify milestones before paying.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setSelected('FREELANCER')}
            className={`text-left rounded-2xl border p-6 transition ${
              selected === 'FREELANCER'
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-slate-800 bg-slate-900 hover:border-slate-700'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center mb-4">
              <Code2 className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-semibold text-white">Freelancer</h2>
            <p className="text-sm text-slate-400 mt-2">
              Showcase verified skills and portfolio, receive explainable AI job matches, sign
              clear milestone agreements, submit deliverables with evidence, and get paid fairly.
            </p>
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-300">
            {error}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            disabled={!selected || saving}
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 px-6 py-2.5 text-sm font-semibold text-white transition"
          >
            {saving ? 'Saving role...' : 'Continue to Profile Setup'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
