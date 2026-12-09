import { useSyncExternalStore } from 'react'

/** Chrome/Edge/Android install prompt event. */
export type InstallEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type Platform = 'ios' | 'android' | 'desktop'

export type PwaState = {
  /** Browser's install dialog is ready to open. */
  canPrompt: boolean
  /** Already running as the installed app (or installed this session). */
  installed: boolean
  platform: Platform
}

const SERVER_STATE: PwaState = {
  canPrompt: false,
  installed: false,
  platform: 'desktop',
}

let deferred: InstallEvent | null = null
let state: PwaState = SERVER_STATE
let started = false
const listeners = new Set<() => void>()

function emit(next: Partial<PwaState>) {
  state = { ...state, ...next }
  for (const l of listeners) l()
}

function detectPlatform(): Platform {
  const ua = navigator.userAgent
  if (
    /iphone|ipad|ipod/i.test(ua) ||
    (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
  ) {
    return 'ios'
  }
  if (/android/i.test(ua)) return 'android'
  return 'desktop'
}

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  )
}

/**
 * Starts PWA support once per page: registers the service worker (offline
 * support + notifications) and captures the browser's install prompt so any
 * screen can offer "Install ZOVA" later.
 */
export function startPwa() {
  if (started || typeof window === 'undefined') return
  started = true
  state = {
    canPrompt: false,
    installed: isStandalone(),
    platform: detectPlatform(),
  }
  for (const l of listeners) l()

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    deferred = e as InstallEvent
    emit({ canPrompt: true })
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    emit({ canPrompt: false, installed: true })
  })

  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .catch(() => undefined)
  }
}

/** Opens the browser install dialog. Resolves true if the user accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred
  if (!e) return false
  deferred = null
  emit({ canPrompt: false })
  await e.prompt()
  const choice = await e.userChoice.catch(() => null)
  const ok = choice?.outcome === 'accepted'
  if (ok) emit({ installed: true })
  return ok
}

function subscribe(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function usePwa(): PwaState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => SERVER_STATE,
  )
}
