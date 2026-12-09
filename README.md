# ZOVA — Connect. Chat. Call. Share.

ZOVA is an online-first messaging web app. People find each other by
**@username** across the network (no phone contacts), chat, start voice and
video calls, and share files.

## What's in the app today
- **Landing page** (`/`) — product story and entry point.
- **Chats** (`/app`) — search, filters (All / Unread / Official), pinned chats,
  unread badges, and a **New chat** dialog to find anyone by @username.
- **Conversation** (`/app/chat/:id`) — send messages, emoji picker, file sharing,
  sent/delivered/read ticks, typing indicator, pin/delete chat.
- **Calls** (`/app/calls`) — call history with missed filter and quick redial;
  full-screen call UI with timer, mute, speaker and camera controls (video calls
  show your real camera preview).
- **Profile** (`/app/profile`) — edit name, username and bio; share profile link.
- **Settings** (`/app/settings`) — dark mode, notifications, privacy toggles.

Conversations and other users are currently sample data
(`src/lib/zova/fixtures.ts`) with simulated replies. Real accounts, storage,
realtime delivery and WebRTC calling are next — see [PLAN.md](PLAN.md).

## Tech
TanStack Start (React 19, TanStack Router), Vite, Tailwind CSS 4, shadcn/ui
(Radix), lucide-react icons, sonner toasts — deployed on Netlify.

## Run locally
```bash
pnpm install
netlify dev      # or: pnpm dev
```
