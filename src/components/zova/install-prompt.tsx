import { Share, X } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { ZovaLogo } from '@/components/zova/logo'
import { promptInstall, usePwa } from '@/lib/zova/pwa'

const DISMISS_KEY = 'zova-install-dismissed'

/**
 * Offers to install ZOVA on the home screen so it opens full-screen like a
 * native app. Uses the browser install prompt where available (Android,
 * desktop Chrome/Edge) and shows Add to Home Screen steps on iPhone.
 */
export function InstallPrompt() {
  const { canPrompt, installed, platform } = usePwa()
  const ios = platform === 'ios'
  const [ready, setReady] = useState(false)
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    let dismissed = false
    try {
      dismissed = Date.now() < Number(localStorage.getItem(DISMISS_KEY) || 0)
    } catch {
      /* ignore */
    }
    if (dismissed) return
    // Let the notification prompt have its turn first.
    const t = window.setTimeout(() => setReady(true), ios ? 4000 : 1500)
    return () => window.clearTimeout(t)
  }, [ios])

  if (!ready || hidden || installed || (!canPrompt && !ios)) return null

  const close = () => {
    setHidden(true)
    try {
      localStorage.setItem(
        DISMISS_KEY,
        String(Date.now() + 7 * 24 * 60 * 60 * 1000),
      )
    } catch {
      /* ignore */
    }
  }

  const install = async () => {
    const ok = await promptInstall()
    if (!ok) close()
  }

  return (
    <div
      role="region"
      aria-label="Install ZOVA"
      className="animate-zova-rise absolute inset-x-3 bottom-[calc(80px+env(safe-area-inset-bottom))] z-40 flex items-center gap-3 rounded-2xl border bg-card/95 p-3 shadow-xl backdrop-blur-xl motion-reduce:animate-none"
    >
      <ZovaLogo alt="" className="size-11" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Install the ZOVA app</p>
        {ios ? (
          <p className="text-xs text-muted-foreground">
            Tap{' '}
            <Share
              className="inline size-3.5 align-[-2px]"
              aria-label="Share"
            />{' '}
            then <span className="font-medium">Add to Home Screen</span>.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Full screen, faster, and on your home screen.
          </p>
        )}
      </div>
      {!ios && (
        <Button
          size="sm"
          className="rounded-full"
          onClick={() => void install()}
        >
          Install
        </Button>
      )}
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
