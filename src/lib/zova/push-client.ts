import {
  getPushPublicKey,
  removePushSubscription,
  savePushSubscription,
} from './api.functions'

/** Browser notification permission, or 'unsupported'. */
export type NotifyPermission = NotificationPermission | 'unsupported'

export function notifyPermission(): NotifyPermission {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported'
  }
  return Notification.permission
}

function pushSupported() {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window
  )
}

let registration: Promise<ServiceWorkerRegistration | null> | null = null

/** Registers the ZOVA service worker once. */
export function getRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!registration) {
    registration =
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker
            .register('/sw.js', { scope: '/' })
            .then(() => navigator.serviceWorker.ready)
            .catch(() => null)
        : Promise.resolve(null)
  }
  return registration
}

function keyToBytes(base64: string) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4))
    .replace(/-/g, '+')
    .replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

/**
 * Subscribes this browser to Web Push and saves the subscription, so
 * messages and calls notify even when ZOVA is closed. Needs permission.
 */
export async function subscribePush(): Promise<boolean> {
  if (!pushSupported() || notifyPermission() !== 'granted') return false
  const reg = await getRegistration()
  if (!reg) return false
  try {
    let sub = await reg.pushManager.getSubscription()
    if (!sub) {
      const { publicKey } = await getPushPublicKey()
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(publicKey),
      })
    }
    const json = sub.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return false
    await savePushSubscription({
      data: {
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
      },
    })
    return true
  } catch {
    return false
  }
}

export async function unsubscribePush() {
  if (!pushSupported()) return
  const reg = await getRegistration()
  const sub = await reg?.pushManager.getSubscription()
  if (!sub) return
  await removePushSubscription({ data: { endpoint: sub.endpoint } }).catch(
    () => {},
  )
  await sub.unsubscribe().catch(() => false)
}

/** Asks for permission (call from a click) and turns on push. */
export async function enableNotifications(): Promise<NotifyPermission> {
  const current = notifyPermission()
  if (current === 'unsupported') return current
  const result =
    current === 'default' ? await Notification.requestPermission() : current
  if (result === 'granted') await subscribePush()
  return result
}

/** Shows a notification from the open page (via the service worker when possible). */
export async function showLocalNotification(opts: {
  title: string
  body: string
  tag: string
  url: string
  call?: boolean
}) {
  if (notifyPermission() !== 'granted') return
  const options: NotificationOptions & {
    renotify?: boolean
    vibrate?: number[]
  } = {
    body: opts.body,
    tag: opts.tag,
    renotify: true,
    icon: '/icons/zova-192.png',
    badge: '/icons/zova-96.png',
    requireInteraction: !!opts.call,
    vibrate: opts.call ? [400, 200, 400] : [200, 100, 200],
    data: { url: opts.url },
  }
  try {
    const reg = await getRegistration()
    if (reg) {
      await reg.showNotification(opts.title, options)
      return
    }
  } catch {
    /* fall back below */
  }
  try {
    const n = new Notification(opts.title, options)
    n.onclick = () => {
      window.focus()
      window.location.assign(opts.url)
      n.close()
    }
  } catch {
    /* not supported in this context (e.g. Android without a worker) */
  }
}
