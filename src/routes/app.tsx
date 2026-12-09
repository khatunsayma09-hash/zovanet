import { logout } from '@netlify/identity'
import {
  Outlet,
  createFileRoute,
  redirect,
  useRouter,
  useRouterState,
} from '@tanstack/react-router'
import { AtSign, Loader2 } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CallOverlay } from '@/components/zova/call-overlay'
import { InstallPrompt } from '@/components/zova/install-prompt'
import { ZovaLogo } from '@/components/zova/logo'
import { SplashScreen } from '@/components/zova/splash-screen'
import { NotificationPrompt } from '@/components/zova/notification-prompt'
import { createProfile, getSession } from '@/lib/zova/api.functions'
import { ZovaProvider } from '@/lib/zova/store'

export const Route = createFileRoute('/app')({
  head: () => ({ meta: [{ title: 'ZOVA · Chats' }] }),
  beforeLoad: async () => {
    const session = await getSession()
    if (!session.user) throw redirect({ to: '/login' })
    return { session: { user: session.user, profile: session.profile } }
  },
  component: AppShell,
})

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="zova-app fixed inset-0 flex justify-center bg-background">
      <div className="relative flex h-full w-full max-w-[520px] flex-col overflow-hidden bg-card sm:border-x sm:shadow-[0_0_60px_rgb(0_0_0/0.06)]">
        {children}
      </div>
    </div>
  )
}

function AppShell() {
  const { session } = Route.useRouteContext()

  if (!session.profile) {
    return (
      <Frame>
        <Onboarding
          defaultName={session.user.name}
          email={session.user.email}
        />
      </Frame>
    )
  }

  return (
    <ZovaProvider key={session.profile.id} initialMe={session.profile}>
      <Frame>
        <Screen />
        <NotificationPrompt />
        <InstallPrompt />
        <CallOverlay />
      </Frame>
      <SplashScreen />
    </ZovaProvider>
  )
}

/** Each screen slides in like a native app page when you navigate. */
function Screen() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return (
    <div
      key={pathname}
      className="zova-screen relative flex min-h-0 flex-1 flex-col"
    >
      <Outlet />
    </div>
  )
}

function Onboarding({
  defaultName,
  email,
}: {
  defaultName: string
  email: string
}) {
  const router = useRouter()
  const lower = email.trim().toLowerCase()
  const official = lower === 'moniyaurfan@gmail.com'
  const founder = lower === 'khatunsayma09@gmail.com'
  const suggested = official
    ? 'zova'
    : founder
      ? 'urfanansari'
      : (defaultName || email.split('@')[0] || '')
          .toLowerCase()
          .replace(/[^a-z0-9_.]/g, '')
          .slice(0, 20)
  const [name, setName] = useState(
    official ? 'ZOVA' : founder ? 'Urfan Ansari' : defaultName,
  )
  const [username, setUsername] = useState(suggested)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <main className="zova-scroll flex flex-1 flex-col justify-center overflow-y-auto px-6 py-10">
      <ZovaLogo className="mx-auto size-20" />
      <h1 className="mt-6 text-center text-2xl font-bold tracking-tight">
        Set up your profile
      </h1>
      <p className="mt-1.5 text-center text-sm text-muted-foreground">
        Pick the @username people will use to find you on ZOVA.
      </p>
      <form
        className="mt-8 space-y-4"
        onSubmit={async (e) => {
          e.preventDefault()
          setPending(true)
          setError(null)
          try {
            await createProfile({ data: { name, username } })
            await router.invalidate()
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : 'Could not save your profile.',
            )
          } finally {
            setPending(false)
          }
        }}
      >
        <fieldset disabled={pending} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="ob-name">Display name</Label>
            <Input
              id="ob-name"
              value={name}
              maxLength={40}
              required
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ob-user">Username</Label>
            <div className="relative">
              <AtSign className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="ob-user"
                value={username}
                maxLength={24}
                minLength={3}
                required
                className="pl-9"
                autoCapitalize="none"
                autoCorrect="off"
                onChange={(e) =>
                  setUsername(
                    e.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, ''),
                  )
                }
              />
            </div>
            <p className="text-xs text-muted-foreground">
              3–24 letters, numbers, dots or underscores.
            </p>
          </div>
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              {error}
            </p>
          )}
          <Button type="submit" className="h-11 w-full rounded-xl">
            {pending && (
              <Loader2 className="animate-spin motion-reduce:animate-none" />
            )}
            Continue
          </Button>
        </fieldset>
      </form>
      <button
        type="button"
        className="mt-6 text-center text-sm text-muted-foreground hover:text-foreground"
        onClick={async () => {
          await logout().catch(() => {})
          window.location.href = '/'
        }}
      >
        Not you? Log out
      </button>
    </main>
  )
}
