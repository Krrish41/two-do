import React, { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  LockIcon,
  MailIcon,
  ChevronRightIcon,
} from '../components/icons'
import { Appearing } from '../components/common/Appearing'
import { LoginCards } from '../components/common/LoginCards'
import { GlassButton } from '../components/glass/GlassButton'
import { GlassInput } from '../components/glass/GlassInput'
import { ThemeToggle } from '../components/layout/ThemeToggle'
import { useHasSidebar } from '../hooks/useHasSidebar'
import { openDemo } from '../lib/demo'
import { useAuthStore, type SignInFailure } from '../stores/authStore'

// One message for every wrong login, so it does not reveal which accounts exist
const FAILURE_MESSAGES: Record<SignInFailure, string> = {
  credentials: 'Invalid email or password.',
  'rate-limit': 'Too many attempts. Please wait a moment and try again.',
  network: "Couldn't reach the server. Check your connection and try again.",
}

function getEmailError(email: string): string | undefined {
  if (!email.trim()) return 'Please enter your email address.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return 'An email address looks like name@example.com.'
}

export const LoginPage: React.FC = () => {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const emailRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)
  /** Nobody is told what is missing before they want to sign in. */
  const [isChecked, setIsChecked] = useState(false)
  const emailError = getEmailError(email)
  const passwordError = password.trim() ? undefined : 'Please enter your password.'
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const signIn = useAuthStore((s) => s.signIn)
  const isWide = useHasSidebar()

  const navigate = useNavigate()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMessage(null)

    const firstWrong = emailError ? emailRef : passwordError ? passwordRef : null
    setIsChecked(firstWrong !== null)
    if (firstWrong) {
      firstWrong.current?.focus()
      return
    }

    setLoading(true)

    const failure = await signIn(email.trim(), password)
    if (!failure) {
      navigate('/today', { replace: true })
      return
    }
    setErrorMessage(FAILURE_MESSAGES[failure])
    setLoading(false)
  }

  return (
    <div className="min-h-screen relative flex items-center justify-center p-4 overflow-hidden select-none">
      {isWide && <LoginCards />}

      {/* Centered Glass Login Card */}
      <Appearing from="translateY(16px) scale(0.97)" className="w-full max-w-md relative z-10">
        <div className="glass-panel-elevated relative p-8 sm:p-10 shadow-2xl">
          {/* Single, Clean Theme Toggle at Card Top-Right */}
          <div className="absolute top-5 right-5 z-20">
            <ThemeToggle />
          </div>

          {/* Logo & App Rebrand Header */}
          <div className="flex flex-col items-center text-center mb-8">
            <div className="relative mb-3">
              <img
                src="./logo.svg"
                alt="Two-Do"
                className="w-16 h-16 drop-shadow-md"
              />
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">Two-Do</h1>
            <p className="text-xs sm:text-sm text-ink-muted mt-1 max-w-xs font-semibold">
              Yours, mine, ours.
            </p>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <Appearing
              role="alert"
              from="translateY(-8px)"
              className="mb-5 p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-2.5 shadow-xs"
            >
              <span className="text-base flex-shrink-0">⚠️</span>
              <span>{errorMessage}</span>
            </Appearing>
          )}

          {/* Login Form */}
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-bold text-ink-muted uppercase tracking-wider mb-1.5 ml-1"
              >
                Email
              </label>
              <GlassInput
                ref={emailRef}
                error={isChecked ? emailError : undefined}
                id="login-email"
                type="email"
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                icon={<MailIcon size={18} />}
                required
                autoComplete="email"
              />
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-bold text-ink-muted uppercase tracking-wider mb-1.5 ml-1"
              >
                Password
              </label>
              <GlassInput
                ref={passwordRef}
                error={isChecked ? passwordError : undefined}
                id="login-password"
                type="password"
                placeholder="Your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                icon={<LockIcon size={18} />}
                required
                autoComplete="current-password"
              />
            </div>

            <GlassButton
              id="login-submit-button"
              type="submit"
              disabled={loading}
              className="w-full mt-3 h-[52px] font-extrabold sm:text-base tracking-wide"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  <span>Signing In...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ChevronRightIcon size={18} />
                </>
              )}
            </GlassButton>

            {/* For visitors: the app with sample lists */}
            <GlassButton
              type="button"
              variant="secondary"
              disabled={loading}
              onClick={openDemo}
              className="w-full h-[52px] font-extrabold sm:text-base tracking-wide"
            >
              Look around first
            </GlassButton>
          </form>

          {/* Privacy Footnote */}
          <div className="mt-8 pt-4 border-t border-glass-border-subtle text-center">
            <p className="text-[11px] text-ink-subtle font-semibold">
              Only the two of you can sign in here.
            </p>
          </div>
        </div>
      </Appearing>
    </div>
  )
}
