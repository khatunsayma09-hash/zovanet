import { createFileRoute } from '@tanstack/react-router'
import { Crown, ImagePlus, Loader2, Newspaper, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, NameBadges } from '@/components/zova/avatar'
import { BottomNav } from '@/components/zova/bottom-nav'
import { PostCard } from '@/components/zova/post-card'
import { ScreenHeader } from '@/components/zova/screen-header'
import { createPost, listPosts } from '@/lib/zova/api.functions'
import type { FeedPost } from '@/lib/zova/api.functions'
import { imageFileToPostDataUrl } from '@/lib/zova/image'
import { useZova } from '@/lib/zova/store'

export const Route = createFileRoute('/app/feed')({
  head: () => ({ meta: [{ title: 'ZOVA · Feed' }] }),
  component: FeedScreen,
})

function FeedScreen() {
  const [posts, setPosts] = useState<Array<FeedPost> | null>(null)
  const [canPost, setCanPost] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      const r = await listPosts({ data: {} })
      setPosts(r.posts)
      setCanPost(r.canPost)
      setHasMore(r.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the feed')
    }
  }, [])

  useEffect(() => {
    let alive = true
    listPosts({ data: {} })
      .then((r) => {
        if (!alive) return
        setPosts(r.posts)
        setCanPost(r.canPost)
        setHasMore(r.hasMore)
      })
      .catch((err: unknown) => {
        if (alive)
          setError(
            err instanceof Error ? err.message : 'Could not load the feed',
          )
      })
    return () => {
      alive = false
    }
  }, [])

  const more = async () => {
    const last = posts?.at(-1)
    if (!last || loadingMore) return
    setLoadingMore(true)
    try {
      const r = await listPosts({ data: { before: last.at } })
      setPosts((p) => [...(p ?? []), ...r.posts])
      setHasMore(r.hasMore)
    } catch {
      toast('Could not load more posts')
    } finally {
      setLoadingMore(false)
    }
  }

  const update = (next: FeedPost) =>
    setPosts((p) => p?.map((x) => (x.id === next.id ? next : x)) ?? p)
  const removed = (id: string) =>
    setPosts((p) => p?.filter((x) => x.id !== id) ?? p)

  return (
    <>
      <ScreenHeader title="Feed" />
      <main className="zova-scroll flex-1 overflow-y-auto bg-background">
        {canPost && (
          <Composer
            onPosted={(p) => setPosts((list) => [p, ...(list ?? [])])}
          />
        )}
        {error ? (
          <div className="px-6 py-16 text-center">
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button variant="outline" className="mt-4" onClick={load}>
              Try again
            </Button>
          </div>
        ) : !posts ? (
          <div aria-label="Loading posts">
            {[0, 1].map((i) => (
              <div key={i} className="space-y-3 border-b bg-card px-4 py-4">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-10 rounded-full" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                </div>
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-48 w-full rounded-2xl" />
                <Skeleton className="h-9 w-full" />
              </div>
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="flex flex-col items-center px-8 py-16 text-center text-muted-foreground">
            <span className="grid size-16 place-items-center rounded-3xl bg-primary-soft text-primary">
              <Newspaper className="size-8" />
            </span>
            <h2 className="mt-4 font-semibold text-foreground">No posts yet</h2>
            <p className="mt-1 max-w-64 text-sm">
              {canPost
                ? 'Share your first update with everyone on ZOVA.'
                : 'Updates from the ZOVA Founder & CEO will show up here.'}
            </p>
          </div>
        ) : (
          <>
            {posts.map((p) => (
              <PostCard
                key={p.id}
                post={p}
                onChange={update}
                onDeleted={removed}
              />
            ))}
            {hasMore && (
              <div className="p-4 text-center">
                <Button variant="outline" onClick={more} disabled={loadingMore}>
                  {loadingMore && (
                    <Loader2 className="animate-spin motion-reduce:animate-none" />
                  )}
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </main>
      <BottomNav />
    </>
  )
}

function Composer({ onPosted }: { onPosted: (p: FeedPost) => void }) {
  const { me } = useZova()
  const [text, setText] = useState('')
  const [image, setImage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const pick = async (file: File | undefined) => {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast('Please choose an image file')
      return
    }
    try {
      setImage(await imageFileToPostDataUrl(file))
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not open the photo')
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if ((!text.trim() && !image) || busy) return
    setBusy(true)
    try {
      const p = await createPost({
        data: { body: text.trim(), imageDataUrl: image ?? undefined },
      })
      onPosted(p)
      setText('')
      setImage(null)
      toast('Posted')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not publish the post')
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="border-b bg-card px-4 py-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-muted-foreground">
        <Crown className="size-3.5 text-[#b8860b]" aria-hidden />
        Only you can post on ZOVA
      </div>
      <div className="mt-3 flex gap-3">
        <Avatar person={me} size="sm" showOnline={false} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1 text-sm font-semibold">
            <span className="truncate">{me.name}</span>
            <NameBadges person={me} />
          </div>
          <label htmlFor="post-text" className="sr-only">
            Write a post
          </label>
          <textarea
            id="post-text"
            value={text}
            maxLength={2000}
            rows={3}
            disabled={busy}
            onChange={(e) => setText(e.target.value)}
            placeholder="What's new on ZOVA?"
            className="mt-2 w-full resize-none rounded-xl bg-muted px-3 py-2.5 text-[15px] outline-none focus:ring-2 focus:ring-ring"
          />
          {image && (
            <div className="relative mt-2">
              <img
                src={image}
                alt="Selected photo"
                className="max-h-72 w-full rounded-2xl object-cover"
              />
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => setImage(null)}
                className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-black/60 text-white"
              >
                <X className="size-4" />
              </button>
            </div>
          )}
          <div className="mt-2 flex items-center justify-between">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-primary"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
            >
              <ImagePlus /> Photo
            </Button>
            <Button
              type="submit"
              size="sm"
              className="rounded-full px-5"
              disabled={busy || (!text.trim() && !image)}
            >
              {busy && (
                <Loader2 className="animate-spin motion-reduce:animate-none" />
              )}
              Post
            </Button>
          </div>
        </div>
      </div>
    </form>
  )
}
