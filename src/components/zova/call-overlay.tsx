import {
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  SwitchCamera,
  Video,
  VideoOff,
  Volume1,
  Volume2,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'
import { CallAudio, primeCallAudio } from '@/lib/zova/call-audio'
import { duration } from '@/lib/zova/format'
import { useZova } from '@/lib/zova/store'

import { Avatar, NameBadges } from './avatar'

function useStream(
  ref: React.RefObject<HTMLMediaElement | null>,
  stream: MediaStream | null,
  onBlocked?: () => void,
) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el.srcObject !== stream) el.srcObject = stream
    if (stream && el.paused) {
      void el.play().catch((err: unknown) => {
        // Browsers block audible autoplay until the user taps the page.
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          onBlocked?.()
        }
      })
    }
  })
}

export function CallOverlay() {
  const { activeCall: call, acceptCall, updateCall, endCall } = useZova()
  const [now, setNow] = useState(0)
  const localRef = useRef<HTMLVideoElement>(null)
  const remoteVideoRef = useRef<HTMLVideoElement>(null)
  const remoteAudioRef = useRef<HTMLAudioElement>(null)
  const [, force] = useState(0)
  const [soundBlocked, setSoundBlocked] = useState(false)

  const remote = call?.remoteStream ?? null
  const local = call?.localStream ?? null
  useStream(localRef, local)
  // Video element is picture-only; all call sound goes through CallAudio.
  useStream(remoteVideoRef, call?.kind === 'video' ? remote : null)

  const audioRef = useRef<CallAudio | null>(null)
  const hasCall = !!call
  useEffect(() => {
    const el = remoteAudioRef.current
    if (!hasCall || !el) return
    const player = new CallAudio(el, () => setSoundBlocked(true))
    audioRef.current = player
    return () => {
      player.destroy()
      audioRef.current = null
    }
  }, [hasCall])
  const speaker = call?.speaker ?? false
  useEffect(() => {
    audioRef.current?.set(remote, speaker)
  })

  const enableSound = () => {
    audioRef.current?.resume()
    const v = remoteVideoRef.current
    if (v?.srcObject && v.paused) void v.play().catch(() => {})
    setSoundBlocked(false)
  }

  // Re-render when the remote side adds/removes tracks (e.g. camera arrives).
  useEffect(() => {
    if (!remote) return
    const bump = () => force((n) => n + 1)
    remote.addEventListener('addtrack', bump)
    remote.addEventListener('removetrack', bump)
    return () => {
      remote.removeEventListener('addtrack', bump)
      remote.removeEventListener('removetrack', bump)
    }
  }, [remote])

  const connected = call?.phase === 'connected'
  const startedAt = call?.startedAt ?? null
  useEffect(() => {
    if (!connected || !startedAt) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [connected, startedAt])
  const elapsed =
    connected && startedAt && now
      ? Math.max(0, Math.round((now - startedAt) / 1000))
      : 0

  if (!call) return null
  const p = call.partner
  const isVideo = call.kind === 'video'
  const remoteHasVideo =
    isVideo &&
    !!remote?.getVideoTracks().some((t) => t.readyState === 'live' && !t.muted)
  const showRemoteVideo =
    remoteHasVideo &&
    (call.phase === 'connected' || call.phase === 'connecting')
  const localHasVideo = !!local?.getVideoTracks().length

  const status =
    call.phase === 'incoming'
      ? isVideo
        ? 'Incoming video call…'
        : 'Incoming voice call…'
      : call.phase === 'ringing'
        ? call.id
          ? 'Ringing…'
          : 'Calling…'
        : call.phase === 'connecting'
          ? 'Connecting…'
          : call.phase === 'ended'
            ? (call.endLabel ?? 'Call ended')
            : duration(elapsed)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${isVideo ? 'Video' : 'Voice'} call with ${p.name}`}
      className="animate-zova-rise absolute inset-0 z-50 flex flex-col items-center justify-between overflow-hidden bg-gradient-to-b from-[#0F1420] to-[#1A2132] px-6 pt-16 pb-12 text-white"
    >
      {/* Remote media */}
      <audio ref={remoteAudioRef} autoPlay className="hidden" />
      {isVideo && (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          muted
          className={cn(
            'absolute inset-0 size-full bg-black object-cover',
            !showRemoteVideo && 'hidden',
          )}
        />
      )}
      {!showRemoteVideo && (
        <div
          className="pointer-events-none absolute inset-0 opacity-40 blur-3xl"
          style={{ background: p.color }}
        />
      )}

      <div
        className={cn(
          'relative flex flex-col items-center text-center',
          showRemoteVideo &&
            'rounded-2xl bg-black/35 px-4 py-2 backdrop-blur-sm',
        )}
      >
        {!showRemoteVideo && (
          <span className="mb-6 rounded-full bg-white/10 px-3 py-1 text-xs font-medium tracking-wide text-white/70">
            {isVideo ? 'ZOVA video' : 'ZOVA voice'} · peer-to-peer encrypted
          </span>
        )}
        {!showRemoteVideo && (
          <Avatar
            person={p}
            size="xl"
            showOnline={false}
            className={cn(
              (call.phase === 'ringing' || call.phase === 'incoming') &&
                'animate-zova-pulse motion-reduce:animate-none',
            )}
          />
        )}
        <h2
          className={cn(
            'font-bold',
            showRemoteVideo ? 'text-lg' : 'mt-6 text-2xl',
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            {p.name}
            <NameBadges person={p} tickClassName="size-5" />
          </span>
        </h2>
        <p
          className={cn(
            'mt-1 text-sm tabular-nums',
            call.phase === 'connected' ? 'text-success' : 'text-white/70',
          )}
          aria-live="polite"
        >
          {status}
        </p>
      </div>

      {soundBlocked && call.phase !== 'ended' && call.phase !== 'incoming' && (
        <button
          type="button"
          onClick={enableSound}
          className="relative z-20 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-[#0F1420] shadow-lg"
        >
          Tap to turn on call sound
        </button>
      )}

      {/* Local self-view */}
      {isVideo && call.phase !== 'incoming' && call.phase !== 'ended' && (
        <div className="absolute top-16 right-4 z-10 h-36 w-24 overflow-hidden rounded-2xl border border-white/15 bg-black/50 shadow-xl">
          <video
            ref={localRef}
            autoPlay
            playsInline
            muted
            className={cn(
              'size-full object-cover',
              call.facing === 'user' && 'scale-x-[-1]',
              (!localHasVideo || call.cameraOff) && 'hidden',
            )}
          />
          {(!localHasVideo || call.cameraOff) && (
            <div className="grid size-full place-items-center p-2 text-center text-[10px] text-white/60">
              {call.cameraOff
                ? 'Camera off'
                : local
                  ? 'No camera'
                  : 'Starting camera…'}
            </div>
          )}
        </div>
      )}

      {call.phase === 'incoming' ? (
        <div className="relative flex w-full max-w-xs items-center justify-around">
          <div className="flex flex-col items-center gap-2 text-xs text-white/70">
            <button
              type="button"
              onClick={endCall}
              aria-label="Decline call"
              className="grid size-16 place-items-center rounded-full bg-destructive text-white shadow-lg shadow-destructive/30 transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-white/40 focus-visible:outline-none motion-reduce:transition-none"
            >
              <PhoneOff className="size-7" />
            </button>
            Decline
          </div>
          <div className="flex flex-col items-center gap-2 text-xs text-white/70">
            <button
              type="button"
              onClick={() => {
                primeCallAudio()
                void acceptCall()
              }}
              aria-label="Accept call"
              className="grid size-16 animate-bounce place-items-center rounded-full bg-success text-white shadow-lg shadow-success/30 focus-visible:ring-4 focus-visible:ring-white/40 focus-visible:outline-none motion-reduce:animate-none"
            >
              {isVideo ? (
                <Video className="size-7" />
              ) : (
                <Phone className="size-7" />
              )}
            </button>
            Accept
          </div>
        </div>
      ) : call.phase === 'ended' ? (
        <button
          type="button"
          onClick={endCall}
          className="relative rounded-full bg-white/12 px-6 py-3 text-sm font-semibold hover:bg-white/20"
        >
          Close
        </button>
      ) : (
        <div className="relative flex items-center gap-4">
          <CallButton
            label={call.muted ? 'Unmute' : 'Mute'}
            active={call.muted}
            onClick={() => updateCall({ muted: !call.muted })}
          >
            {call.muted ? <MicOff /> : <Mic />}
          </CallButton>
          {isVideo && (
            <CallButton
              label={call.cameraOff ? 'Turn camera on' : 'Turn camera off'}
              active={call.cameraOff}
              onClick={() => updateCall({ cameraOff: !call.cameraOff })}
            >
              {call.cameraOff ? <VideoOff /> : <Video />}
            </CallButton>
          )}
          {isVideo && (
            <CallButton
              label="Switch camera"
              active={false}
              onClick={() =>
                updateCall({
                  facing: call.facing === 'user' ? 'environment' : 'user',
                })
              }
            >
              <SwitchCamera />
            </CallButton>
          )}
          <CallButton
            label={call.speaker ? 'Turn speaker off' : 'Turn speaker on'}
            active={call.speaker}
            onClick={() => {
              primeCallAudio()
              updateCall({ speaker: !call.speaker })
            }}
          >
            {call.speaker ? <Volume2 /> : <Volume1 />}
          </CallButton>
          <button
            type="button"
            onClick={endCall}
            aria-label="End call"
            className="grid size-16 place-items-center rounded-full bg-destructive text-white shadow-lg shadow-destructive/30 transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-white/40 focus-visible:outline-none motion-reduce:transition-none"
          >
            <PhoneOff className="size-7" />
          </button>
        </div>
      )}
    </div>
  )
}

function CallButton({
  label,
  active,
  onClick,
  children,
}: {
  label: string
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'grid size-14 place-items-center rounded-full transition-colors focus-visible:ring-4 focus-visible:ring-white/40 focus-visible:outline-none motion-reduce:transition-none [&_svg]:size-6',
        active
          ? 'bg-white text-[#0F1420]'
          : 'bg-white/12 text-white hover:bg-white/20',
      )}
    >
      {children}
    </button>
  )
}
