import { getStore } from '@netlify/blobs'
import { createFileRoute } from '@tanstack/react-router'

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

/** Serves post photos from Netlify Blobs. Keys are versioned, so cache hard. */
export const Route = createFileRoute('/api/post-image/$key')({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const key = params.key
        const ext = /^[a-zA-Z0-9-]+\.(jpg|png|webp)$/.exec(key)?.[1]
        if (!ext) return new Response('Not found', { status: 404 })
        const data = await getStore('post-images').get(key, {
          type: 'arrayBuffer',
        })
        if (!data) return new Response('Not found', { status: 404 })
        return new Response(data, {
          headers: {
            'Content-Type': TYPES[ext],
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        })
      },
    },
  },
})
