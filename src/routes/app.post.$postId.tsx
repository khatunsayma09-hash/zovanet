import { Link, createFileRoute, useRouter } from '@tanstack/react-router'
import { ArrowLeft, Newspaper } from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { PostCard } from '@/components/zova/post-card'
import { IconButton } from '@/components/zova/screen-header'
import { getPost } from '@/lib/zova/api.functions'
import type { FeedPost } from '@/lib/zova/api.functions'

export const Route = createFileRoute('/app/post/$postId')({
  head: () => ({ meta: [{ title: 'ZOVA · Post' }] }),
  component: PostScreen,
})

function PostScreen() {
  const { postId } = Route.useParams()
  const router = useRouter()
  const [post, setPost] = useState<FeedPost | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let alive = true
    getPost({ data: { postId } })
      .then((r) => {
        if (alive) setPost(r.post)
      })
      .catch((err: unknown) => {
        if (alive)
          setError(err instanceof Error ? err.message : 'Could not load post')
      })
    return () => {
      alive = false
    }
  }, [postId, attempt])

  return (
    <>
      <header className="zova-topbar z-10 flex shrink-0 items-center gap-2 border-b bg-card/85 backdrop-blur-xl px-3">
        <IconButton label="Back" onClick={() => router.history.back()}>
          <ArrowLeft className="size-5" />
        </IconButton>
        <h1 className="text-lg font-bold tracking-tight">Post</h1>
      </header>
      <main className="zova-scroll flex-1 overflow-y-auto bg-background">
        {error ? (
          <div className="px-6 py-16 text-center">
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setError(null)
                setAttempt((a) => a + 1)
              }}
            >
              Try again
            </Button>
          </div>
        ) : post === undefined ? (
          <div
            className="space-y-3 bg-card px-4 py-4"
            aria-label="Loading post"
          >
            <div className="flex items-center gap-3">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="h-4 w-32" />
            </div>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-48 w-full rounded-2xl" />
          </div>
        ) : post === null ? (
          <div className="flex flex-col items-center px-8 py-16 text-center text-muted-foreground">
            <Newspaper className="size-10" />
            <h2 className="mt-3 font-semibold text-foreground">
              This post is no longer available
            </h2>
            <Link
              to="/app/feed"
              className="mt-4 text-sm font-medium text-primary hover:underline"
            >
              Go to Feed
            </Link>
          </div>
        ) : (
          <PostCard
            post={post}
            onChange={setPost}
            onDeleted={() => void router.navigate({ to: '/app/feed' })}
          />
        )}
      </main>
    </>
  )
}
