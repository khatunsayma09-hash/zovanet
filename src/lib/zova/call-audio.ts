/**
 * Plays the remote call audio through one hidden <audio> element.
 *
 * Earlier versions amplified "speaker mode" through Web Audio while muting
 * the element. On many phones (iOS Safari especially) Web Audio never
 * receives remote WebRTC audio, so calls went silent. The element is now
 * always the sound source, unmuted at full volume:
 *
 * - Speaker mode routes it to a loudspeaker output when the browser lets
 *   the page choose one (setSinkId); otherwise the system decides.
 * - A watchdog restarts playback if the browser pauses it (track changes,
 *   srcObject swaps, interruptions).
 */

type SinkElement = HTMLMediaElement & {
  setSinkId?: (id: string) => Promise<void>
}

/** Kept for callers; nothing to unlock now that Web Audio isn't used. */
export function primeCallAudio() {}

async function findLoudspeaker(): Promise<string | null> {
  try {
    const devices = await navigator.mediaDevices?.enumerateDevices()
    const outs = (devices ?? []).filter((d) => d.kind === 'audiooutput')
    const spk = outs.find((d) => /speaker|loud/i.test(d.label))
    return spk?.deviceId ?? null
  } catch {
    return null
  }
}

export class CallAudio {
  private el: SinkElement
  private stream: MediaStream | null = null
  private speaker: boolean | null = null
  private onBlocked: () => void
  private watchdog: ReturnType<typeof setInterval>
  private blocked = false

  constructor(el: HTMLAudioElement, onBlocked: () => void) {
    this.el = el as SinkElement
    this.el.autoplay = true
    this.el.muted = false
    this.el.volume = 1
    this.el.setAttribute('playsinline', '')
    this.onBlocked = onBlocked
    this.watchdog = setInterval(() => this.play(), 1500)
  }

  set(stream: MediaStream | null, speaker: boolean) {
    if (this.el.srcObject !== stream) {
      // Swap only when the audio tracks actually change to avoid restarts.
      const prev = this.stream?.getAudioTracks().map((t) => t.id) ?? []
      const next = stream?.getAudioTracks().map((t) => t.id) ?? []
      const same =
        !!stream &&
        !!this.stream &&
        prev.length === next.length &&
        prev.every((id, i) => id === next[i])
      if (!same) {
        this.stream = stream
        this.el.srcObject = stream
      }
    }
    if (speaker !== this.speaker) {
      this.speaker = speaker
      void this.route(speaker)
    }
    this.play()
  }

  /** Retry playback after the user taps (autoplay unblock). */
  resume() {
    this.blocked = false
    this.play()
  }

  private play() {
    const el = this.el
    if (!this.stream || this.blocked) return
    if (el.muted) el.muted = false
    if (el.volume !== 1) el.volume = 1
    if (!el.paused) return
    void el.play().catch((err: unknown) => {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        this.blocked = true
        this.onBlocked()
      }
    })
  }

  private async route(speaker: boolean) {
    if (!this.el.setSinkId) return
    const id = speaker ? await findLoudspeaker() : ''
    if (id === null || speaker !== this.speaker) return
    await this.el.setSinkId(id).catch(() => {})
    this.play()
  }

  destroy() {
    clearInterval(this.watchdog)
    this.el.srcObject = null
    this.stream = null
  }
}
