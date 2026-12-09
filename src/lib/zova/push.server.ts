import { getStore } from '@netlify/blobs'
import { eq, inArray } from 'drizzle-orm'
import webpush from 'web-push'

import { db } from '../../../db/index.js'
import { pushSubscriptions } from '../../../db/schema.js'

type VapidKeys = { publicKey: string; privateKey: string }

let cached: VapidKeys | null = null

/**
 * VAPID keys identify this site to browser push services. They are created
 * once and kept in Blobs so every server instance and deploy shares them.
 */
export async function getVapidKeys(): Promise<VapidKeys> {
  if (cached) return cached
  const store = getStore({ name: 'zova-config', consistency: 'strong' })
  const existing = (await store.get('vapid-keys', {
    type: 'json',
  })) as VapidKeys | null
  if (existing?.publicKey && existing.privateKey) {
    cached = existing
    return existing
  }
  const fresh = webpush.generateVAPIDKeys()
  // Only write if nobody else created keys in the meantime.
  await store.setJSON('vapid-keys', fresh, { onlyIfNew: true }).catch(() => {})
  const saved = (await store.get('vapid-keys', {
    type: 'json',
  })) as VapidKeys | null
  cached = saved?.publicKey ? saved : fresh
  return cached
}

export type PushPayload = {
  title: string
  body: string
  tag: string
  url: string
  kind: 'message' | 'call'
}

/** Sends a Web Push notification to every browser the user enabled. */
export async function sendPush(userId: string, payload: PushPayload) {
  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
  if (!subs.length) return
  const keys = await getVapidKeys()
  const gone: string[] = []
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify(payload),
          {
            vapidDetails: {
              subject: 'https://zovanet.netlify.app',
              publicKey: keys.publicKey,
              privateKey: keys.privateKey,
            },
            TTL: payload.kind === 'call' ? 45 : 60 * 60 * 24,
            urgency: 'high',
            timeout: 5000,
          },
        )
      } catch (err) {
        const code = (err as { statusCode?: number }).statusCode
        if (code === 404 || code === 410) gone.push(s.endpoint)
      }
    }),
  )
  if (gone.length) {
    await db
      .delete(pushSubscriptions)
      .where(inArray(pushSubscriptions.endpoint, gone))
  }
}
