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
    <div className="min-h-screen w-full bg-[#0C0D12] text-white grid lg:grid-cols-2">
      {/* Left Column: Auth Form */}
      <div className="flex flex-col justify-center px-6 sm:px-12 lg:px-16 py-10">
        <div className="w-full max-w-[420px] mx-auto space-y-7">
          {/* Top Navigation / Brand Icon */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-[#8191FF] via-[#6576FF] to-[#5260F2] flex items-center justify-center shadow-[0_8px_24px_rgba(99,115,255,0.45)]">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <span className="text-sm font-semibold tracking-wide text-slate-200">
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
              className="w-full rounded-xl bg-gradient-to-r from-[#7F90FF] via-[#697BFF] to-[#5664F2] hover:brightness-110 disabled:opacity-50 py-3.5 text-[13.5px] font-semibold text-white shadow-[0_10px_28px_rgba(99,115,255,0.34)] transition cursor-pointer mt-2"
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

      {/* Right Column: Spotlight Showcase Panel */}
      <div className="hidden lg:flex p-5 xl:p-7">
        <div className="relative w-full h-full min-h-[620px] rounded-[24px] border border-[#242733] bg-[#111319] overflow-hidden flex flex-col justify-between p-10 xl:p-14 shadow-[0_24px_80px_rgba(0,0,0,0.6)]">
          {/* Top Spotlight Fixture & Radial Cone */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[520px] h-[420px]"
            style={{
              background:
                'radial-gradient(ellipse at 50% 0%, rgba(190, 202, 255, 0.36) 0%, rgba(125, 140, 225, 0.14) 36%, rgba(17, 19, 25, 0) 74%)',
            }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[360px] h-5 bg-gradient-to-b from-[#2A2E3D] to-[#1A1D27] border-b border-white/15 rounded-b-xl opacity-80"
          />

          {/* Top-center spacer + Showcase Text */}
          <div className="relative z-10 mt-28 space-y-5 max-w-md">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#111319] bg-gradient-to-br from-amber-300 to-orange-500 text-[10px] font-bold text-white">
                  AM
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#111319] bg-gradient-to-br from-indigo-400 to-violet-600 text-[10px] font-bold text-white">
                  SR
                </span>
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full border-2 border-[#111319] bg-gradient-to-br from-emerald-400 to-teal-600 text-[10px] font-bold text-white">
                  KL
                </span>
              </div>
              <span className="text-xs font-medium text-[#A2A8BC]">
                Join 200+ users on VerifyLog
              </span>
            </div>

            <h2 className="text-[28px] xl:text-[32px] font-medium leading-[1.24] tracking-tight text-white">
              Keep track of all that goes on in your business!
            </h2>

            <p className="text-sm text-[#7E8499]">
              Make sure you achieve your goals today
            </p>
          </div>

          {/* Bottom Geometric 3D-lit Hexagons */}
          <svg
            viewBox="0 0 600 280"
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 w-full h-[270px] opacity-95"
            preserveAspectRatio="xMidYMax slice"
          >
            <defs>
              <linearGradient id="hexFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#262A36" />
                <stop offset="100%" stopColor="#13151C" />
              </linearGradient>
              <linearGradient id="hexStroke" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4A5168" stopOpacity="0.65" />
                <stop offset="100%" stopColor="#1A1D26" stopOpacity="0.1" />
              </linearGradient>
            </defs>

            {/* Left large polygon */}
            <polygon
              points="-10,120 75,155 75,260 -10,280"
              fill="url(#hexFill)"
              stroke="url(#hexStroke)"
              strokeWidth="1.2"
            />
            {/* Small upper-mid hexagon */}
            <polygon
              points="265,92 315,120 315,176 265,204 215,176 215,120"
              fill="url(#hexFill)"
              stroke="url(#hexStroke)"
              strokeWidth="1.2"
            />
            {/* Medium lower-left hexagon */}
            <polygon
              points="145,158 205,192 205,260 145,292 85,260 85,192"
              fill="url(#hexFill)"
              stroke="url(#hexStroke)"
              strokeWidth="1.2"
            />
            {/* Bottom center hexagon */}
            <polygon
              points="310,208 380,244 380,310 240,310 240,244"
              fill="url(#hexFill)"
              stroke="url(#hexStroke)"
              strokeWidth="1.2"
            />
            {/* Right large polygon */}
            <polygon
              points="520,108 610,152 610,280 445,280 445,152"
              fill="url(#hexFill)"
              stroke="url(#hexStroke)"
              strokeWidth="1.2"
            />
            {/* Bottom-right mid hexagon */}
            <polygon
              points="455,178 540,224 540,300 370,300 370,224"
              fill="url(#hexFill)"
              stroke="url(#hexStroke)"
              strokeWidth="1.2"
            />
          </svg>
        </div>
      </div>
    </div>
  );
}
