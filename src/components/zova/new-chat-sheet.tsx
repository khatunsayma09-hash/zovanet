import { useNavigate } from '@tanstack/react-router'
import { AtSign, Loader2, Search, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { searchUsers } from '@/lib/zova/api.functions'
import type { PublicProfile } from '@/lib/zova/api.functions'
import { presenceLabel } from '@/lib/zova/format'
import { useZova } from '@/lib/zova/store'

import { Avatar, NameBadges } from './avatar'

/**
 * ZOVA is an online network, so there's no phone-contacts screen.
 * People are found by name or @username across the whole network.
 */
export function NewChatDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { openChatWith } = useZova()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [results, setResults] = useState<Array<PublicProfile> | null>(null)
  const [error, setError] = useState(false)
  const [opening, setOpening] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let active = true
    const t = setTimeout(
      () => {
        searchUsers({ data: { q } })
          .then((r) => {
            if (!active) return
            setError(false)
            setResults(r)
          })
          .catch(() => active && setError(true))
      },
      q ? 250 : 0,
    )
    return () => {
      active = false
      clearTimeout(t)
    }
  }, [q, open])

  const online = results?.filter((p) => p.online) ?? []
  const offline = results?.filter((p) => !p.online) ?? []

  const start = async (userId: string) => {
    setOpening(userId)
    try {
      const chatId = await openChatWith(userId)
      onOpenChange(false)
      setQ('')
      await navigate({ to: '/app/chat/$chatId', params: { chatId } })
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open the chat')
    } finally {
      setOpening(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-md">
        <DialogHeader className="border-b p-5 pb-4">
          <DialogTitle className="flex items-center gap-2">
            <UserPlus className="size-5 text-primary" /> New chat
          </DialogTitle>
          <DialogDescription>
            Find anyone on the ZOVA network by name or @username.
          </DialogDescription>
          <label className="mt-3 flex h-11 items-center gap-2.5 rounded-full border border-transparent bg-muted px-4 focus-within:border-primary focus-within:bg-card">
            <Search className="size-4 text-muted-foreground" />
            <span className="sr-only">Search people</span>
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search @username"
              autoCapitalize="none"
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </label>
        </DialogHeader>
        <div className="zova-scroll flex-1 overflow-y-auto p-2">
          {error ? (
            <p
              className="px-6 py-12 text-center text-sm text-muted-foreground"
              role="alert"
            >
              Couldn't search right now. Check your connection.
            </p>
          ) : results === null ? (
            [0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 p-3">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))
          ) : results.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-12 text-center text-muted-foreground">
              <AtSign className="mb-3 size-10 opacity-30" />
              <p className="font-semibold text-foreground">
                {q ? 'No one found' : 'No one else here yet'}
              </p>
              <p className="mt-1 text-sm">
                {q
                  ? 'Check the spelling of the username and try again.'
                  : 'Invite friends to sign up on ZOVA, then search for their @username.'}
              </p>
            </div>
          ) : (
            <>
              {online.length > 0 && <GroupLabel>Online now</GroupLabel>}
              {online.map((p) => (
                <PersonRow
                  key={p.id}
                  p={p}
                  busy={opening === p.id}
                  onClick={() => void start(p.id)}
                />
              ))}
              {offline.length > 0 && <GroupLabel>On ZOVA</GroupLabel>}
              {offline.map((p) => (
                <PersonRow
                  key={p.id}
                  p={p}
                  busy={opening === p.id}
                  onClick={() => void start(p.id)}
                />
              ))}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-3 pt-3 pb-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
      {children}
    </div>
  )
}

function PersonRow({
  p,
  busy,
  onClick,
}: {
  p: PublicProfile
  busy: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors hover:bg-primary-soft focus-visible:bg-primary-soft focus-visible:outline-none"
    >
      <Avatar person={p} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1 text-sm font-semibold">
          <span className="truncate">{p.name}</span>
          <NameBadges person={p} />
        </div>
        <div className="truncate text-xs text-muted-foreground">
          @{p.username} · {presenceLabel(p).toLowerCase()}
        </div>
      </div>
      {busy && (
        <Loader2 className="size-4 animate-spin text-primary motion-reduce:animate-none" />
      )}
    </button>
  )
}
