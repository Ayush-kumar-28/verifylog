import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Eye, EyeOff, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

interface AuthPageProps {
  initialMode?: 'login' | 'register';
  onBackHome?: () => void;
  onSwitchMode?: (mode: 'login' | 'register') => void;
}

export function AuthPage({
  initialMode = 'register',
  onBackHome,
  onSwitchMode,
}: AuthPageProps) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
    setInfoNote(null);
  }, [initialMode]);

  function handleModeToggle(nextMode: 'login' | 'register') {
    setMode(nextMode);
    setError(null);
    setInfoNote(null);
    onSwitchMode?.(nextMode);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoNote(null);

    if (mode === 'register' && !agreedTerms) {
      setError('Please agree to the Terms of Service and Privacy Policy of VerifyLog.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'register') {
        const fullName = `${firstName.trim()} ${lastName.trim()}`.trim();
        await register(fullName, email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const firstDetail = err.details ? Object.values(err.details).flat()[0] : null;
        setError(firstDetail ?? err.message);
      } else {
        setError('Unable to connect to VerifyLog API');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="vl-dark-theme min-h-screen w-full bg-[#0B0D14] text-white grid lg:grid-cols-2">
      {/* Left Column: Auth Form */}
      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-10">
        <div className="w-full max-w-[400px] mx-auto space-y-7">
          {/* Top Navigation / Brand Icon */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-indigo-600 flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-white" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-slate-100">
                VerifyLog
              </span>
            </div>

            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B90A5] hover:text-white transition cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Home
              </button>
            )}
          </div>

          {/* Heading & Mode Switcher */}
          <div className="space-y-2">
            <h1 className="text-[28px] font-semibold tracking-tight text-white">
              {mode === 'register' ? 'Create an account' : 'Log in to VerifyLog'}
            </h1>
            <p className="text-[13px] text-[#8B90A5]">
              {mode === 'register' ? (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => handleModeToggle('login')}
                    className="font-semibold text-white hover:text-[#8191FF] transition cursor-pointer"
                  >
                    Log in
                  </button>
                </>
              ) : (
                <>
                  Don&apos;t have an account?{' '}
                  <button
                    type="button"
                    onClick={() => handleModeToggle('register')}
                    className="font-semibold text-white hover:text-[#8191FF] transition cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              )}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div className="grid grid-cols-2 gap-3.5">
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                  aria-label="First name"
                  className="w-full rounded-xl border border-[#262934] bg-[#181A22] px-4 py-3 text-[13.5px] text-white placeholder:text-[#6E7387] focus:border-[#6A7BFF] focus:bg-[#1C1E28] focus:outline-none transition"
                />
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last name"
                  aria-label="Last name"
                  className="w-full rounded-xl border border-[#262934] bg-[#181A22] px-4 py-3 text-[13.5px] text-white placeholder:text-[#6E7387] focus:border-[#6A7BFF] focus:bg-[#1C1E28] focus:outline-none transition"
                />
              </div>
            )}

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              aria-label="Email"
              className="w-full rounded-xl border border-[#262934] bg-[#181A22] px-4 py-3 text-[13.5px] text-white placeholder:text-[#6E7387] focus:border-[#6A7BFF] focus:bg-[#1C1E28] focus:outline-none transition"
            />

            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                aria-label="Password"
                className="w-full rounded-xl border border-[#262934] bg-[#181A22] pl-4 pr-11 py-3 text-[13.5px] text-white placeholder:text-[#6E7387] focus:border-[#6A7BFF] focus:bg-[#1C1E28] focus:outline-none transition"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6E7387] hover:text-slate-200 transition cursor-pointer"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {mode === 'register' && (
              <label className="flex items-center gap-3 pt-1 cursor-pointer select-none">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={agreedTerms}
                  onClick={() => setAgreedTerms((prev) => !prev)}
                  className={`h-4 w-4 rounded flex items-center justify-center border transition shrink-0 cursor-pointer ${
                    agreedTerms
                      ? 'bg-[#6A7BFF] border-[#6A7BFF] text-white'
                      : 'bg-[#14161D] border-[#2E3240]'
                  }`}
                >
                  {agreedTerms && <Check className="w-3 h-3 stroke-[3]" />}
                </button>
                <span className="text-[12px] text-[#7D8296]">
                  I agree to the{' '}
                  <span className="text-[#A8AEBF]">Terms of Service</span> and{' '}
                  <span className="text-[#A8AEBF]">Privacy Policy</span> of VerifyLog
                </span>
              </label>
            )}

            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
                {error}
              </div>
            )}

            {infoNote && (
              <div className="rounded-xl border border-[#343A52] bg-[#171A26] px-3.5 py-2.5 text-xs text-[#B3B9D4]">
                {infoNote}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 py-3 text-[13.5px] font-semibold text-white transition-colors cursor-pointer mt-2"
            >
              {submitting
                ? 'Please wait...'
                : mode === 'register'
                  ? 'Create account'
                  : 'Log in'}
            </button>
          </form>

          {/* Divider */}
          <div className="flex items-center gap-3 text-[11px] text-[#6E7387]">
            <div className="h-px flex-1 bg-[#222530]" />
            <span>or</span>
            <div className="h-px flex-1 bg-[#222530]" />
          </div>

          {/* Google Sign-In Option */}
          <button
            type="button"
            onClick={() =>
              setInfoNote(
                'Google sign-in is coming soon. Please use your email and password above to continue.',
              )
            }
            className="w-full rounded-xl border border-[#262934] bg-[#181A22] hover:bg-[#1E212B] py-3 flex items-center justify-center gap-2.5 text-[13px] font-medium text-[#D5D8E4] transition cursor-pointer"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5.04c1.64 0 3.12.56 4.28 1.66l3.2-3.2C17.53 1.69 14.96.6 12 .6 7.36.6 3.36 3.26 1.4 7.14l3.73 2.9C6.02 7.26 8.76 5.04 12 5.04z"
              />
              <path
                fill="#4285F4"
                d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.74-2.4 3.58l3.72 2.89c2.18-2.01 3.7-4.97 3.7-8.71z"
              />
              <path
                fill="#FBBC05"
                d="M5.13 14.96a7.17 7.17 0 0 1 0-4.92L1.4 7.14a11.98 11.98 0 0 0 0 10.72l3.73-2.9z"
              />
              <path
                fill="#34A853"
                d="M12 23.4c3.24 0 5.96-1.07 7.95-2.91l-3.72-2.89c-1.08.73-2.46 1.16-4.23 1.16-3.24 0-5.98-2.22-6.87-5.2L1.4 16.46C3.36 20.34 7.36 23.4 12 23.4z"
              />
            </svg>
            Sign in with Google
          </button>
        </div>
      </div>

      {/* Right Column: Quiet Product Showcase Panel */}
      <div className="hidden lg:flex p-5 xl:p-7">
        <div className="relative w-full h-full min-h-[620px] rounded-2xl border border-white/[0.08] bg-[#10131E] flex flex-col justify-between p-10 xl:p-14">
          <div className="space-y-3 max-w-md">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
              Verified Delivery Workflow
            </span>
            <h2 className="text-2xl xl:text-[28px] font-semibold leading-snug tracking-tight text-white">
              Structured contracts, milestone proofs, and protected escrow.
            </h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Every project moves through scoped requirements, role-based hiring, dual-signed agreements, and evidence-backed payouts.
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#151927] p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-white/[0.06] pb-3.5">
              <div>
                <div className="font-mono text-[11px] text-slate-400">VL-CTR-48A1</div>
                <div className="text-sm font-semibold text-white mt-0.5">
                  Marketplace Backend &amp; Escrow API
                </div>
              </div>
              <span className="rounded-md bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                Active Contract
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-lg bg-[#0D1019] border border-white/[0.05] px-3.5 py-2.5">
                <div>
                  <div className="font-medium text-slate-200">Milestone 01 · Database Schema</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Approved &amp; released</div>
                </div>
                <span className="font-semibold tabular-nums text-emerald-400">$1,600</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-[#0D1019] border border-white/[0.05] px-3.5 py-2.5">
                <div>
                  <div className="font-medium text-slate-200">Milestone 02 · Payout &amp; Verification</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Escrow held · Awaiting sign-off</div>
                </div>
                <span className="font-semibold tabular-nums text-slate-200">$2,400</span>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
              <span>Dual e-signed · Audit trail enabled</span>
              <span className="text-slate-300 font-medium tabular-nums">Total: USD 4,000</span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-slate-500 border-t border-white/[0.06] pt-5">
            <span>Single freelancers &amp; multi-role teams</span>
            <span>Automated escrow ledger</span>
          </div>
        </div>
      </div>
    </div>
  );
}
