import { Link } from '@tanstack/react-router'
import {
  Copy,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Send,
  Share2,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import {
  addComment,
  deleteComment,
  deletePost,
  listComments,
  setPostLike,
  sharePost,
} from '@/lib/zova/api.functions'
import type { FeedPost, PostComment } from '@/lib/zova/api.functions'
import { compact, relativeTime } from '@/lib/zova/format'
import { useZova } from '@/lib/zova/store'

import { Avatar, NameBadges } from './avatar'
import { UserProfileDialog } from './follow'

export function postUrl(id: string) {
  return `${window.location.origin}/app/post/${id}`
}

/** One post with like, comment and share actions. */
export function PostCard({
  post,
  onChange,
  onDeleted,
  autoOpenComments = false,
}: {
  post: FeedPost
  onChange: (post: FeedPost) => void
  onDeleted: (id: string) => void
  autoOpenComments?: boolean
}) {
  const [commentsOpen, setCommentsOpen] = useState(autoOpenComments)
  const [shareOpen, setShareOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [likeBusy, setLikeBusy] = useState(false)
  const [burst, setBurst] = useState(false)
  const a = post.author

  const toggleLike = async () => {
    if (likeBusy) return
    const like = !post.liked
    setLikeBusy(true)
    if (like) setBurst(true)
    onChange({ ...post, liked: like, likes: post.likes + (like ? 1 : -1) })
    try {
      const r = await setPostLike({ data: { postId: post.id, like } })
      onChange({ ...post, liked: r.liked, likes: r.likes })
    } catch (err) {
      onChange(post)
      toast(err instanceof Error ? err.message : 'Could not update like')
    } finally {
      setLikeBusy(false)
    }
  }

  const remove = async () => {
    try {
      await deletePost({ data: { postId: post.id } })
      onDeleted(post.id)
      toast('Post deleted')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete the post')
    }
  }

  return (
    <article className="border-b bg-card px-4 py-4">
      <header className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setProfileOpen(true)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          aria-label={`View ${a.name}'s profile`}
        >
          <Avatar person={a} size="sm" showOnline={false} />
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-sm font-semibold">
              <span className="truncate">{a.name}</span>
              <NameBadges person={a} />
            </div>
            <div className="text-xs text-muted-foreground">
              @{a.username} · {relativeTime(post.at)}
            </div>
          </div>
        </button>
        {post.canDelete && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Post options"
              className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <MoreHorizontal className="size-5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem variant="destructive" onSelect={remove}>
                <Trash2 /> Delete post
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      {post.body && (
        <p className="mt-3 text-[15px] leading-relaxed break-words whitespace-pre-wrap">
          {post.body}
        </p>
      )}
      {post.imageUrl && (
        <img
          src={post.imageUrl}
          alt={post.body ? `Photo: ${post.body.slice(0, 80)}` : 'Post photo'}
          loading="lazy"
          decoding="async"
          onDoubleClick={() => !post.liked && void toggleLike()}
          className="mt-3 max-h-[520px] w-full rounded-2xl bg-muted object-cover"
        />
      )}

      {(post.likes > 0 || post.comments > 0 || post.shares > 0) && (
        <div className="mt-3 flex items-center gap-3 text-xs text-muted-foreground">
          {post.likes > 0 && (
            <span className="flex items-center gap-1">
              <span className="grid size-4 place-items-center rounded-full bg-coral">
                <Heart className="size-2.5 fill-white text-white" />
              </span>
              {compact(post.likes)}
            </span>
          )}
          <span className="ml-auto flex gap-3">
            {post.comments > 0 && (
              <button
                type="button"
                className="hover:underline"
                onClick={() => setCommentsOpen(true)}
              >
                {compact(post.comments)}{' '}
                {post.comments === 1 ? 'comment' : 'comments'}
              </button>
            )}
            {post.shares > 0 && (
              <span>
                {compact(post.shares)} {post.shares === 1 ? 'share' : 'shares'}
              </span>
            )}
          </span>
        </div>
      )}

      <div className="mt-2 grid grid-cols-3 border-t pt-1">
        <ActionButton
          onClick={toggleLike}
          active={post.liked}
          label={post.liked ? 'Unlike' : 'Like'}
        >
          <Heart
            onAnimationEnd={() => setBurst(false)}
            className={cn(
              'size-5',
              post.liked && 'fill-coral text-coral',
              burst && 'animate-zova-pop motion-reduce:animate-none',
            )}
          />
          <span className={cn(post.liked && 'text-coral')}>Like</span>
        </ActionButton>
        <ActionButton onClick={() => setCommentsOpen(true)} label="Comment">
          <MessageCircle className="size-5" /> Comment
        </ActionButton>
        <ActionButton onClick={() => setShareOpen(true)} label="Share">
          <Share2 className="size-5" /> Share
        </ActionButton>
      </div>

      <CommentsDialog
        post={post}
        open={commentsOpen}
        onOpenChange={setCommentsOpen}
        onCount={(comments) => onChange({ ...post, comments })}
      />
      <ShareDialog
        post={post}
        open={shareOpen}
        onOpenChange={setShareOpen}
        onShared={(shares) => onChange({ ...post, shares })}
      />
      <UserProfileDialog
        userId={a.id}
        open={profileOpen}
        onOpenChange={setProfileOpen}
      />
    </article>
  )
}

function ActionButton({
  children,
  onClick,
  label,
  active,
}: {
  children: React.ReactNode
  onClick: () => void
  label: string
  active?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      className="flex h-10 items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none"
    >
      {children}
    </button>
  )
}

function CommentsDialog({
  post,
  open,
  onOpenChange,
  onCount,
}: {
  post: FeedPost
  open: boolean
  onOpenChange: (open: boolean) => void
  onCount: (n: number) => void
}) {
  const { me } = useZova()
  const [items, setItems] = useState<Array<PostComment> | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open) return
    let alive = true
    listComments({ data: { postId: post.id } })
      .then((r) => {
        if (alive) {
          setItems(r)
          setError(null)
        }
      })
      .catch((err: unknown) => {
        if (alive)
          setError(
            err instanceof Error ? err.message : 'Could not load comments',
          )
      })
    return () => {
      alive = false
    }
  }, [open, post.id])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || sending) return
    setSending(true)
    try {
      const c = await addComment({ data: { postId: post.id, body } })
      const next = [...(items ?? []), c]
      setItems(next)
      onCount(next.length)
      setText('')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not post comment')
    } finally {
      setSending(false)
    }
  }

  const remove = async (id: number) => {
    try {
      await deleteComment({ data: { commentId: id } })
      const next = (items ?? []).filter((c) => c.id !== id)
      setItems(next)
      onCount(next.length)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not delete comment')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-md flex-col gap-0 p-0">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle>Comments</DialogTitle>
          <DialogDescription>
            On {post.author.name}&apos;s post
          </DialogDescription>
        </DialogHeader>
        <div className="zova-scroll min-h-40 flex-1 overflow-y-auto px-5 py-3">
          {error ? (
            <p
              role="alert"
              className="py-6 text-center text-sm text-destructive"
            >
              {error}
            </p>
          ) : !items ? (
            <div className="space-y-4 py-2" aria-label="Loading comments">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex gap-3">
                  <Skeleton className="size-9 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3.5 w-24" />
                    <Skeleton className="h-3.5 w-3/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No comments yet. Be the first to comment!
            </p>
          ) : (
            <ul className="space-y-4">
              {items.map((c) => (
                <li key={c.id} className="group flex gap-3">
                  <Avatar person={c.author} size="sm" showOnline={false} />
                  <div className="min-w-0 flex-1">
                    <div className="rounded-2xl bg-muted px-3 py-2">
                      <div className="flex items-center gap-1 text-[13px] font-semibold">
                        <span className="truncate">{c.author.name}</span>
                        <NameBadges person={c.author} />
                      </div>
                      <p className="text-sm break-words whitespace-pre-wrap">
                        {c.body}
                      </p>
                    </div>
                    <div className="mt-1 flex gap-3 px-2 text-[11px] text-muted-foreground">
                      {relativeTime(c.at)}
                      {c.canDelete && (
                        <button
                          type="button"
                          onClick={() => void remove(c.id)}
                          className="font-medium hover:text-destructive"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <form
          onSubmit={submit}
          className="flex items-center gap-2 border-t px-4 py-3"
        >
          <Avatar person={me} size="sm" showOnline={false} />
          <label className="sr-only" htmlFor={`comment-${post.id}`}>
            Write a comment
          </label>
          <input
            id={`comment-${post.id}`}
            value={text}
            maxLength={500}
            onChange={(e) => setText(e.target.value)}
            placeholder="Write a comment…"
            className="h-10 flex-1 rounded-full bg-muted px-4 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending}
            aria-label="Post comment"
            className="grid size-10 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-50"
          >
            {sending ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <Send className="size-4" />
            )}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ShareDialog({
  post,
  open,
  onOpenChange: setOpen,
  onShared,
}: {
  post: FeedPost
  open: boolean
  onOpenChange: (open: boolean) => void
  onShared: (shares: number) => void
}) {
  const { chats } = useZova()
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const onOpenChange = (next: boolean) => {
    if (!next) setPicked(new Set())
    setOpen(next)
  }

  const count = async (conversationIds: Array<string>) => {
    const r = await sharePost({
      data: {
        postId: post.id,
        url: window.location.origin,
        conversationIds,
      },
    })
    onShared(r.shares)
  }

  const sendToChats = async () => {
    if (!picked.size) return
    setBusy(true)
    try {
      await count([...picked])
      toast(
        picked.size === 1 ? 'Sent in 1 chat' : `Sent in ${picked.size} chats`,
      )
      onOpenChange(false)
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not share the post')
    } finally {
      setBusy(false)
    }
  }

  const shareOutside = async () => {
    const url = postUrl(post.id)
    const text = `${post.author.name} on ZOVA${post.body ? `: ${post.body.slice(0, 120)}` : ''}`
    try {
      if (navigator.share) {
        await navigator.share({ title: 'ZOVA post', text, url })
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`)
        toast('Link copied')
      }
      onOpenChange(false)
      await count([]).catch(() => {})
    } catch {
      /* cancelled */
    }
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(postUrl(post.id))
      toast('Link copied')
      onOpenChange(false)
      await count([]).catch(() => {})
    } catch {
      toast('Could not copy the link')
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[85vh] max-w-md flex-col">
        <DialogHeader>
          <DialogTitle>Share post</DialogTitle>
          <DialogDescription>
            Send it to your ZOVA chats or share it anywhere.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="rounded-xl"
            onClick={shareOutside}
          >
            <Share2 /> Share via…
          </Button>
          <Button variant="outline" className="rounded-xl" onClick={copy}>
            <Copy /> Copy link
          </Button>
        </div>
        <p className="mt-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          Send in chat
        </p>
        <div className="zova-scroll -mx-2 min-h-0 flex-1 overflow-y-auto">
          {chats.length === 0 ? (
            <p className="px-2 py-4 text-sm text-muted-foreground">
              No chats yet. Start a chat to send posts to friends.
            </p>
          ) : (
            <ul>
              {chats.map((c) => {
                const on = picked.has(c.id)
                return (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted">
                      <Avatar person={c.partner} size="sm" />
                      <span className="flex min-w-0 flex-1 items-center gap-1 text-sm font-medium">
                        <span className="truncate">{c.partner.name}</span>
                        <NameBadges person={c.partner} />
                      </span>
                      <input
                        type="checkbox"
                        className="size-4 accent-[var(--primary)]"
                        checked={on}
                        onChange={() => {
                          const next = new Set(picked)
                          if (on) next.delete(c.id)
                          else next.add(c.id)
                          setPicked(next)
                        }}
                      />
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button
            className="w-full rounded-xl"
            disabled={!picked.size || busy}
            onClick={sendToChats}
          >
            {busy ? (
              <Loader2 className="animate-spin motion-reduce:animate-none" />
            ) : (
              <Send />
            )}
            Send{picked.size ? ` (${picked.size})` : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Inline link to a post, used inside chat messages. */
export function PostLink({ postId, label }: { postId: string; label: string }) {
  return (
    <Link
      to="/app/post/$postId"
      params={{ postId }}
      className="font-medium underline underline-offset-2"
    >
      {label}
    </Link>
  )
}
