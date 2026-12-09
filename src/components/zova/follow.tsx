import { useNavigate } from '@tanstack/react-router'
import { Loader2, MessageCircle, UserCheck, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  getUserCard,
  listFollows,
  setFollowing,
} from '@/lib/zova/api.functions'
import type { FollowListEntry, UserCard } from '@/lib/zova/api.functions'
import { compact } from '@/lib/zova/format'
import { useZova } from '@/lib/zova/store'

import {
  Avatar,
  NameBadges,
  OfficialCover,
  RoleCaption,
  Verified,
} from './avatar'

export type FollowKind = 'followers' | 'following'

/** Follow / Follow back / Following toggle. */
export function FollowButton({
  userId,
  isFollowing,
  followsMe,
  size = 'default',
  className,
  onChange,
}: {
  userId: string
  isFollowing: boolean
  followsMe: boolean
  size?: 'default' | 'sm'
  className?: string
  onChange?: (isFollowing: boolean) => void
}) {
  const [busy, setBusy] = useState(false)
  const toggle = async () => {
    setBusy(true)
    try {
      const stats = await setFollowing({
        data: { userId, follow: !isFollowing },
      })
      onChange?.(stats.isFollowing)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not update follow')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button
      type="button"
      size={size}
      variant={isFollowing ? 'outline' : 'default'}
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation()
        void toggle()
      }}
      className={className}
    >
      {busy ? (
        <Loader2 className="animate-spin motion-reduce:animate-none" />
      ) : isFollowing ? (
        <UserCheck />
      ) : (
        <UserPlus />
      )}
      {isFollowing ? 'Following' : followsMe ? 'Follow back' : 'Follow'}
    </Button>
  )
}

export function Stat({
  value,
  label,
  onClick,
}: {
  value: number | null
  label: string
  onClick?: () => void
}) {
  const body = (
    <>
      <div className="text-lg font-bold tabular-nums">
        {value === null ? (
          <Skeleton className="mx-auto h-6 w-8" />
        ) : (
          <span aria-label={value.toLocaleString()}>{compact(value)}</span>
        )}
      </div>
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">
        {label}
      </div>
    </>
  )
  if (!onClick) return <div>{body}</div>
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-lg px-1 transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
    >
      {body}
    </button>
  )
}

/** Public profile card for any ZOVA user, with follow counts and actions. */
export function UserProfileDialog({
  userId,
  open,
  onOpenChange,
}: {
  userId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        {open && userId ? (
          <ProfileBody
            key={userId}
            userId={userId}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <DialogHeader className="sr-only">
            <DialogTitle>Profile</DialogTitle>
            <DialogDescription>ZOVA profile</DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  )
}

function ProfileBody({
  userId,
  onClose,
}: {
  userId: string
  onClose: () => void
}) {
  const { openChatWith } = useZova()
  const navigate = useNavigate()
  const [card, setCard] = useState<UserCard | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [list, setList] = useState<FollowKind | null>(null)
  const [opening, setOpening] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    getUserCard({ data: { userId } })
      .then((c) => {
        if (alive) setCard(c)
      })
      .catch((err: unknown) => {
        if (alive)
          setError(
            err instanceof Error ? err.message : 'Could not load profile',
          )
      })
    return () => {
      alive = false
    }
  }, [userId, version])

  const reload = () => {
    setError(null)
    setVersion((v) => v + 1)
  }

  const message = async () => {
    if (!card) return
    setOpening(true)
    try {
      const id = await openChatWith(card.id)
      onClose()
      void navigate({ to: '/app/chat/$chatId', params: { chatId: id } })
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open chat')
    } finally {
      setOpening(false)
    }
  }

  return (
    <>
      <DialogHeader className="sr-only">
        <DialogTitle>{card ? card.name : 'Profile'}</DialogTitle>
        <DialogDescription>
          Profile, followers and following on ZOVA
        </DialogDescription>
      </DialogHeader>
      {error ? (
        <div className="py-6 text-center">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button className="mt-4" variant="outline" onClick={reload}>
            Try again
          </Button>
        </div>
      ) : !card ? (
        <div className="flex flex-col items-center gap-3 py-4">
          <Skeleton className="size-24 rounded-full" />
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : (
        <div
          className={cn(
            'relative flex flex-col items-center pt-2 text-center',
            card.verified && '-mx-6 -mt-6 px-6 pt-14',
          )}
        >
          {card.verified && (
            <OfficialCover className="rounded-t-lg" role={card.role} />
          )}
          <Avatar person={card} size="lg" />
          <h2 className="mt-3 flex items-center justify-center gap-1.5 text-xl font-bold tracking-tight">
            {card.name}
            {card.verified && (
              <Verified className="size-5" founder={card.role === 'founder'} />
            )}
          </h2>
          <p className="text-sm text-muted-foreground">@{card.username}</p>
          <RoleCaption person={card} />
          {card.followsMe && !card.isMe && (
            <span className="mt-1.5 rounded-full bg-primary-soft px-2.5 py-0.5 text-[11px] font-medium text-primary">
              Follows you
            </span>
          )}
          {card.bio && (
            <p className="mt-2 max-w-72 text-[13px] leading-relaxed text-muted-foreground">
              {card.bio}
            </p>
          )}
          <div className="mt-4 flex gap-8">
            <Stat
              value={card.followers}
              label="Followers"
              onClick={() => setList('followers')}
            />
            <Stat
              value={card.following}
              label="Following"
              onClick={() => setList('following')}
            />
          </div>
          {!card.isMe && (
            <div className="mt-5 flex w-full gap-2">
              <FollowButton
                userId={card.id}
                isFollowing={card.isFollowing}
                followsMe={card.followsMe}
                className="flex-1"
                onChange={(isFollowing) =>
                  setCard((c) =>
                    c
                      ? {
                          ...c,
                          isFollowing,
                          followers:
                            c.followers +
                            (isFollowing === c.isFollowing
                              ? 0
                              : isFollowing
                                ? 1
                                : -1),
                        }
                      : c,
                  )
                }
              />
              <Button
                variant="outline"
                className="flex-1"
                disabled={opening}
                onClick={() => void message()}
              >
                <MessageCircle /> Message
              </Button>
            </div>
          )}
        </div>
      )}
      {card && (
        <FollowListDialog
          userId={card.id}
          kind={list}
          ownerName={card.isMe ? null : card.name}
          onOpenChange={(o) => {
            if (!o) {
              setList(null)
              setVersion((v) => v + 1)
            }
          }}
        />
      )}
    </>
  )
}

/** Followers / Following list with follow-back buttons. */
export function FollowListDialog({
  userId,
  kind,
  ownerName,
  onOpenChange,
}: {
  userId: string
  kind: FollowKind | null
  /** null when it's my own list. */
  ownerName: string | null
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={kind !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm gap-3">
        {kind ? (
          <FollowListBody
            key={kind}
            userId={userId}
            initialTab={kind}
            ownerName={ownerName}
          />
        ) : (
          <DialogHeader className="sr-only">
            <DialogTitle>Followers</DialogTitle>
            <DialogDescription>Followers and following</DialogDescription>
          </DialogHeader>
        )}
      </DialogContent>
    </Dialog>
  )
}

function FollowListBody({
  userId,
  initialTab,
  ownerName,
}: {
  userId: string
  initialTab: FollowKind
  ownerName: string | null
}) {
  const [tab, setTab] = useState<FollowKind>(initialTab)
  const [rows, setRows] = useState<Array<FollowListEntry> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    listFollows({ data: { userId, kind: tab } })
      .then((r) => {
        if (alive) setRows(r)
      })
      .catch((err: unknown) => {
        if (alive)
          setError(
            err instanceof Error ? err.message : 'Could not load the list',
          )
      })
    return () => {
      alive = false
    }
  }, [userId, tab, version])

  const reload = () => {
    setRows(null)
    setError(null)
    setVersion((v) => v + 1)
  }

  const whose = ownerName ? `${ownerName.split(' ')[0]}’s` : 'Your'

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {whose} {tab === 'followers' ? 'followers' : 'following'}
        </DialogTitle>
        <DialogDescription>
          {tab === 'followers'
            ? 'People who follow this account.'
            : 'People this account follows.'}
        </DialogDescription>
      </DialogHeader>
      <div
        role="tablist"
        aria-label="Followers or following"
        className="grid grid-cols-2 rounded-xl bg-muted p-1"
      >
        {(['followers', 'following'] as const).map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => {
              if (k === tab) return
              setRows(null)
              setError(null)
              setTab(k)
            }}
            className={cn(
              'rounded-lg py-1.5 text-sm font-medium capitalize transition-colors motion-reduce:transition-none',
              tab === k
                ? 'bg-card text-foreground shadow-sm'
                : 'text-muted-foreground',
            )}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="zova-scroll -mx-2 max-h-[55vh] overflow-y-auto">
        {error ? (
          <div className="py-6 text-center">
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button className="mt-3" variant="outline" onClick={reload}>
              Try again
            </Button>
          </div>
        ) : !rows ? (
          <div className="space-y-2 px-2">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 py-2">
                <Skeleton className="size-10 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-3 w-16" />
                </div>
                <Skeleton className="h-8 w-24 rounded-md" />
              </div>
            ))}
          </div>
        ) : rows.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {tab === 'followers'
              ? 'No followers yet.'
              : 'Not following anyone yet.'}
          </p>
        ) : (
          rows.map((r) => (
            <div
              key={r.id}
              className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted"
            >
              <button
                type="button"
                onClick={() => setViewing(r.id)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left focus-visible:outline-none"
                aria-label={`View ${r.name}'s profile`}
              >
                <Avatar person={r} size="sm" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-sm font-semibold">
                    <span className="truncate">{r.name}</span>
                    <NameBadges person={r} />
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    @{r.username}
                    {r.followsMe && !r.isMe && ' · Follows you'}
                  </div>
                </div>
              </button>
              {!r.isMe && (
                <FollowButton
                  size="sm"
                  userId={r.id}
                  isFollowing={r.isFollowing}
                  followsMe={r.followsMe}
                  onChange={(isFollowing) =>
                    setRows((list) =>
                      list
                        ? list.map((x) =>
                            x.id === r.id ? { ...x, isFollowing } : x,
                          )
                        : list,
                    )
                  }
                />
              )}
            </div>
          ))
        )}
      </div>
      <UserProfileDialog
        userId={viewing}
        open={viewing !== null}
        onOpenChange={(o) => {
          if (!o) {
            setViewing(null)
            setVersion((v) => v + 1)
          }
        }}
      />
    </>
  )
}
