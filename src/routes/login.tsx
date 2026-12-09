import {
  AuthError,
  MissingIdentityError,
  login,
  requestPasswordRecovery,
  signup,
} from '@netlify/identity'
import {
  Link,
  createFileRoute,
  redirect,
  useRouter,
} from '@tanstack/react-router'
import { Loader2, MailCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ZovaLogo } from '@/components/zova/logo'
import { cn } from '@/lib/utils'
import { getSession } from '@/lib/zova/api.functions'

export const Route = createFileRoute('/login')({
  head: () => ({ meta: [{ title: 'ZOVA · Log in or sign up' }] }),
  beforeLoad: async () => {
    const s = await getSession()
    if (s.user) throw redirect({ to: '/app' })
  },
  component: LoginPage,
})

type Mode = 'login' | 'signup' | 'forgot'

function describe(error: unknown, mode: Mode) {
  if (error instanceof MissingIdentityError) {
    return 'Accounts are not available right now. Please try again shortly.'
  }
  if (error instanceof AuthError) {
    const msg = error.message.toLowerCase()
    if (msg.includes('not confirmed')) {
      return 'Please confirm your email first — check your inbox for the link.'
    }
    if (error.status === 401 || error.status === 400) {
      return mode === 'login' ? 'Wrong email or password.' : error.message
    }
    if (error.status === 403) return 'Sign-ups are closed right now.'
    if (error.status === 422) {
      return msg.includes('already')
        ? 'An account with this email already exists. Log in instead.'
        : 'Check your email and use a password of at least 8 characters.'
    }
    if (error.status === 429)
      return 'Too many attempts. Wait a minute and try again.'
    return error.message
  }
  return 'Something went wrong. Check your connection and try again.'
}

function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('login')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<{
    email: string
    kind: 'confirm' | 'reset'
  } | null>(null)

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (pending) return
    const f = new FormData(e.currentTarget)
    const email = String(f.get('email') ?? '').trim()
    const password = String(f.get('password') ?? '')
    const name = String(f.get('name') ?? '').trim()
    setError(null)
    if (mode === 'signup' && password.length < 8) {
      setError('Use a password of at least 8 characters.')
      return
    }
    setPending(true)
    try {
      if (mode === 'login') {
        await login(email, password)
        await router.invalidate()
        await router.navigate({ to: '/app' })
      } else if (mode === 'signup') {
        const user = await signup(email, password, { full_name: name })
        if (user.confirmedAt) {
          await router.invalidate()
          await router.navigate({ to: '/app' })
        } else {
          setSentTo({ email, kind: 'confirm' })
        }
      } else {
        await requestPasswordRecovery(email)
        setSentTo({ email, kind: 'reset' })
      }
    } catch (err) {
      setError(describe(err, mode))
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[radial-gradient(ellipse_at_top,var(--primary-soft),var(--background)_60%)] px-4 py-12">
      <div className="w-full max-w-sm">
        <Link to="/" className="mx-auto mb-8 flex w-fit items-center gap-2.5">
          <ZovaLogo alt="" className="size-12" />
          <span className="text-2xl font-extrabold tracking-tight">ZOVA</span>
        </Link>

        <div className="rounded-[28px] border bg-card p-6 shadow-[0_12px_40px_rgb(0_0_0/0.08)] sm:p-8">
          {sentTo ? (
            <div className="text-center" role="status">
              <MailCheck className="mx-auto size-12 text-primary" />
              <h1 className="mt-4 text-xl font-bold">Check your email</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {sentTo.kind === 'confirm'
                  ? 'We sent a confirmation link to '
                  : 'We sent a password reset link to '}
                <span className="font-medium text-foreground">
                  {sentTo.email}
                </span>
                .
                {sentTo.kind === 'confirm'
                  ? ' Open it to activate your ZOVA account.'
                  : ' Open it to choose a new password.'}
              </p>
              <Button
                variant="outline"
                className="mt-6 w-full"
                onClick={() => {
                  setSentTo(null)
                  setMode('login')
                }}
              >
                Back to log in
              </Button>
            </div>
          ) : (
            <>
              <h1 className="text-center text-2xl font-bold tracking-tight">
                {mode === 'login'
                  ? 'Welcome back'
                  : mode === 'signup'
                    ? 'Create your account'
                    : 'Reset your password'}
              </h1>
              <p className="mt-1.5 text-center text-sm text-muted-foreground">
                {mode === 'forgot'
                  ? "Enter your email and we'll send you a reset link."
                  : 'Connect. Chat. Call. Share.'}
              </p>

              {mode !== 'forgot' && (
                <div
                  className="mt-6 grid grid-cols-2 rounded-full bg-muted p-1"
                  role="tablist"
                  aria-label="Account"
                >
                  {(['login', 'signup'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="tab"
                      aria-selected={mode === m}
                      onClick={() => {
                        setMode(m)
                        setError(null)
                      }}
                      className={cn(
                        'rounded-full py-2 text-sm font-semibold transition-colors motion-reduce:transition-none',
                        mode === m
                          ? 'bg-card text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {m === 'login' ? 'Log in' : 'Sign up'}
                    </button>
                  ))}
                </div>
              )}

              <form
                onSubmit={submit}
                className="mt-6 space-y-4"
                noValidate={false}
              >
                <fieldset disabled={pending} className="space-y-4">
                  {mode === 'signup' && (
                    <div className="space-y-1.5">
                      <Label htmlFor="name">Your name</Label>
                      <Input
                        id="name"
                        name="name"
                        autoComplete="name"
                        required
                        maxLength={40}
                      />
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      required
                    />
                  </div>
                  {mode !== 'forgot' && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => {
                              setMode('forgot')
                              setError(null)
                            }}
                            className="text-xs font-medium text-primary hover:underline"
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <Input
                        id="password"
                        name="password"
                        type="password"
                        autoComplete={
                          mode === 'login' ? 'current-password' : 'new-password'
                        }
                        minLength={mode === 'signup' ? 8 : undefined}
                        required
                      />
                      {mode === 'signup' && (
                        <p className="text-xs text-muted-foreground">
                          At least 8 characters.
                        </p>
                      )}
                    </div>
                  )}
                  {error && (
                    <p
                      role="alert"
                      className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
                    >
                      {error}
                    </p>
                  )}
                  <Button
                    type="submit"
                    className="h-11 w-full rounded-xl text-[15px]"
                  >
                    {pending && (
                      <Loader2 className="animate-spin motion-reduce:animate-none" />
                    )}
                    {mode === 'login'
                      ? pending
                        ? 'Logging in…'
                        : 'Log in'
                      : mode === 'signup'
                        ? pending
                          ? 'Creating account…'
                          : 'Create account'
                        : pending
                          ? 'Sending…'
                          : 'Send reset link'}
                  </Button>
                </fieldset>
              </form>

              {mode === 'forgot' && (
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="mt-4 w-full text-center text-sm font-medium text-primary hover:underline"
                >
                  Back to log in
                </button>
              )}
            </>
          )}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          By continuing you agree to use ZOVA kindly and respectfully.
        </p>
      </div>
    </main>
  )
}
