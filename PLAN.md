# ZOVA Roadmap

ZOVA is an online-first messaging network: people find each other by
@username (there is intentionally no phone-contacts screen), chat, make
voice/video calls, and share files.

## Milestone 1 — Product surface ✅
- Landing page (`/`) with product story and calls to action.
- App shell (`/app`) with Chats, Conversation, Calls, Profile and Settings.
- New-chat dialog that searches the network by name/@username (replaces Contacts).
- Simulated delivery/read ticks, typing indicator and replies.
- Call screen with ringing → connected timer, mute/speaker/camera controls and a
  live local camera self-view for video calls; finished calls are logged.
- Dark mode and preferences saved in the browser.
- (Fixtures were removed in Milestones 2–5; all data is now real.)

## Milestone 2 — Accounts ✅
- Sign up / log in with Netlify Identity (email + Google).
- Onboarding: choose a unique @username, display name, avatar.
- Protect `/app/*`; real "Log out" and active sessions.

## Milestone 3 — Data model & persistence ✅
- Netlify Database (Postgres + Drizzle): `users`, `conversations`,
  `conversation_members`, `messages`, `calls`, `blocks`, `preferences`.
- Server functions for listing chats, loading history (paginated), sending
  messages, user search by username, profile edits.
- Swap the fixtures/store for server data; keep the same screen components.

## Milestone 4 — Realtime messaging ✅ (polling)
- Live delivery between users (WebSocket/SSE provider or polling fallback).
- Presence (online / last seen) honoring the privacy toggles.
- Typing indicators and true delivered/read receipts; unread counts.

## Milestone 5 — Real voice & video calls ✅ (STUN + TURN relay)
- WebRTC peer connections with a signaling channel and TURN/STUN servers.
- Incoming-call screen with accept/decline, call history from the database.

## Milestone 6 — Sharing & media
- File/photo uploads stored in Netlify Blobs, previews via Image CDN.
- Voice messages (MediaRecorder), storage usage in Settings.

## Milestone 7 — Safety & polish
- Blocking and reporting, verified/official accounts, rate limiting.
- Web push notifications, installable PWA, group chats.

## Status notes (Milestones 2–5)
- Email/password sign-up, login, confirmation and password reset via Netlify
  Identity (`/login`, `src/components/zova/auth-callback.tsx`). Google login
  is not wired yet.
- Onboarding picks a unique @username (`profiles` table).
- Server functions in `src/lib/zova/api.functions.ts`; schema in `db/schema.ts`.
- Realtime is short polling (sync every 2.5s, open chat every 1.5s, calls 0.7s).
  Swap for WebSockets/SSE when traffic grows.
- Calls: WebRTC peer-to-peer, signaling stored in `call_signals`
  (`src/lib/zova/rtc.ts`). ICE servers come from the `getIceServers` server
  function: STUN plus a TURN relay from env vars (`TURN_URLS`/`TURN_USERNAME`/
  `TURN_CREDENTIAL`, or `CLOUDFLARE_TURN_KEY_ID`/`CLOUDFLARE_TURN_API_TOKEN`,
  or `METERED_TURN_APP`/`METERED_TURN_API_KEY`), falling back to the public
  Open Relay. The caller does one ICE restart before a call counts as failed.
- Sounds are synthesized with Web Audio (`src/lib/zova/sounds.ts`).
- Still to do from Milestone 6: file/photo sharing and voice messages.

## Status notes (profiles & social)
- Profile photos: resized to 512px JPEG in the browser (`src/lib/zova/image.ts`),
  stored in the `avatars` Netlify Blobs store, served by `/api/avatar/$key`
  (versioned keys, cached immutably). `profiles.avatar_key` holds the key.
- Follow graph in the `follows` table; follower/following counts, Follow /
  Follow back buttons and lists live in `src/components/zova/follow.tsx`.
  Tap a chat header to open the partner's profile card.
- Call audio plays through `src/lib/zova/call-audio.ts`. The speaker button
  switches loudspeaker mode (louder sound, plus a loudspeaker output where
  the browser supports picking one). It never mutes the call.
