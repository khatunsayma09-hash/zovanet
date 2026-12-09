import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Clock,
  EllipsisVertical,
  Phone,
  Pin,
  SendHorizontal,
  Smile,
  Trash2,
  Video,
} from 'lucide-react'
import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, NameBadges, Verified } from '@/components/zova/avatar'
import { PostLink } from '@/components/zova/post-card'
import { UserProfileDialog } from '@/components/zova/follow'
import { IconButton } from '@/components/zova/screen-header'
import { cn } from '@/lib/utils'
import {
  getChat,
  markChatRead,
  sendMessage,
  setTyping,
} from '@/lib/zova/api.functions'
import type { ChatMessage, PublicProfile } from '@/lib/zova/api.functions'
import {
  clockTime,
  dayLabel,
  presenceLabel,
  tickStatus,
} from '@/lib/zova/format'
import { playMessageIn, playMessageOut } from '@/lib/zova/sounds'
import { useZova } from '@/lib/zova/store'

export const Route = createFileRoute('/app/chat/$chatId')({
  component: ChatScreen,
})

const emojis = [
  '😀',
  '😂',
  '😍',
  '🥰',
  '😎',
  '🤔',
  '👍',
  '🙏',
  '🔥',
  '🎉',
  '❤️',
  '👋',
  '😢',
  '😮',
  '💯',
  '✨',
]

type UiMessage = ChatMessage & {
  pending?: boolean
  failed?: boolean
  tempId?: string
}

type ChatMeta = {
  partner: PublicProfile
  pinned: boolean
  typing: boolean
  partnerLastReadAt: number | null
  partnerLastSeenAt: number
}

function ChatScreen() {
  const { chatId } = Route.useParams()
  return <ChatView key={chatId} chatId={chatId} />
}

function ChatView({ chatId }: { chatId: string }) {
  const navigate = useNavigate()
  const {
    prefs,
    startCall,
    togglePin,
    deleteChat,
    setOpenChatId,
    refreshChats,
  } = useZova()

  const [meta, setMeta] = useState<ChatMeta | null>(null)
  const [msgs, setMsgs] = useState<Array<UiMessage>>([])
  const [state, setState] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [text, setText] = useState('')
  const [profileOpen, setProfileOpen] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const lastId = useRef(0)
  const lastTypingSent = useRef(0)
  const soundsRef = useRef(prefs.sounds)
  useEffect(() => {
    soundsRef.current = prefs.sounds
  }, [prefs.sounds])

  useEffect(() => {
    setOpenChatId(chatId)
    return () => setOpenChatId(null)
  }, [chatId, setOpenChatId])

  const load = useCallback(async () => {
    const res = await getChat({
      data: { conversationId: chatId, afterId: lastId.current },
    })
    setMeta({
      partner: res.partner,
      pinned: res.pinned,
      typing: res.typing,
      partnerLastReadAt: res.partnerLastReadAt,
      partnerLastSeenAt: res.partnerLastSeenAt,
    })
    if (res.messages.length) {
      const first = lastId.current === 0
      lastId.current = res.messages[res.messages.length - 1].id
      if (!first && soundsRef.current && res.messages.some((m) => !m.fromMe)) {
        playMessageIn()
      }
      setMsgs((cur) => {
        const known = new Set(cur.map((m) => m.id))
        return [...cur, ...res.messages.filter((m) => !known.has(m.id))]
      })
      if (
        res.messages.some((m) => !m.fromMe) &&
        document.visibilityState === 'visible'
      ) {
        void markChatRead({ data: { conversationId: chatId } }).catch(() => {})
      }
    }
    setState('ready')
  }, [chatId])

  // Live polling for new messages, typing and read receipts.
  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let first = true
    const loop = async () => {
      try {
        await load()
        if (first) {
          first = false
          void markChatRead({ data: { conversationId: chatId } })
            .then(() => refreshChats())
            .catch(() => {})
        }
      } catch {
        if (first) {
          setState('missing')
          return
        }
      }
      if (stopped) return
      timer = setTimeout(
        loop,
        document.visibilityState === 'hidden' ? 5000 : 1500,
      )
    }
    void loop()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [chatId, load, refreshChats])

  const count = msgs.length
  const isTyping = !!meta?.typing
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' })
  }, [count, isTyping])

  if (state === 'missing') {
    return (
      <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
        <h1 className="text-lg font-semibold">Chat not found</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          This conversation doesn't exist or you don't have access to it.
        </p>
        <Link
          to="/app"
          className="mt-6 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          Back to chats
        </Link>
      </div>
    )
  }

  const send = async (body: string) => {
    const tempId = `t-${Date.now()}-${Math.random()}`
    const optimistic: UiMessage = {
      id: Number.MAX_SAFE_INTEGER,
      tempId,
      body,
      at: Date.now(),
      fromMe: true,
      pending: true,
    }
    setMsgs((cur) => [...cur, optimistic])
    if (prefs.sounds) playMessageOut()
    lastTypingSent.current = 0
    try {
      const saved = await sendMessage({
        data: { conversationId: chatId, body },
      })
      setMsgs((cur) => {
        const without = cur.filter((m) => m.tempId !== tempId)
        return without.some((m) => m.id === saved.id)
          ? without
          : [...without, saved]
      })
      lastId.current = Math.max(lastId.current, saved.id)
      void refreshChats().catch(() => {})
    } catch {
      setMsgs((cur) =>
        cur.map((m) =>
          m.tempId === tempId ? { ...m, pending: false, failed: true } : m,
        ),
      )
      toast('Message not sent. Check your connection.')
    }
  }

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault()
    const t = text.trim()
    if (!t) return
    setText('')
    inputRef.current?.focus()
    void send(t)
  }

  const onType = (v: string) => {
    setText(v)
    const now = Date.now()
    if (v.trim() && now - lastTypingSent.current > 3000) {
      lastTypingSent.current = now
      void setTyping({ data: { conversationId: chatId, typing: true } }).catch(
        () => {},
      )
    }
  }

  const p = meta?.partner

  return (
    <>
      <header className="zova-topbar z-10 flex shrink-0 items-center gap-2 border-b bg-card/85 backdrop-blur-xl px-2">
        <IconButton
          label="Back to chats"
          onClick={() => navigate({ to: '/app' })}
        >
          <ArrowLeft className="size-5 text-foreground" />
        </IconButton>
        {p ? (
          <>
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              aria-label={`View ${p.name}'s profile`}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Avatar person={p} size="sm" />
              <div className="min-w-0 flex-1 pl-1">
                <div className="flex items-center gap-1 text-[15px] font-semibold">
                  <span className="truncate">{p.name}</span>
                  <NameBadges person={p} />
                </div>
                <div
                  className={cn(
                    'truncate text-xs',
                    isTyping || p.online
                      ? 'text-success'
                      : 'text-muted-foreground',
                  )}
                >
                  {isTyping ? 'typing…' : presenceLabel(p)}
                </div>
              </div>
            </button>
            <IconButton
              label="Voice call"
              onClick={() => void startCall(p, 'audio')}
              className="text-primary"
            >
              <Phone className="size-5" />
            </IconButton>
            <IconButton
              label="Video call"
              onClick={() => void startCall(p, 'video')}
              className="text-primary"
            >
              <Video className="size-5" />
            </IconButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Chat options"
                  className="grid size-10 place-items-center rounded-full text-muted-foreground hover:bg-primary-soft"
                >
                  <EllipsisVertical className="size-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => {
                    const pinned = !meta.pinned
                    setMeta({ ...meta, pinned })
                    togglePin(chatId, pinned).catch(() =>
                      toast('Could not update the chat'),
                    )
                  }}
                >
                  <Pin /> {meta.pinned ? 'Unpin chat' : 'Pin chat'}
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    deleteChat(chatId)
                      .then(() => toast(`Chat with ${p.name} deleted for you`))
                      .catch(() => toast('Could not delete the chat'))
                    void navigate({ to: '/app' })
                  }}
                >
                  <Trash2 /> Delete chat
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : (
          <div className="flex flex-1 items-center gap-3">
            <Skeleton className="size-10 rounded-full" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-16" />
            </div>
          </div>
        )}
      </header>

      <div
        ref={scroller}
        className="zova-scroll flex flex-1 flex-col gap-2 overflow-y-auto bg-background px-4 py-4"
        aria-live="polite"
      >
        {state === 'loading' && (
          <div className="flex flex-col gap-3" aria-label="Loading messages">
            <Skeleton className="h-10 w-2/3 self-start rounded-[18px]" />
            <Skeleton className="h-10 w-1/2 self-end rounded-[18px]" />
            <Skeleton className="h-14 w-3/5 self-start rounded-[18px]" />
          </div>
        )}
        {state === 'ready' && p && msgs.length === 0 && (
          <div className="m-auto flex flex-col items-center text-center">
            <Avatar person={p} size="lg" showOnline={false} />
            <p className="mt-4 flex items-center justify-center gap-1 font-semibold">
              {p.name}
              {p.verified && <Verified founder={p.role === 'founder'} />}
            </p>
            <p className="text-sm text-muted-foreground">@{p.username}</p>
            {p.bio && (
              <p className="mt-2 max-w-64 text-sm text-muted-foreground">
                {p.bio}
              </p>
            )}
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="mt-3 text-sm font-medium text-primary hover:underline"
            >
              View profile
            </button>
            <button
              type="button"
              onClick={() => void send('Hi! 👋')}
              className="mt-5 rounded-full bg-primary-soft px-4 py-2 text-sm font-semibold text-primary hover:bg-primary hover:text-primary-foreground"
            >
              Say hi 👋
            </button>
          </div>
        )}
        {msgs.map((m, i) => {
          const day = dayLabel(m.at)
          const showDay = i === 0 || dayLabel(msgs[i - 1].at) !== day
          const status = m.pending
            ? 'pending'
            : meta
              ? tickStatus(m.at, meta.partnerLastReadAt, meta.partnerLastSeenAt)
              : 'sent'
          return (
            <Fragment key={m.tempId ?? m.id}>
              {showDay && (
                <div className="my-2 self-center rounded-full bg-card px-3 py-1 text-[11px] font-medium text-muted-foreground shadow-sm">
                  {day}
                </div>
              )}
              <div
                className={cn(
                  'animate-zova-rise max-w-[80%] rounded-[18px] px-3.5 py-2.5 text-sm leading-relaxed break-words whitespace-pre-wrap motion-reduce:animate-none',
                  m.fromMe
                    ? 'self-end rounded-br-[4px] bg-primary text-primary-foreground shadow-[0_2px_8px_rgb(30_136_229/0.25)]'
                    : 'self-start rounded-bl-[4px] bg-card shadow-[0_4px_20px_rgb(0_0_0/0.04)]',
                  m.failed && 'bg-destructive',
                )}
              >
                <MessageText body={m.body} />
                <span className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
                  {m.failed ? 'Not sent' : clockTime(m.at)}
                  {m.fromMe &&
                    !m.failed &&
                    (status === 'pending' ? (
                      <Clock className="size-3" aria-label="Sending" />
                    ) : status === 'sent' ? (
                      <Check className="size-3" aria-label="Sent" />
                    ) : (
                      <CheckCheck
                        className={cn(
                          'size-3.5',
                          status === 'read' && 'text-[#B3E5FC]',
                        )}
                        aria-label={status === 'read' ? 'Read' : 'Delivered'}
                      />
                    ))}
                </span>
              </div>
            </Fragment>
          )
        })}
        {isTyping && p && (
          <div
            className="flex gap-1 self-start rounded-[18px] rounded-bl-[4px] bg-card px-4 py-3.5 shadow-sm"
            aria-label={`${p.name} is typing`}
          >
            {[0, 150, 300].map((d) => (
              <span
                key={d}
                className="size-2 animate-bounce rounded-full bg-muted-foreground/60 motion-reduce:animate-none"
                style={{ animationDelay: `${d}ms` }}
              />
            ))}
          </div>
        )}
      </div>

      <form
        onSubmit={submit}
        className="flex shrink-0 items-center gap-1.5 border-t bg-card px-3 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]"
      >
        <div className="flex h-11 flex-1 items-center rounded-full border bg-muted pr-1 pl-4 focus-within:border-primary focus-within:bg-card">
          <label htmlFor="msg" className="sr-only">
            Message
          </label>
          <input
            id="msg"
            ref={inputRef}
            value={text}
            onChange={(e) => onType(e.target.value)}
            placeholder="Type a message…"
            autoComplete="off"
            maxLength={4000}
            disabled={state !== 'ready'}
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Insert emoji"
                className="grid size-9 place-items-center rounded-full text-muted-foreground hover:text-primary"
              >
                <Smile className="size-5" />
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="grid w-64 grid-cols-8 gap-1 p-2"
            >
              {emojis.map((e) => (
                <button
                  key={e}
                  type="button"
                  aria-label={`Insert ${e}`}
                  onClick={() => setText((t) => t + e)}
                  className="grid size-7 place-items-center rounded-md text-lg hover:bg-muted"
                >
                  {e}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        </div>
        <button
          type="submit"
          aria-label="Send message"
          disabled={!text.trim()}
          className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-transform hover:scale-105 hover:bg-primary-dark disabled:opacity-50 disabled:hover:scale-100 motion-reduce:transition-none"
        >
          <SendHorizontal className="size-5" />
        </button>
      </form>
      <UserProfileDialog
        userId={p?.id ?? null}
        open={profileOpen && !!p}
        onOpenChange={setProfileOpen}
      />
    </>
  )
}

const URL_RE = /(https?:\/\/[^\s]+)/g
const POST_PATH_RE = /^\/app\/post\/([0-9a-f-]{36})$/i

/** Message text with clickable links; ZOVA post links open in the app. */
function MessageText({ body }: { body: string }) {
  const parts = body.split(URL_RE)
  return (
    <>
      {parts.map((part, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{part}</Fragment>
        let url: URL
        try {
          url = new URL(part)
        } catch {
          return <Fragment key={i}>{part}</Fragment>
        }
        const post = POST_PATH_RE.exec(url.pathname)
        if (
          post &&
          typeof window !== 'undefined' &&
          url.origin === window.location.origin
        ) {
          return <PostLink key={i} postId={post[1]} label="View post →" />
        }
        return (
          <a
            key={i}
            href={url.toString()}
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2 break-all"
          >
            {part}
          </a>
        )
      })}
    </>
  )
}
