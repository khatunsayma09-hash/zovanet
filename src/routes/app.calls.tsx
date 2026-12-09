import { createFileRoute } from '@tanstack/react-router'
import {
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  PhoneOutgoing,
  Trash2,
  Video,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'

import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, Verified } from '@/components/zova/avatar'
import { BottomNav } from '@/components/zova/bottom-nav'
import { IconButton, ScreenHeader } from '@/components/zova/screen-header'
import { cn } from '@/lib/utils'
import type { CallInfo } from '@/lib/zova/api.functions'
import { duration, relativeTime } from '@/lib/zova/format'
import { useZova } from '@/lib/zova/store'

export const Route = createFileRoute('/app/calls')({
  head: () => ({ meta: [{ title: 'ZOVA · Calls' }] }),
  component: CallsScreen,
})

function directionOf(c: CallInfo) {
  if (c.outgoing) return c.answeredAt ? 'outgoing' : 'unanswered'
  return c.answeredAt ? 'incoming' : 'missed'
}

function CallsScreen() {
  const { calls, callsReady, chats, startCall, clearCalls, refreshCalls } =
    useZova()
  const [tab, setTab] = useState<'all' | 'missed'>('all')

  useEffect(() => {
    refreshCalls().catch(() => toast('Could not load call history'))
  }, [refreshCalls])

  const list = calls.filter((c) => tab === 'all' || directionOf(c) === 'missed')
  const online = useMemo(
    () =>
      chats
        .map((c) => c.partner)
        .filter((p) => p.online)
        .slice(0, 5),
    [chats],
  )

  return (
    <>
      <ScreenHeader title="Calls">
        {calls.length > 0 && (
          <IconButton
            label="Clear call history"
            onClick={() => {
              clearCalls()
                .then(() => toast('Call history cleared'))
                .catch(() => toast('Could not clear history'))
            }}
          >
            <Trash2 className="size-5" />
          </IconButton>
        )}
      </ScreenHeader>

      <div className="zova-scroll flex-1 overflow-y-auto pb-4">
        {online.length > 0 && (
          <section className="px-5 pt-4">
            <h2 className="text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
              Online now · tap to call
            </h2>
            <div className="mt-3 flex gap-4">
              {online.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void startCall(p, 'audio')}
                  className="flex w-16 flex-col items-center gap-1.5 text-xs font-medium"
                  aria-label={`Call ${p.name}`}
                >
                  <Avatar person={p} />
                  <span className="w-full truncate text-center">
                    {p.name.split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <div
          className="mt-5 flex gap-2 px-5"
          role="tablist"
          aria-label="Filter calls"
        >
          {(['all', 'missed'] as const).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition-colors',
                tab === t
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:text-foreground',
              )}
            >
              {t}
            </button>
          ))}
        </div>

        {!callsReady ? (
          <ul className="mt-2 px-3" aria-label="Loading calls">
            {[0, 1, 2].map((i) => (
              <li key={i} className="flex items-center gap-3 p-3">
                <Skeleton className="size-13 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </li>
            ))}
          </ul>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center text-muted-foreground">
            <PhoneOff className="mb-4 size-12 opacity-30" />
            <h2 className="font-semibold text-foreground">
              {tab === 'missed' ? 'No missed calls' : 'No calls yet'}
            </h2>
            <p className="mt-1 max-w-60 text-sm">
              Open any chat and tap the phone or camera icon to start a call.
            </p>
          </div>
        ) : (
          <ul className="mt-2 px-3">
            {list.map((c) => {
              const p = c.partner
              const dir = directionOf(c)
              const missed = dir === 'missed'
              const Dir = missed
                ? PhoneMissed
                : dir === 'incoming'
                  ? PhoneIncoming
                  : PhoneOutgoing
              const secs =
                c.answeredAt && c.endedAt
                  ? Math.round((c.endedAt - c.answeredAt) / 1000)
                  : 0
              return (
                <li
                  key={c.id}
                  className="flex items-center gap-3 rounded-xl p-3 hover:bg-primary-soft"
                >
                  <Avatar person={p} showOnline={false} />
                  <div className="min-w-0 flex-1">
                    <div
                      className={cn(
                        'truncate text-[15px] font-semibold',
                        missed && 'text-destructive',
                      )}
                    >
                      <span className="inline-flex max-w-full items-center gap-1">
                        <span className="truncate">{p.name}</span>
                        {p.verified && (
                          <Verified founder={p.role === 'founder'} />
                        )}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
                      <Dir
                        className={cn(
                          'size-3.5 shrink-0',
                          missed || dir === 'unanswered'
                            ? 'text-destructive'
                            : 'text-success',
                        )}
                      />
                      <span className="truncate">
                        <span className="capitalize">
                          {dir === 'unanswered' ? 'No answer' : dir}
                        </span>
                        {c.kind === 'video' && ' video'}
                        {secs > 0 && ` · ${duration(secs)}`} ·{' '}
                        {relativeTime(c.createdAt)}
                      </span>
                    </div>
                  </div>
                  <IconButton
                    label={`${c.kind === 'video' ? 'Video' : 'Voice'} call ${p.name}`}
                    onClick={() => void startCall(p, c.kind)}
                    className="text-primary"
                  >
                    {c.kind === 'video' ? (
                      <Video className="size-5" />
                    ) : (
                      <Phone className="size-5" />
                    )}
                  </IconButton>
                </li>
              )
            })}
          </ul>
        )}
      </div>
      <BottomNav />
    </>
  )
}
