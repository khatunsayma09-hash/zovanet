import { BellRing, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import {
  enableNotifications,
  notifyPermission,
  type NotifyPermission,
} from '@/lib/zova/push-client'
import { useZova } from '@/lib/zova/store'

const DISMISS_KEY = 'zova-notify-prompt-dismissed'

/**
 * Asks the user to turn on browser notifications so they hear about new
 * messages and calls. Browsers only allow the permission prompt after a tap.
 */
export function NotificationPrompt() {
  const { prefs, setPref } = useZova()
  const [perm, setPerm] = useState<NotifyPermission>('unsupported')
  const [dismissed, setDismissed] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    // Browser-only APIs are read after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPerm(notifyPermission())
    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0)
      setDismissed(Date.now() < until)
    } catch {
      setDismissed(false)
    }
  }, [])

  if (dismissed || perm !== 'default') return null

  const close = () => {
    setDismissed(true)
    try {
      // Ask again in 3 days.
      localStorage.setItem(
        DISMISS_KEY,
        String(Date.now() + 3 * 24 * 60 * 60 * 1000),
      )
    } catch {
      /* ignore */
    }
  }

  const turnOn = async () => {
    setBusy(true)
    const result = await enableNotifications()
    if (result === 'granted' && !prefs.push) setPref('push', true)
    setBusy(false)
    setPerm(result)
  }

  return (
    <div
      role="region"
      aria-label="Turn on notifications"
      className="absolute inset-x-3 top-3 z-40 flex items-start gap-3 rounded-2xl border bg-card p-3 shadow-lg"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary-soft text-primary">
        <BellRing className="size-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Turn on notifications</p>
        <p className="text-xs text-muted-foreground">
          Know right away when a message or call arrives, even when ZOVA is in
          the background.
        </p>
        <div className="mt-2 flex gap-2">
          <Button size="sm" onClick={() => void turnOn()} disabled={busy}>
            Turn on
          </Button>
          <Button size="sm" variant="ghost" onClick={close}>
            Not now
          </Button>
        </div>
      </div>
      <button
        type="button"
        onClick={close}
        aria-label="Dismiss"
        className="rounded-full p-1 text-muted-foreground hover:bg-muted"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}
