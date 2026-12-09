/**
 * Tiny synthesized sound kit for ZOVA (no audio files needed).
 * Browsers only allow audio after a user gesture, so `unlockAudio()` is
 * called on the first click/keypress anywhere in the app.
 */

let ctx: AudioContext | null = null

function audio() {
  if (typeof window === 'undefined') return null
  if (!ctx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
    if (!Ctor) return null
    ctx = new Ctor()
  }
  return ctx
}

export function unlockAudio() {
  const c = audio()
  if (c && c.state === 'suspended') void c.resume()
}

function tone(
  freq: number,
  start: number,
  length: number,
  volume = 0.15,
  type: OscillatorType = 'sine',
) {
  const c = audio()
  if (!c || c.state !== 'running') return
  const t = c.currentTime + start
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  gain.gain.setValueAtTime(0, t)
  gain.gain.linearRampToValueAtTime(volume, t + 0.015)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(c.destination)
  osc.start(t)
  osc.stop(t + length + 0.05)
}

/** Soft two-note "pop" for an incoming message. */
export function playMessageIn() {
  tone(880, 0, 0.18, 0.12)
  tone(1320, 0.09, 0.22, 0.1)
}

/** Short "whoosh" tick for a sent message. */
export function playMessageOut() {
  tone(660, 0, 0.1, 0.07, 'triangle')
}

export function playCallEnd() {
  tone(480, 0, 0.18, 0.12)
  tone(360, 0.2, 0.3, 0.12)
}

export function playConnected() {
  tone(660, 0, 0.12, 0.1)
  tone(990, 0.12, 0.18, 0.1)
}

/**
 * Loops a ring pattern until the returned stop function is called.
 * `incoming` is the ringtone; otherwise it's the caller's ringback tone.
 */
export function startRinging(incoming: boolean) {
  const play = () => {
    if (incoming) {
      ;[0, 0.18, 0.36, 0.9, 1.08, 1.26].forEach((s, i) =>
        tone(i % 2 ? 1046 : 784, s, 0.16, 0.16, 'triangle'),
      )
    } else {
      tone(440, 0, 1.2, 0.06)
      tone(480, 0, 1.2, 0.06)
    }
  }
  play()
  const id = setInterval(play, incoming ? 2600 : 3500)
  return () => clearInterval(id)
}

export function vibrate(pattern: number | Array<number>) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* unsupported */
  }
}

/**
 * Pause the tone engine during a call. A running AudioContext can take over
 * the phone's audio session (iOS) and duck or silence the call audio.
 */
export function suspendSounds() {
  if (ctx && ctx.state === 'running') void ctx.suspend().catch(() => {})
}

/** Resume the tone engine after a call (then play `after`). */
export function resumeSounds(after?: () => void) {
  const c = audio()
  if (!c) return
  if (c.state === 'running') {
    after?.()
    return
  }
  void c
    .resume()
    .then(() => after?.())
    .catch(() => {})
}
