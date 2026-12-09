import { Link, createFileRoute } from '@tanstack/react-router'
import { CheckCheck, PenLine, Pin, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, NameBadges } from '@/components/zova/avatar'
import { BottomNav } from '@/components/zova/bottom-nav'
import { NewChatDialog } from '@/components/zova/new-chat-sheet'
import { ScreenHeader } from '@/components/zova/screen-header'
import { cn } from '@/lib/utils'
import { relativeTime, tickStatus } from '@/lib/zova/format'
import { useZova } from '@/lib/zova/store'

export const Route = createFileRoute('/app/')({
  component: ChatsScreen,
})

const filters = ['All', 'Unread', 'Online'] as const

function ChatsScreen() {
  const { chats, chatsReady } = useZova()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<(typeof filters)[number]>('All')
  const [composeOpen, setComposeOpen] = useState(false)

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase().replace(/^@/, '')
    return chats
      .map((c) => ({ chat: c, p: c.partner, last: c.last }))
      .filter(({ chat, p }) =>
        filter === 'Unread'
          ? chat.unread > 0
          : filter === 'Online'
            ? p.online
            : true,
      )
      .filter(
        ({ p, last }) =>
          !query ||
          p.name.toLowerCase().includes(query) ||
          p.username.toLowerCase().includes(query) ||
          last?.body.toLowerCase().includes(query),
      )
      .sort((a, b) => {
        if (!!a.chat.pinned !== !!b.chat.pinned) return a.chat.pinned ? -1 : 1
        return (b.last?.at ?? 0) - (a.last?.at ?? 0)
      })
  }, [chats, q, filter])

  return (
    <>
      <ScreenHeader />
      <div className="shrink-0 space-y-3 bg-card px-5 pt-3 pb-2">
        <label className="flex h-11 items-center gap-2.5 rounded-full border border-transparent bg-muted px-4 transition-colors focus-within:border-primary focus-within:bg-card focus-within:shadow-[0_0_0_3px_rgb(30_136_229/0.1)]">
          <Search className="size-4 text-muted-foreground" />
          <span className="sr-only">Search chats</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search chats or @username…"
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
        <div className="flex gap-2" role="tablist" aria-label="Filter chats">
          {filters.map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={cn(
                'rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors',
                filter === f
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground hover:text-foreground',
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="zova-scroll flex-1 overflow-y-auto px-3 pt-1 pb-24">
        {!chatsReady ? (
          <ul aria-label="Loading chats">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="flex items-center gap-3 p-3">
                <Skeleton className="size-13 rounded-full" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-2/3" />
                </div>
              </li>
            ))}
          </ul>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center text-muted-foreground">
            {chats.length === 0 ? (
              <>
                <PenLine className="mb-4 size-12 opacity-30" />
                <h2 className="font-semibold text-foreground">No chats yet</h2>
                <p className="mt-1 max-w-64 text-sm">
                  Tap the pen button to find anyone on ZOVA by their @username
                  and say hi.
                </p>
                <button
                  type="button"
                  onClick={() => setComposeOpen(true)}
                  className="mt-5 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-dark"
                >
                  Start a chat
                </button>
              </>
            ) : (
              <>
                <Search className="mb-4 size-12 opacity-30" />
                <h2 className="font-semibold text-foreground">
                  No chats found
                </h2>
                <p className="mt-1 max-w-60 text-sm">
                  Try another name or start a new chat with anyone on ZOVA.
                </p>
              </>
            )}
          </div>
        ) : (
          <ul>
            {rows.map(({ chat, p, last }) => (
              <li key={chat.id}>
                <Link
                  to="/app/chat/$chatId"
                  params={{ chatId: chat.id }}
                  className="flex items-center gap-3 rounded-xl p-3 transition-colors hover:bg-primary-soft focus-visible:bg-primary-soft focus-visible:outline-none"
                >
                  <Avatar person={p} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[15px] font-semibold">
                      <span className="truncate">{p.name}</span>
                      <NameBadges person={p} />
                    </div>
                    <div
                      className={cn(
                        'mt-0.5 flex items-center gap-1 truncate text-[13px]',
                        chat.unread
                          ? 'font-medium text-foreground'
                          : 'text-muted-foreground',
                      )}
                    >
                      {chat.typing ? (
                        <span className="text-primary">typing…</span>
                      ) : last ? (
                        <>
                          {last.fromMe && (
                            <CheckCheck
                              className={cn(
                                'size-3.5 shrink-0',
                                tickStatus(
                                  last.at,
                                  chat.partnerLastReadAt,
                                  chat.partnerLastSeenAt,
                                ) === 'read' && 'text-primary',
                              )}
                            />
                          )}
                          <span className="truncate">{last.body}</span>
                        </>
                      ) : (
                        <span className="italic">Say hi 👋</span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span
                      className={cn(
                        'text-[11px]',
                        chat.unread ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {last ? relativeTime(last.at) : ''}
                    </span>
                    {chat.unread > 0 ? (
                      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                        {chat.unread}
                      </span>
                    ) : chat.pinned ? (
                      <Pin className="size-3.5 rotate-45 text-muted-foreground" />
                    ) : null}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={() => setComposeOpen(true)}
        aria-label="New chat"
        className="zova-press absolute right-5 bottom-[calc(88px+env(safe-area-inset-bottom))] z-10 grid size-14 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_20px_rgb(30_136_229/0.4)] transition-transform hover:scale-105 hover:bg-primary-dark focus-visible:ring-4 focus-visible:ring-ring/40 focus-visible:outline-none motion-reduce:transition-none"
      >
        <PenLine className="size-6" />
      </button>

      <BottomNav />
      <NewChatDialog open={composeOpen} onOpenChange={setComposeOpen} />
    </>
  )
}
