import { getStore } from '@netlify/blobs'
import { getUser } from '@netlify/identity'
import { createServerFn } from '@tanstack/react-start'
import {
  and,
  asc,
  desc,
  eq,
  gt,
  ilike,
  inArray,
  lt,
  ne,
  or,
  sql,
} from 'drizzle-orm'
import { z } from 'zod'

import { db } from '../../../db/index.js'
import { getVapidKeys, sendPush } from './push.server'
import {
  callSignals,
  calls,
  chatState,
  conversations,
  follows,
  messages,
  postComments,
  postLikes,
  posts,
  profiles,
  pushSubscriptions,
} from '../../../db/schema.js'

/* ------------------------------------------------------------------ */
/* Shared types (serializable)                                         */
/* ------------------------------------------------------------------ */

export type PublicProfile = {
  id: string
  username: string
  name: string
  bio: string
  color: string
  avatarUrl: string | null
  /** Official or founder account (blue "Meta Verified"-style badge). */
  verified: boolean
  /** Special account type: the official @zova account or the Founder & CEO. */
  role: 'official' | 'founder' | null
  online: boolean
  lastSeenAt: number | null
}

export type FollowStats = {
  followers: number
  following: number
  /** I follow them. */
  isFollowing: boolean
  /** They follow me. */
  followsMe: boolean
}

export type UserCard = PublicProfile & FollowStats & { isMe: boolean }

export type FollowListEntry = PublicProfile & {
  isFollowing: boolean
  followsMe: boolean
  isMe: boolean
}

export type MyProfileData = PublicProfile & {
  email: string
  showPresence: boolean
  readReceipts: boolean
}

export type ChatSummary = {
  id: string
  partner: PublicProfile
  pinned: boolean
  unread: number
  typing: boolean
  last: {
    id: number
    body: string
    at: number
    fromMe: boolean
  } | null
  partnerLastReadAt: number | null
  partnerLastSeenAt: number
}

export type ChatMessage = {
  id: number
  body: string
  at: number
  fromMe: boolean
}

export type CallKind = 'audio' | 'video'
export type CallStatus = 'ringing' | 'active' | 'ended' | 'declined' | 'missed'

export type CallInfo = {
  id: string
  kind: CallKind
  status: CallStatus
  outgoing: boolean
  partner: PublicProfile
  createdAt: number
  answeredAt: number | null
  endedAt: number | null
}

export type SignalPayload = Record<string, string | number | null>

export type Signal = {
  id: number
  type: 'offer' | 'answer' | 'ice'
  payload: SignalPayload
}

const ONLINE_WINDOW_MS = 35_000
const RING_TIMEOUT_MS = 45_000
const TYPING_MS = 4_000

type ProfileRow = typeof profiles.$inferSelect

/* ------------------------------------------------------------------ */
/* Helpers (server-only; stripped from the client bundle)              */
/* ------------------------------------------------------------------ */

async function requireUser() {
  const user = await getUser()
  if (!user) throw new Error('Please log in to continue.')
  return user
}

async function requireMe(): Promise<ProfileRow> {
  const user = await requireUser()
  const [me] = await db.select().from(profiles).where(eq(profiles.id, user.id))
  if (!me) throw new Error('Finish setting up your profile first.')
  return me
}

/* Official accounts: verified badge + reserved usernames.             */
/** Emails of official ZOVA accounts (always shown with the badge). */
const OFFICIAL_EMAILS = new Set(['moniyaurfan@gmail.com'])
/** Email of the Founder & CEO account (@urfanansari). Only it may post. */
const FOUNDER_EMAILS = new Set(['khatunsayma09@gmail.com'])
/** Follower count shown on top of real follows for official accounts. */
const OFFICIAL_FOLLOWER_BASE = 120_000
/** Usernames only an official account may use. */
const RESERVED_USERNAMES = new Set([
  'zova',
  'zovaofficial',
  'zova_official',
  'zova.official',
  'official',
  'admin',
  'support',
  'verified',
  'urfanansari',
  'urfan_ansari',
  'urfan.ansari',
  'founder',
  'ceo',
])

function isOfficialEmail(email: string | null | undefined) {
  return !!email && OFFICIAL_EMAILS.has(email.trim().toLowerCase())
}

function isFounderEmail(email: string | null | undefined) {
  return !!email && FOUNDER_EMAILS.has(email.trim().toLowerCase())
}

/** Official or founder: may use reserved usernames and gets the badge. */
function isStaffEmail(email: string | null | undefined) {
  return isOfficialEmail(email) || isFounderEmail(email)
}

function roleOf(email: string | null | undefined): PublicProfile['role'] {
  if (isFounderEmail(email)) return 'founder'
  if (isOfficialEmail(email)) return 'official'
  return null
}

/**
 * Checks that `username` is free for this account. Reserved names belong to
 * official accounts; if a regular user is holding one, they are moved to a
 * new name so the official account can take it.
 */
async function claimUsername(
  username: string,
  meId: string,
  email: string | null | undefined,
) {
  const official = isStaffEmail(email)
  if (RESERVED_USERNAMES.has(username) && !official) {
    throw new Error(`@${username} is reserved for the official ZOVA account.`)
  }
  const [holder] = await db
    .select({ id: profiles.id, email: profiles.email })
    .from(profiles)
    .where(eq(profiles.username, username))
  if (!holder || holder.id === meId) return
  if (official && !isStaffEmail(holder.email)) {
    await db
      .update(profiles)
      .set({ username: `${username}_${holder.id.slice(0, 6).toLowerCase()}` })
      .where(eq(profiles.id, holder.id))
    return
  }
  throw new Error(`@${username} is already taken.`)
}

function toPublic(p: ProfileRow): PublicProfile {
  const seen = p.lastSeenAt.getTime()
  return {
    id: p.id,
    username: p.username,
    name: p.name,
    bio: p.bio,
    color: p.color,
    avatarUrl: p.avatarKey ? `/api/avatar/${p.avatarKey}` : null,
    verified: isStaffEmail(p.email),
    role: roleOf(p.email),
    online: p.showPresence && Date.now() - seen < ONLINE_WINDOW_MS,
    lastSeenAt: p.showPresence ? seen : null,
  }
}

function toMine(p: ProfileRow): MyProfileData {
  return {
    ...toPublic(p),
    online: true,
    email: p.email,
    showPresence: p.showPresence,
    readReceipts: p.readReceipts,
  }
}

async function requireConversation(meId: string, conversationId: string) {
  const [conv] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, conversationId))
  if (!conv || (conv.userA !== meId && conv.userB !== meId)) {
    throw new Error('Chat not found.')
  }
  return { conv, partnerId: conv.userA === meId ? conv.userB : conv.userA }
}

async function upsertState(
  conversationId: string,
  userId: string,
  patch: Partial<typeof chatState.$inferInsert>,
) {
  await db
    .insert(chatState)
    .values({ conversationId, userId, ...patch })
    .onConflictDoUpdate({
      target: [chatState.conversationId, chatState.userId],
      set: patch,
    })
}

const palette = [
  '#1E88E5',
  '#7C4DFF',
  '#FF6B6B',
  '#00A884',
  '#FF9800',
  '#26A69A',
  '#EC407A',
  '#5C6BC0',
  '#8D6E63',
  '#0097A7',
]

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .transform((s) => s.replace(/^@/, ''))
  .pipe(
    z
      .string()
      .min(3, 'Username must be at least 3 characters.')
      .max(24, 'Username must be 24 characters or fewer.')
      .regex(
        /^[a-z0-9_.]+$/,
        'Use only letters, numbers, dots and underscores.',
      ),
  )

const nameSchema = z.string().trim().min(1, 'Enter your name.').max(40)

async function callInfo(row: typeof calls.$inferSelect, meId: string) {
  const partnerId = row.callerId === meId ? row.calleeId : row.callerId
  const [partner] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, partnerId))
  return serializeCall(row, meId, partner)
}

function serializeCall(
  row: typeof calls.$inferSelect,
  meId: string,
  partner: ProfileRow,
): CallInfo {
  return {
    id: row.id,
    kind: row.kind as CallKind,
    status: row.status as CallStatus,
    outgoing: row.callerId === meId,
    partner: toPublic(partner),
    createdAt: row.createdAt.getTime(),
    answeredAt: row.answeredAt?.getTime() ?? null,
    endedAt: row.endedAt?.getTime() ?? null,
  }
}

/* ------------------------------------------------------------------ */
/* Official chat: every user starts with a chat from @zova             */
/* ------------------------------------------------------------------ */

const WELCOME_MESSAGE =
  'Welcome to ZOVA! 👋 This is the official ZOVA account. Message us here any time for help, news and updates. Connect. Chat. Call. Share. 💙'

const FOUNDER_WELCOME_MESSAGE =
  "Hi, I'm Urfan Ansari, Founder & CEO of ZOVA 👑 Thank you for joining ZOVA! I'd love to hear your ideas and feedback, message me here any time. 💙"

/** Staff accounts every user starts with a chat from: @zova and the founder. */
const STAFF_CHATS = [
  { emails: OFFICIAL_EMAILS, welcome: WELCOME_MESSAGE },
  { emails: FOUNDER_EMAILS, welcome: FOUNDER_WELCOME_MESSAGE },
]

/** Users who already have every staff chat (per server instance). */
const staffChatsReady = new Set<string>()

/**
 * Makes sure the user has a chat with the official @zova account and with
 * the Founder & CEO, so they never need to search for them. Each chat
 * starts with a welcome message.
 */
async function ensureOfficialChat(me: ProfileRow) {
  if (staffChatsReady.has(me.id)) return
  const allEmails = STAFF_CHATS.flatMap((c) => [...c.emails]).map((e) =>
    e.toLowerCase(),
  )
  const staffRows = await db
    .select({ id: profiles.id, email: profiles.email })
    .from(profiles)
    .where(inArray(sql`lower(${profiles.email})`, allEmails))
  let missing = false
  for (const chat of STAFF_CHATS) {
    const staff = staffRows.find((r) =>
      chat.emails.has(r.email.trim().toLowerCase()),
    )
    if (!staff) {
      missing = true
      continue
    }
    if (staff.id === me.id) continue
    const [userA, userB] = [me.id, staff.id].sort()
    const [existing] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(eq(conversations.userA, userA), eq(conversations.userB, userB)),
      )
    if (existing) continue
    const [created] = await db
      .insert(conversations)
      .values({ userA, userB })
      .onConflictDoNothing()
      .returning({ id: conversations.id })
    if (!created) continue
    const [m] = await db
      .insert(messages)
      .values({
        conversationId: created.id,
        senderId: staff.id,
        body: chat.welcome,
      })
      .returning()
    await db
      .update(conversations)
      .set({ lastMessageAt: m.createdAt })
      .where(eq(conversations.id, created.id))
  }
  // Keep checking until both staff accounts exist.
  if (!missing) staffChatsReady.add(me.id)
}

/* ------------------------------------------------------------------ */
/* Push notifications                                                  */
/* ------------------------------------------------------------------ */

export const getPushPublicKey = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireUser()
    const keys = await getVapidKeys()
    return { publicKey: keys.publicKey }
  },
)

export const savePushSubscription = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      endpoint: z.url().max(2000),
      p256dh: z.string().min(1).max(500),
      auth: z.string().min(1).max(500),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    await db
      .insert(pushSubscriptions)
      .values({ ...data, userId: me.id })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { userId: me.id, p256dh: data.p256dh, auth: data.auth },
      })
    return { ok: true }
  })

export const removePushSubscription = createServerFn({ method: 'POST' })
  .validator(z.object({ endpoint: z.string().min(1).max(2000) }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.endpoint, data.endpoint),
          eq(pushSubscriptions.userId, me.id),
        ),
      )
    return { ok: true }
  })

/* ------------------------------------------------------------------ */
/* Account                                                             */
/* ------------------------------------------------------------------ */

export const getSession = createServerFn({ method: 'GET' }).handler(
  async () => {
    const user = await getUser()
    if (!user) return { user: null, profile: null }
    const [p] = await db.select().from(profiles).where(eq(profiles.id, user.id))
    return {
      user: { id: user.id, email: user.email ?? '', name: user.name ?? '' },
      profile: p ? toMine(p) : null,
    }
  },
)

export const createProfile = createServerFn({ method: 'POST' })
  .validator(z.object({ username: usernameSchema, name: nameSchema }))
  .handler(async ({ data }) => {
    const user = await requireUser()
    const [existing] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, user.id))
    if (existing) return toMine(existing)
    await claimUsername(data.username, user.id, user.email)
    const [created] = await db
      .insert(profiles)
      .values({
        id: user.id,
        email: user.email ?? '',
        username: data.username,
        name: data.name,
        bio: isFounderEmail(user.email)
          ? 'Founder & CEO of ZOVA 👑'
          : 'Hey there! I am using ZOVA.',
        color: palette[Math.floor(Math.random() * palette.length)],
      })
      .returning()
    await ensureOfficialChat(created).catch(() => {})
    return toMine(created)
  })

export const updateMyProfile = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      username: usernameSchema.optional(),
      name: nameSchema.optional(),
      bio: z.string().trim().max(140).optional(),
      showPresence: z.boolean().optional(),
      readReceipts: z.boolean().optional(),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    if (data.username && data.username !== me.username) {
      await claimUsername(data.username, me.id, me.email)
    }
    const [updated] = await db
      .update(profiles)
      .set(data)
      .where(eq(profiles.id, me.id))
      .returning()
    return toMine(updated)
  })

/* ------------------------------------------------------------------ */
/* Profile photo (stored in Netlify Blobs)                             */
/* ------------------------------------------------------------------ */

const AVATAR_STORE = 'avatars'
const MAX_AVATAR_BYTES = 1_500_000

export const setMyAvatar = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      // data:image/jpeg;base64,... (resized in the browser)
      dataUrl: z
        .string()
        .max(2_100_000, 'That photo is too large.')
        .regex(
          /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/,
          'Please choose a JPG, PNG or WebP image.',
        ),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    const [, type, b64] = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(
      data.dataUrl,
    )!
    const bytes = Buffer.from(b64, 'base64')
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_AVATAR_BYTES) {
      throw new Error('That photo is too large.')
    }
    const key = `${me.id.replace(/[^a-zA-Z0-9-]/g, '')}-${Date.now().toString(36)}.${type === 'jpeg' ? 'jpg' : type}`
    const store = getStore(AVATAR_STORE)
    await store.set(key, new Blob([bytes], { type: `image/${type}` }))
    const [updated] = await db
      .update(profiles)
      .set({ avatarKey: key })
      .where(eq(profiles.id, me.id))
      .returning()
    if (me.avatarKey) await store.delete(me.avatarKey).catch(() => {})
    return toMine(updated)
  })

export const removeMyAvatar = createServerFn({ method: 'POST' }).handler(
  async () => {
    const me = await requireMe()
    const [updated] = await db
      .update(profiles)
      .set({ avatarKey: null })
      .where(eq(profiles.id, me.id))
      .returning()
    if (me.avatarKey) {
      await getStore(AVATAR_STORE)
        .delete(me.avatarKey)
        .catch(() => {})
    }
    return toMine(updated)
  },
)

/* ------------------------------------------------------------------ */
/* Follow / followers                                                  */
/* ------------------------------------------------------------------ */

async function followStats(meId: string, userId: string): Promise<FollowStats> {
  const count = sql<number>`count(*)::int`
  const [[owner], [followers], [following], edges] = await Promise.all([
    db
      .select({ email: profiles.email })
      .from(profiles)
      .where(eq(profiles.id, userId)),
    db
      .select({ n: count })
      .from(follows)
      .where(eq(follows.followingId, userId)),
    db.select({ n: count }).from(follows).where(eq(follows.followerId, userId)),
    db
      .select()
      .from(follows)
      .where(
        or(
          and(eq(follows.followerId, meId), eq(follows.followingId, userId)),
          and(eq(follows.followerId, userId), eq(follows.followingId, meId)),
        ),
      ),
  ])
  return {
    followers:
      Number(followers?.n ?? 0) +
      (isOfficialEmail(owner?.email) ? OFFICIAL_FOLLOWER_BASE : 0),
    following: Number(following?.n ?? 0),
    isFollowing:
      meId !== userId &&
      edges.some((e) => e.followerId === meId && e.followingId === userId),
    followsMe:
      meId !== userId &&
      edges.some((e) => e.followerId === userId && e.followingId === meId),
  }
}

export const getMyFollowStats = createServerFn({ method: 'GET' }).handler(
  async () => {
    const me = await requireMe()
    return followStats(me.id, me.id)
  },
)

export const getUserCard = createServerFn({ method: 'GET' })
  .validator(z.object({ userId: z.string().min(1).max(100) }))
  .handler(async ({ data }): Promise<UserCard> => {
    const me = await requireMe()
    const [p] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, data.userId))
    if (!p) throw new Error('That person is no longer on ZOVA.')
    const stats = await followStats(me.id, p.id)
    return {
      ...(p.id === me.id ? toMine(p) : toPublic(p)),
      ...stats,
      isMe: p.id === me.id,
    }
  })

export const setFollowing = createServerFn({ method: 'POST' })
  .validator(
    z.object({ userId: z.string().min(1).max(100), follow: z.boolean() }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    if (data.userId === me.id) throw new Error("You can't follow yourself.")
    if (data.follow) {
      const [other] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.id, data.userId))
      if (!other) throw new Error('That person is no longer on ZOVA.')
      await db
        .insert(follows)
        .values({ followerId: me.id, followingId: other.id })
        .onConflictDoNothing()
    } else {
      await db
        .delete(follows)
        .where(
          and(
            eq(follows.followerId, me.id),
            eq(follows.followingId, data.userId),
          ),
        )
    }
    return followStats(me.id, data.userId)
  })

export const listFollows = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      userId: z.string().min(1).max(100),
      kind: z.enum(['followers', 'following']),
    }),
  )
  .handler(async ({ data }): Promise<Array<FollowListEntry>> => {
    const me = await requireMe()
    const rows = await db
      .select({ p: profiles })
      .from(follows)
      .innerJoin(
        profiles,
        eq(
          profiles.id,
          data.kind === 'followers' ? follows.followerId : follows.followingId,
        ),
      )
      .where(
        data.kind === 'followers'
          ? eq(follows.followingId, data.userId)
          : eq(follows.followerId, data.userId),
      )
      .orderBy(desc(follows.createdAt))
      .limit(200)
    const ids = rows.map((r) => r.p.id)
    const [mine, theirs] = ids.length
      ? await Promise.all([
          db
            .select({ id: follows.followingId })
            .from(follows)
            .where(
              and(
                eq(follows.followerId, me.id),
                inArray(follows.followingId, ids),
              ),
            ),
          db
            .select({ id: follows.followerId })
            .from(follows)
            .where(
              and(
                eq(follows.followingId, me.id),
                inArray(follows.followerId, ids),
              ),
            ),
        ])
      : [[], []]
    const iFollow = new Set(mine.map((r) => r.id))
    const followMe = new Set(theirs.map((r) => r.id))
    return rows.map(({ p }) => ({
      ...toPublic(p),
      isFollowing: iFollow.has(p.id),
      followsMe: followMe.has(p.id),
      isMe: p.id === me.id,
    }))
  })

export const searchUsers = createServerFn({ method: 'GET' })
  .validator(z.object({ q: z.string().max(40) }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    const q = data.q
      .trim()
      .replace(/^@/, '')
      .replace(/[%_\\]/g, '')
    const rows = await db
      .select()
      .from(profiles)
      .where(
        and(
          ne(profiles.id, me.id),
          q
            ? or(
                ilike(profiles.username, `${q}%`),
                ilike(profiles.name, `%${q}%`),
              )
            : undefined,
        ),
      )
      .orderBy(desc(profiles.lastSeenAt))
      .limit(30)
    return rows.map(toPublic)
  })

/* ------------------------------------------------------------------ */
/* Sync: chats list, presence heartbeat and incoming calls             */
/* ------------------------------------------------------------------ */

export const sync = createServerFn({ method: 'GET' }).handler(async () => {
  const me = await requireMe()
  const now = new Date()
  await db
    .update(profiles)
    .set({ lastSeenAt: now })
    .where(eq(profiles.id, me.id))
  await ensureOfficialChat(me).catch(() => {})

  // Unanswered calls time out into "missed".
  await db
    .update(calls)
    .set({ status: 'missed', endedAt: now })
    .where(
      and(
        eq(calls.status, 'ringing'),
        lt(calls.createdAt, new Date(now.getTime() - RING_TIMEOUT_MS)),
        or(eq(calls.callerId, me.id), eq(calls.calleeId, me.id)),
      ),
    )

  const convs = await db
    .select({
      id: conversations.id,
      userA: conversations.userA,
      userB: conversations.userB,
      pinned: chatState.pinned,
      lastReadAt: chatState.lastReadAt,
      clearedAt: chatState.clearedAt,
    })
    .from(conversations)
    .leftJoin(
      chatState,
      and(
        eq(chatState.conversationId, conversations.id),
        eq(chatState.userId, me.id),
      ),
    )
    .where(or(eq(conversations.userA, me.id), eq(conversations.userB, me.id)))

  const ids = convs.map((c) => c.id)
  const partnerIds = convs.map((c) => (c.userA === me.id ? c.userB : c.userA))

  const [partners, lastMsgs, unreadRows, partnerStates, incoming] =
    await Promise.all([
      partnerIds.length
        ? db.select().from(profiles).where(inArray(profiles.id, partnerIds))
        : Promise.resolve([] as Array<ProfileRow>),
      ids.length
        ? db
            .selectDistinctOn([messages.conversationId])
            .from(messages)
            .where(inArray(messages.conversationId, ids))
            .orderBy(messages.conversationId, desc(messages.id))
        : Promise.resolve([] as Array<typeof messages.$inferSelect>),
      ids.length
        ? db
            .select({
              conversationId: messages.conversationId,
              n: sql<number>`count(*)::int`,
            })
            .from(messages)
            .leftJoin(
              chatState,
              and(
                eq(chatState.conversationId, messages.conversationId),
                eq(chatState.userId, me.id),
              ),
            )
            .where(
              and(
                inArray(messages.conversationId, ids),
                ne(messages.senderId, me.id),
                sql`${messages.createdAt} > greatest(coalesce(${chatState.lastReadAt}, 'epoch'::timestamptz), coalesce(${chatState.clearedAt}, 'epoch'::timestamptz))`,
              ),
            )
            .groupBy(messages.conversationId)
        : Promise.resolve([] as Array<{ conversationId: string; n: number }>),
      ids.length
        ? db
            .select()
            .from(chatState)
            .where(
              and(
                inArray(chatState.conversationId, ids),
                ne(chatState.userId, me.id),
              ),
            )
        : Promise.resolve([] as Array<typeof chatState.$inferSelect>),
      db
        .select()
        .from(calls)
        .innerJoin(profiles, eq(profiles.id, calls.callerId))
        .where(
          and(
            eq(calls.calleeId, me.id),
            eq(calls.status, 'ringing'),
            gt(calls.createdAt, new Date(now.getTime() - RING_TIMEOUT_MS)),
          ),
        )
        .orderBy(desc(calls.createdAt))
        .limit(1),
    ])

  const partnerById = new Map(partners.map((p) => [p.id, p]))
  const lastById = new Map(lastMsgs.map((m) => [m.conversationId, m]))
  const unreadById = new Map(unreadRows.map((r) => [r.conversationId, r.n]))
  const stateById = new Map(partnerStates.map((s) => [s.conversationId, s]))

  const chats: Array<ChatSummary> = []
  for (const c of convs) {
    const partner = partnerById.get(c.userA === me.id ? c.userB : c.userA)
    if (!partner) continue
    const last = lastById.get(c.id)
    const visibleLast =
      last && (!c.clearedAt || last.createdAt > c.clearedAt) ? last : null
    if (!visibleLast) continue
    const ps = stateById.get(c.id)
    const receipts = me.readReceipts && partner.readReceipts
    chats.push({
      id: c.id,
      partner: toPublic(partner),
      pinned: c.pinned ?? false,
      unread: unreadById.get(c.id) ?? 0,
      typing: !!ps?.typingUntil && ps.typingUntil > now,
      last: {
        id: visibleLast.id,
        body: visibleLast.body,
        at: visibleLast.createdAt.getTime(),
        fromMe: visibleLast.senderId === me.id,
      },
      partnerLastReadAt:
        receipts && ps?.lastReadAt ? ps.lastReadAt.getTime() : null,
      partnerLastSeenAt: partner.lastSeenAt.getTime(),
    })
  }

  const inc = incoming[0]
  return {
    me: toMine({ ...me, lastSeenAt: now }),
    chats,
    incomingCall: inc ? serializeCall(inc.calls, me.id, inc.profiles) : null,
    serverNow: now.getTime(),
  }
})

/* ------------------------------------------------------------------ */
/* Conversations & messages                                            */
/* ------------------------------------------------------------------ */

export const openChat = createServerFn({ method: 'POST' })
  .validator(z.object({ userId: z.string().min(1).max(100) }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    if (data.userId === me.id) throw new Error("You can't chat with yourself.")
    const [other] = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(eq(profiles.id, data.userId))
    if (!other) throw new Error('That person is no longer on ZOVA.')
    const [userA, userB] = [me.id, other.id].sort()
    const [existing] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(eq(conversations.userA, userA), eq(conversations.userB, userB)),
      )
    if (existing) return { id: existing.id }
    const [created] = await db
      .insert(conversations)
      .values({ userA, userB })
      .onConflictDoNothing()
      .returning({ id: conversations.id })
    if (created) return { id: created.id }
    const [again] = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        and(eq(conversations.userA, userA), eq(conversations.userB, userB)),
      )
    return { id: again.id }
  })

export const getChat = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      conversationId: z.uuid(),
      afterId: z.number().int().nonnegative().default(0),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    const { partnerId } = await requireConversation(me.id, data.conversationId)
    const [[partner], states] = await Promise.all([
      db.select().from(profiles).where(eq(profiles.id, partnerId)),
      db
        .select()
        .from(chatState)
        .where(eq(chatState.conversationId, data.conversationId)),
    ])
    const mine = states.find((s) => s.userId === me.id)
    const theirs = states.find((s) => s.userId === partnerId)

    const rows = await db
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.conversationId, data.conversationId),
          gt(messages.id, data.afterId),
          mine?.clearedAt ? gt(messages.createdAt, mine.clearedAt) : undefined,
        ),
      )
      .orderBy(data.afterId ? asc(messages.id) : desc(messages.id))
      .limit(data.afterId ? 200 : 100)
    if (!data.afterId) rows.reverse()

    const now = new Date()
    const receipts = me.readReceipts && partner.readReceipts
    return {
      partner: toPublic(partner),
      pinned: mine?.pinned ?? false,
      typing: !!theirs?.typingUntil && theirs.typingUntil > now,
      partnerLastReadAt:
        receipts && theirs?.lastReadAt ? theirs.lastReadAt.getTime() : null,
      partnerLastSeenAt: partner.lastSeenAt.getTime(),
      messages: rows.map<ChatMessage>((m) => ({
        id: m.id,
        body: m.body,
        at: m.createdAt.getTime(),
        fromMe: m.senderId === me.id,
      })),
    }
  })

export const sendMessage = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      conversationId: z.uuid(),
      body: z.string().trim().min(1).max(4000),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    const { partnerId } = await requireConversation(me.id, data.conversationId)
    const [m] = await db
      .insert(messages)
      .values({
        conversationId: data.conversationId,
        senderId: me.id,
        body: data.body,
      })
      .returning()
    await Promise.all([
      db
        .update(conversations)
        .set({ lastMessageAt: m.createdAt })
        .where(eq(conversations.id, data.conversationId)),
      upsertState(data.conversationId, me.id, {
        lastReadAt: m.createdAt,
        typingUntil: null,
      }),
      sendPush(partnerId, {
        kind: 'message',
        title: me.name,
        body: m.body.slice(0, 140),
        tag: `msg-${data.conversationId}`,
        url: `/app/chat/${data.conversationId}`,
      }).catch(() => {}),
    ])
    return {
      id: m.id,
      body: m.body,
      at: m.createdAt.getTime(),
      fromMe: true,
    } satisfies ChatMessage
  })

export const markChatRead = createServerFn({ method: 'POST' })
  .validator(z.object({ conversationId: z.uuid() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    await requireConversation(me.id, data.conversationId)
    await upsertState(data.conversationId, me.id, { lastReadAt: new Date() })
    return { ok: true }
  })

export const setTyping = createServerFn({ method: 'POST' })
  .validator(z.object({ conversationId: z.uuid(), typing: z.boolean() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    await requireConversation(me.id, data.conversationId)
    await upsertState(data.conversationId, me.id, {
      typingUntil: data.typing ? new Date(Date.now() + TYPING_MS) : null,
    })
    return { ok: true }
  })

export const setChatPinned = createServerFn({ method: 'POST' })
  .validator(z.object({ conversationId: z.uuid(), pinned: z.boolean() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    await requireConversation(me.id, data.conversationId)
    await upsertState(data.conversationId, me.id, { pinned: data.pinned })
    return { ok: true }
  })

/** Deletes the conversation history for the current user only. */
export const clearChat = createServerFn({ method: 'POST' })
  .validator(z.object({ conversationId: z.uuid() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    await requireConversation(me.id, data.conversationId)
    await upsertState(data.conversationId, me.id, {
      clearedAt: new Date(),
      pinned: false,
    })
    return { ok: true }
  })

/* ------------------------------------------------------------------ */
/* Calls & WebRTC signaling                                            */
/* ------------------------------------------------------------------ */

export const listCalls = createServerFn({ method: 'GET' }).handler(async () => {
  const me = await requireMe()
  const rows = await db
    .select()
    .from(calls)
    .where(
      and(
        or(eq(calls.callerId, me.id), eq(calls.calleeId, me.id)),
        me.callsClearedAt ? gt(calls.createdAt, me.callsClearedAt) : undefined,
      ),
    )
    .orderBy(desc(calls.createdAt))
    .limit(100)
  const ids = [
    ...new Set(
      rows.map((r) => (r.callerId === me.id ? r.calleeId : r.callerId)),
    ),
  ]
  const ps = ids.length
    ? await db.select().from(profiles).where(inArray(profiles.id, ids))
    : []
  const byId = new Map(ps.map((p) => [p.id, p]))
  return rows.flatMap((r) => {
    const p = byId.get(r.callerId === me.id ? r.calleeId : r.callerId)
    return p ? [serializeCall(r, me.id, p)] : []
  })
})

export const clearCallHistory = createServerFn({ method: 'POST' }).handler(
  async () => {
    const me = await requireMe()
    await db
      .update(profiles)
      .set({ callsClearedAt: new Date() })
      .where(eq(profiles.id, me.id))
    return { ok: true }
  },
)

export const startCall = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      calleeId: z.string().min(1).max(100),
      kind: z.enum(['audio', 'video']),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    if (data.calleeId === me.id) throw new Error("You can't call yourself.")
    const [callee] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.id, data.calleeId))
    if (!callee) throw new Error('That person is no longer on ZOVA.')
    const busy = await db
      .select({ id: calls.id })
      .from(calls)
      .where(
        and(
          or(eq(calls.callerId, callee.id), eq(calls.calleeId, callee.id)),
          eq(calls.status, 'active'),
          gt(calls.answeredAt, new Date(Date.now() - 4 * 60 * 60 * 1000)),
        ),
      )
      .limit(1)
    const [row] = await db
      .insert(calls)
      .values({
        callerId: me.id,
        calleeId: callee.id,
        kind: data.kind,
        status: busy.length ? 'missed' : 'ringing',
        endedAt: busy.length ? new Date() : null,
      })
      .returning()
    if (!busy.length) {
      await sendPush(callee.id, {
        kind: 'call',
        title: `Incoming ${data.kind === 'video' ? 'video' : 'voice'} call`,
        body: `${me.name} is calling you on ZOVA`,
        tag: `call-${row.id}`,
        url: '/app',
      }).catch(() => {})
    }
    return { call: serializeCall(row, me.id, callee), busy: busy.length > 0 }
  })

export const answerCall = createServerFn({ method: 'POST' })
  .validator(z.object({ callId: z.uuid() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    const [row] = await db
      .update(calls)
      .set({ status: 'active', answeredAt: new Date() })
      .where(
        and(
          eq(calls.id, data.callId),
          eq(calls.calleeId, me.id),
          eq(calls.status, 'ringing'),
        ),
      )
      .returning()
    if (!row) throw new Error('This call has already ended.')
    return callInfo(row, me.id)
  })

export const hangUpCall = createServerFn({ method: 'POST' })
  .validator(z.object({ callId: z.uuid() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    const [row] = await db
      .select()
      .from(calls)
      .where(
        and(
          eq(calls.id, data.callId),
          or(eq(calls.callerId, me.id), eq(calls.calleeId, me.id)),
        ),
      )
    if (!row) throw new Error('Call not found.')
    if (row.status === 'ringing' || row.status === 'active') {
      const status =
        row.status === 'active'
          ? 'ended'
          : row.calleeId === me.id
            ? 'declined'
            : 'missed'
      await db
        .update(calls)
        .set({ status, endedAt: new Date() })
        .where(eq(calls.id, row.id))
    }
    return { ok: true }
  })

export const sendSignal = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      callId: z.uuid(),
      type: z.enum(['offer', 'answer', 'ice']),
      payload: z
        .record(
          z.string().max(40),
          z.union([z.string().max(200000), z.number(), z.null()]),
        )
        .refine((r) => Object.keys(r).length <= 10, 'Too many fields'),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    const [row] = await db
      .select()
      .from(calls)
      .where(
        and(
          eq(calls.id, data.callId),
          or(eq(calls.callerId, me.id), eq(calls.calleeId, me.id)),
        ),
      )
    if (!row) throw new Error('Call not found.')
    await db.insert(callSignals).values({
      callId: row.id,
      toUserId: row.callerId === me.id ? row.calleeId : row.callerId,
      type: data.type,
      payload: data.payload,
    })
    return { ok: true }
  })

export const pollCall = createServerFn({ method: 'GET' })
  .validator(
    z.object({
      callId: z.uuid(),
      afterId: z.number().int().nonnegative().default(0),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    const [row] = await db
      .select()
      .from(calls)
      .where(
        and(
          eq(calls.id, data.callId),
          or(eq(calls.callerId, me.id), eq(calls.calleeId, me.id)),
        ),
      )
    if (!row) throw new Error('Call not found.')
    let status = row.status as CallStatus
    if (
      status === 'ringing' &&
      Date.now() - row.createdAt.getTime() > RING_TIMEOUT_MS
    ) {
      status = 'missed'
      await db
        .update(calls)
        .set({ status, endedAt: new Date() })
        .where(eq(calls.id, row.id))
    }
    const signals = await db
      .select()
      .from(callSignals)
      .where(
        and(
          eq(callSignals.callId, row.id),
          eq(callSignals.toUserId, me.id),
          gt(callSignals.id, data.afterId),
        ),
      )
      .orderBy(asc(callSignals.id))
    return {
      status,
      answeredAt: row.answeredAt?.getTime() ?? null,
      signals: signals.map<Signal>((s) => ({
        id: s.id,
        type: s.type as Signal['type'],
        payload: s.payload as SignalPayload,
      })),
    }
  })

/* ------------------------------------------------------------------ */
/* ICE servers (STUN + TURN relay)                                     */
/* ------------------------------------------------------------------ */

export type IceServer = {
  urls: Array<string>
  username?: string
  credential?: string
}

const STUN_SERVERS: Array<IceServer> = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: ['stun:stun.cloudflare.com:3478'] },
]

// Best-effort public relay used only when no TURN service is configured.
const PUBLIC_TURN: Array<IceServer> = [
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
]

function normalize(list: unknown): Array<IceServer> {
  if (!Array.isArray(list)) return []
  const out: Array<IceServer> = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const urls = Array.isArray(r.urls)
      ? r.urls.filter((u): u is string => typeof u === 'string')
      : typeof r.urls === 'string'
        ? [r.urls]
        : []
    if (!urls.length) continue
    out.push({
      urls,
      ...(typeof r.username === 'string' ? { username: r.username } : {}),
      ...(typeof r.credential === 'string' ? { credential: r.credential } : {}),
    })
  }
  return out
}

async function fetchTurn(): Promise<Array<IceServer>> {
  const env = process.env
  // 1. Static TURN credentials (any provider / self-hosted coturn).
  if (env.TURN_URLS && env.TURN_USERNAME && env.TURN_CREDENTIAL) {
    return [
      {
        urls: env.TURN_URLS.split(',')
          .map((u) => u.trim())
          .filter(Boolean),
        username: env.TURN_USERNAME,
        credential: env.TURN_CREDENTIAL,
      },
    ]
  }
  // 2. Cloudflare Realtime TURN (short-lived credentials).
  if (env.CLOUDFLARE_TURN_KEY_ID && env.CLOUDFLARE_TURN_API_TOKEN) {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${env.CLOUDFLARE_TURN_KEY_ID}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.CLOUDFLARE_TURN_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: 86400 }),
      },
    )
    if (res.ok) {
      const body = (await res.json()) as { iceServers?: unknown }
      const list = normalize(
        Array.isArray(body.iceServers) ? body.iceServers : [body.iceServers],
      )
      if (list.length) return list
    }
  }
  // 3. Metered.ca TURN (free tier available).
  if (env.METERED_TURN_APP && env.METERED_TURN_API_KEY) {
    const res = await fetch(
      `https://${env.METERED_TURN_APP}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(env.METERED_TURN_API_KEY)}`,
    )
    if (res.ok) {
      const list = normalize(await res.json())
      if (list.length) return list
    }
  }
  return PUBLIC_TURN
}

export const getIceServers = createServerFn({ method: 'GET' }).handler(
  async () => {
    await requireMe()
    let turn: Array<IceServer> = PUBLIC_TURN
    try {
      turn = await fetchTurn()
    } catch {
      /* fall back to the public relay */
    }
    return { iceServers: [...STUN_SERVERS, ...turn] }
  },
)

/* ------------------------------------------------------------------ */
/* Founder posts: only the Founder & CEO can post; everyone can like,  */
/* comment and share.                                                  */
/* ------------------------------------------------------------------ */

export type FeedPost = {
  id: string
  author: PublicProfile
  body: string
  imageUrl: string | null
  at: number
  likes: number
  liked: boolean
  comments: number
  shares: number
  canDelete: boolean
}

export type PostComment = {
  id: number
  author: PublicProfile
  body: string
  at: number
  canDelete: boolean
}

const POST_IMAGE_STORE = 'post-images'
const MAX_POST_IMAGE_BYTES = 2_500_000

function requireFounder(me: ProfileRow) {
  if (!isFounderEmail(me.email)) {
    throw new Error('Only the ZOVA Founder & CEO can post.')
  }
}

async function serializePosts(
  rows: Array<{ post: typeof posts.$inferSelect; author: ProfileRow }>,
  me: ProfileRow,
): Promise<Array<FeedPost>> {
  const ids = rows.map((r) => r.post.id)
  if (!ids.length) return []
  const count = sql<number>`count(*)::int`
  const [likeRows, commentRows, mine] = await Promise.all([
    db
      .select({ postId: postLikes.postId, n: count })
      .from(postLikes)
      .where(inArray(postLikes.postId, ids))
      .groupBy(postLikes.postId),
    db
      .select({ postId: postComments.postId, n: count })
      .from(postComments)
      .where(inArray(postComments.postId, ids))
      .groupBy(postComments.postId),
    db
      .select({ postId: postLikes.postId })
      .from(postLikes)
      .where(and(eq(postLikes.userId, me.id), inArray(postLikes.postId, ids))),
  ])
  const likes = new Map(likeRows.map((r) => [r.postId, Number(r.n)]))
  const comments = new Map(commentRows.map((r) => [r.postId, Number(r.n)]))
  const liked = new Set(mine.map((r) => r.postId))
  const founder = isFounderEmail(me.email)
  return rows.map(({ post, author }) => ({
    id: post.id,
    author: toPublic(author),
    body: post.body,
    imageUrl: post.imageKey ? `/api/post-image/${post.imageKey}` : null,
    at: post.createdAt.getTime(),
    likes: likes.get(post.id) ?? 0,
    liked: liked.has(post.id),
    comments: comments.get(post.id) ?? 0,
    shares: post.shareCount,
    canDelete: founder,
  }))
}

export const listPosts = createServerFn({ method: 'GET' })
  .validator(
    z.object({ before: z.number().int().positive().optional() }).optional(),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    const rows = await db
      .select({ post: posts, author: profiles })
      .from(posts)
      .innerJoin(profiles, eq(profiles.id, posts.authorId))
      .where(
        data?.before ? lt(posts.createdAt, new Date(data.before)) : undefined,
      )
      .orderBy(desc(posts.createdAt))
      .limit(20)
    return {
      posts: await serializePosts(rows, me),
      canPost: isFounderEmail(me.email),
      hasMore: rows.length === 20,
    }
  })

export const getPost = createServerFn({ method: 'GET' })
  .validator(z.object({ postId: z.uuid() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    const rows = await db
      .select({ post: posts, author: profiles })
      .from(posts)
      .innerJoin(profiles, eq(profiles.id, posts.authorId))
      .where(eq(posts.id, data.postId))
    const [post] = await serializePosts(rows, me)
    return { post: post ?? null }
  })

export const createPost = createServerFn({ method: 'POST' })
  .validator(
    z
      .object({
        body: z
          .string()
          .trim()
          .max(2000, 'Posts can be up to 2000 characters.'),
        imageDataUrl: z
          .string()
          .max(3_500_000, 'That photo is too large.')
          .regex(
            /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/,
            'Please choose a JPG, PNG or WebP image.',
          )
          .optional(),
      })
      .refine((d) => d.body.length > 0 || !!d.imageDataUrl, {
        message: 'Write something or add a photo.',
      }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    requireFounder(me)
    let imageKey: string | null = null
    if (data.imageDataUrl) {
      const [, type, b64] = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(
        data.imageDataUrl,
      )!
      const bytes = Buffer.from(b64, 'base64')
      if (!bytes.byteLength || bytes.byteLength > MAX_POST_IMAGE_BYTES) {
        throw new Error('That photo is too large.')
      }
      imageKey = `${me.id.replace(/[^a-zA-Z0-9-]/g, '')}-${Date.now().toString(36)}.${type === 'jpeg' ? 'jpg' : type}`
      await getStore(POST_IMAGE_STORE).set(
        imageKey,
        new Blob([bytes], { type: `image/${type}` }),
      )
    }
    const [post] = await db
      .insert(posts)
      .values({ authorId: me.id, body: data.body, imageKey })
      .returning()
    const [serialized] = await serializePosts([{ post, author: me }], me)
    return serialized
  })

export const deletePost = createServerFn({ method: 'POST' })
  .validator(z.object({ postId: z.uuid() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    requireFounder(me)
    const [gone] = await db
      .delete(posts)
      .where(eq(posts.id, data.postId))
      .returning()
    if (gone?.imageKey) {
      await getStore(POST_IMAGE_STORE)
        .delete(gone.imageKey)
        .catch(() => {})
    }
    return { ok: true }
  })

async function requirePost(postId: string) {
  const [post] = await db.select().from(posts).where(eq(posts.id, postId))
  if (!post) throw new Error('This post was deleted.')
  return post
}

export const setPostLike = createServerFn({ method: 'POST' })
  .validator(z.object({ postId: z.uuid(), like: z.boolean() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    await requirePost(data.postId)
    if (data.like) {
      await db
        .insert(postLikes)
        .values({ postId: data.postId, userId: me.id })
        .onConflictDoNothing()
    } else {
      await db
        .delete(postLikes)
        .where(
          and(eq(postLikes.postId, data.postId), eq(postLikes.userId, me.id)),
        )
    }
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(postLikes)
      .where(eq(postLikes.postId, data.postId))
    return { likes: Number(row?.n ?? 0), liked: data.like }
  })

export const listComments = createServerFn({ method: 'GET' })
  .validator(z.object({ postId: z.uuid() }))
  .handler(async ({ data }): Promise<Array<PostComment>> => {
    const me = await requireMe()
    const rows = await db
      .select({ c: postComments, author: profiles })
      .from(postComments)
      .innerJoin(profiles, eq(profiles.id, postComments.userId))
      .where(eq(postComments.postId, data.postId))
      .orderBy(asc(postComments.id))
      .limit(300)
    const founder = isFounderEmail(me.email)
    return rows.map(({ c, author }) => ({
      id: c.id,
      author: toPublic(author),
      body: c.body,
      at: c.createdAt.getTime(),
      canDelete: founder || c.userId === me.id,
    }))
  })

export const addComment = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      postId: z.uuid(),
      body: z.string().trim().min(1, 'Write a comment.').max(500),
    }),
  )
  .handler(async ({ data }): Promise<PostComment> => {
    const me = await requireMe()
    await requirePost(data.postId)
    const [c] = await db
      .insert(postComments)
      .values({ postId: data.postId, userId: me.id, body: data.body })
      .returning()
    return {
      id: c.id,
      author: toPublic(me),
      body: c.body,
      at: c.createdAt.getTime(),
      canDelete: true,
    }
  })

export const deleteComment = createServerFn({ method: 'POST' })
  .validator(z.object({ commentId: z.number().int().positive() }))
  .handler(async ({ data }) => {
    const me = await requireMe()
    const [c] = await db
      .select()
      .from(postComments)
      .where(eq(postComments.id, data.commentId))
    if (!c) return { ok: true }
    if (c.userId !== me.id && !isFounderEmail(me.email)) {
      throw new Error('You can only delete your own comments.')
    }
    await db.delete(postComments).where(eq(postComments.id, c.id))
    return { ok: true }
  })

/**
 * Counts a share. With `conversationIds`, also sends the post link into
 * those ZOVA chats.
 */
export const sharePost = createServerFn({ method: 'POST' })
  .validator(
    z.object({
      postId: z.uuid(),
      url: z.string().url().max(300),
      conversationIds: z.array(z.uuid()).max(20).default([]),
    }),
  )
  .handler(async ({ data }) => {
    const me = await requireMe()
    const post = await requirePost(data.postId)
    const [author] = await db
      .select({ name: profiles.name })
      .from(profiles)
      .where(eq(profiles.id, post.authorId))
    const snippet =
      post.body.length > 120 ? `${post.body.slice(0, 117)}…` : post.body
    const path = `/app/post/${post.id}`
    const link = new URL(path, data.url).toString()
    const body = `📢 Post by ${author?.name ?? 'ZOVA'}${snippet ? `: "${snippet}"` : ''}\n${link}`
    for (const conversationId of data.conversationIds) {
      await requireConversation(me.id, conversationId)
      const [m] = await db
        .insert(messages)
        .values({ conversationId, senderId: me.id, body })
        .returning()
      await Promise.all([
        db
          .update(conversations)
          .set({ lastMessageAt: m.createdAt })
          .where(eq(conversations.id, conversationId)),
        upsertState(conversationId, me.id, {
          lastReadAt: m.createdAt,
          typingUntil: null,
        }),
      ])
    }
    const [updated] = await db
      .update(posts)
      .set({ shareCount: sql`${posts.shareCount} + 1` })
      .where(eq(posts.id, post.id))
      .returning({ shares: posts.shareCount })
    return { shares: updated?.shares ?? post.shareCount + 1 }
  })
