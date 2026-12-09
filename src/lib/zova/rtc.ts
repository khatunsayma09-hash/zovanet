import { getIceServers, pollCall, sendSignal } from './api.functions'
import type { CallKind, CallStatus } from './api.functions'

const FALLBACK_ICE: Array<RTCIceServer> = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

/** How long the callee waits for a dead connection to recover. */
const FAIL_GRACE_MS = 20000

type Handlers = {
  onLocal: (stream: MediaStream | null, error?: string) => void
  onRemote: (stream: MediaStream) => void
  onStatus: (status: CallStatus, answeredAt: number | null) => void
  onConnection: (state: RTCPeerConnectionState) => void
}

/**
 * One WebRTC peer connection for one ZOVA call. Signaling (offer, answer,
 * ICE candidates) travels through the database via server functions, and
 * this class polls for the other side's signals and the call status.
 */
export class CallSession {
  private pc!: RTCPeerConnection
  private local: MediaStream | null = null
  private remote = new MediaStream()
  private afterId = 0
  private pendingIce: Array<RTCIceCandidateInit> = []
  private stopped = false
  private pollTimer: ReturnType<typeof setTimeout> | null = null
  private lastStatus: CallStatus | null = null
  private restarted = false
  private failTimer: ReturnType<typeof setTimeout> | null = null
  private reportedConnected = false

  constructor(
    private callId: string,
    private role: 'caller' | 'callee',
    private kind: CallKind,
    private h: Handlers,
  ) {}

  private async loadIceServers(): Promise<Array<RTCIceServer>> {
    try {
      const res = await getIceServers()
      if (res.iceServers.length) return res.iceServers
    } catch {
      /* use public STUN only */
    }
    return FALLBACK_ICE
  }

  private createPeer(iceServers: Array<RTCIceServer>) {
    const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 4 })
    pc.onicecandidate = (e) => {
      if (e.candidate) void this.signal('ice', e.candidate.toJSON())
    }
    pc.ontrack = (e) => {
      const tracks = new Set(this.remote.getTracks())
      const incoming = e.streams[0]?.getTracks() ?? []
      for (const t of [...incoming, e.track]) {
        if (!tracks.has(t)) {
          this.remote.addTrack(t)
          tracks.add(t)
        }
      }
      // Re-emit when media actually starts flowing on the track.
      e.track.onunmute = () => this.emitRemote()
      this.emitRemote()
    }
    pc.onconnectionstatechange = () => this.onState()
    pc.oniceconnectionstatechange = () => this.onState()
    this.pc = pc
  }

  /** Hand out a fresh MediaStream object so React and <video> refresh. */
  private emitRemote() {
    if (this.stopped) return
    this.h.onRemote(new MediaStream(this.remote.getTracks()))
  }

  private onState() {
    if (this.stopped) return
    const conn = this.pc.connectionState
    const ice = this.pc.iceConnectionState
    const connected =
      conn === 'connected' || ice === 'connected' || ice === 'completed'
    if (connected) {
      if (this.failTimer) clearTimeout(this.failTimer)
      this.failTimer = null
      if (!this.reportedConnected) {
        this.reportedConnected = true
        this.h.onConnection('connected')
      }
      return
    }
    if (conn === 'failed' || ice === 'failed') {
      // The caller tries one ICE restart (new route / relay) before giving up.
      if (this.role === 'caller' && !this.restarted) {
        this.restarted = true
        void this.restart()
        this.armFailTimer()
        return
      }
      if (this.role === 'caller') {
        this.h.onConnection('failed')
        return
      }
      this.armFailTimer()
    } else if (conn === 'disconnected' || ice === 'disconnected') {
      this.armFailTimer()
    }
  }

  private armFailTimer() {
    if (this.failTimer) return
    this.failTimer = setTimeout(() => {
      this.failTimer = null
      if (this.stopped) return
      const c = this.pc.connectionState
      const i = this.pc.iceConnectionState
      if (c !== 'connected' && i !== 'connected' && i !== 'completed') {
        this.h.onConnection('failed')
      }
    }, FAIL_GRACE_MS)
  }

  private async restart() {
    try {
      const offer = await this.pc.createOffer({ iceRestart: true })
      await this.pc.setLocalDescription(offer)
      await this.signal('offer', { type: offer.type, sdp: offer.sdp })
    } catch (err) {
      console.warn('ZOVA ICE restart failed', err)
    }
  }

  async start() {
    const [iceServers, media] = await Promise.all([
      this.loadIceServers(),
      this.getMedia(),
    ])
    this.local = media
    if (this.stopped) {
      this.local?.getTracks().forEach((t) => t.stop())
      return
    }
    this.createPeer(iceServers)
    if (this.local) {
      for (const track of this.local.getTracks()) {
        this.pc.addTrack(track, this.local)
      }
    }
    // Make sure we can still receive media even without our own devices.
    const kinds = this.kind === 'video' ? ['audio', 'video'] : ['audio']
    for (const k of kinds) {
      if (!this.local?.getTracks().some((t) => t.kind === k)) {
        this.pc.addTransceiver(k, { direction: 'recvonly' })
      }
    }
    if (this.role === 'caller') {
      const offer = await this.pc.createOffer()
      await this.pc.setLocalDescription(offer)
      await this.signal('offer', { type: offer.type, sdp: offer.sdp })
    }
    void this.poll()
  }

  private async getMedia(): Promise<MediaStream | null> {
    const md = navigator.mediaDevices
    if (!md?.getUserMedia) {
      this.h.onLocal(null, 'This browser cannot access the microphone.')
      return null
    }
    try {
      const s = await md.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video:
          this.kind === 'video'
            ? {
                facingMode: 'user',
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : false,
      })
      this.h.onLocal(s)
      return s
    } catch (err) {
      const denied =
        err instanceof DOMException &&
        (err.name === 'NotAllowedError' || err.name === 'SecurityError')
      if (!denied) {
        // Retry with the simplest constraints (some phones reject extras).
        try {
          const s = await md.getUserMedia({
            audio: true,
            video: this.kind === 'video',
          })
          this.h.onLocal(s)
          return s
        } catch {
          /* try audio only */
        }
      }
      if (this.kind === 'video' && !denied) {
        try {
          const s = await md.getUserMedia({ audio: true, video: false })
          this.h.onLocal(s, 'Camera unavailable — continuing with audio.')
          return s
        } catch {
          /* fall through */
        }
      }
      this.h.onLocal(
        null,
        'Microphone access was blocked. Allow it in your browser to talk.',
      )
      return null
    }
  }

  private async signal(type: 'offer' | 'answer' | 'ice', payload: object) {
    if (this.stopped) return
    const clean: Record<string, string | number | null> = {}
    for (const [k, v] of Object.entries(payload)) {
      if (typeof v === 'string' || typeof v === 'number' || v === null)
        clean[k] = v
    }
    try {
      await sendSignal({
        data: { callId: this.callId, type, payload: clean },
      })
    } catch {
      /* the poll loop will notice if the call is gone */
    }
  }

  private async poll() {
    if (this.stopped) return
    try {
      const res = await pollCall({
        data: { callId: this.callId, afterId: this.afterId },
      })
      if (this.stopped) return
      if (res.status !== this.lastStatus) {
        this.lastStatus = res.status
        this.h.onStatus(res.status, res.answeredAt)
      }
      for (const s of res.signals) {
        this.afterId = Math.max(this.afterId, s.id)
        await this.handleSignal(s.type, s.payload)
      }
      if (res.status !== 'ringing' && res.status !== 'active') return
    } catch {
      /* transient network error — retry */
    }
    const connected = this.reportedConnected
    this.pollTimer = setTimeout(() => void this.poll(), connected ? 2000 : 700)
  }

  private async handleSignal(type: string, payload: unknown) {
    try {
      if (type === 'offer' && this.role === 'callee') {
        if (this.pc.signalingState !== 'stable') {
          await this.pc.setLocalDescription({ type: 'rollback' })
        }
        await this.pc.setRemoteDescription(payload as RTCSessionDescriptionInit)
        await this.flushIce()
        const answer = await this.pc.createAnswer()
        await this.pc.setLocalDescription(answer)
        await this.signal('answer', { type: answer.type, sdp: answer.sdp })
      } else if (type === 'answer' && this.role === 'caller') {
        if (this.pc.signalingState === 'have-local-offer') {
          await this.pc.setRemoteDescription(
            payload as RTCSessionDescriptionInit,
          )
          await this.flushIce()
        }
      } else if (type === 'ice') {
        const c = payload as RTCIceCandidateInit
        if (!c.candidate) return
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(c)
        else this.pendingIce.push(c)
      }
    } catch (err) {
      console.warn('ZOVA call signaling error', err)
    }
  }

  private async flushIce() {
    const list = this.pendingIce
    this.pendingIce = []
    for (const c of list) {
      try {
        await this.pc.addIceCandidate(c)
      } catch {
        /* ignore bad candidate */
      }
    }
  }

  setMuted(muted: boolean) {
    this.local?.getAudioTracks().forEach((t) => (t.enabled = !muted))
  }

  setCameraOff(off: boolean) {
    this.local?.getVideoTracks().forEach((t) => (t.enabled = !off))
  }

  async flipCamera(facingMode: 'user' | 'environment') {
    if (!this.local) return
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode },
        audio: false,
      })
      const next = s.getVideoTracks()[0]
      const sender = this.pc.getSenders().find((x) => x.track?.kind === 'video')
      await sender?.replaceTrack(next)
      this.local.getVideoTracks().forEach((t) => {
        t.stop()
        this.local?.removeTrack(t)
      })
      this.local.addTrack(next)
      this.h.onLocal(this.local)
    } catch {
      /* single camera */
    }
  }

  stop() {
    this.stopped = true
    if (this.pollTimer) clearTimeout(this.pollTimer)
    if (this.failTimer) clearTimeout(this.failTimer)
    this.local?.getTracks().forEach((t) => t.stop())
    this.remote.getTracks().forEach((t) => t.stop())
    try {
      this.pc.close()
    } catch {
      /* already closed */
    }
  }
}
