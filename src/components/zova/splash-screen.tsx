import { useEffect, useState } from 'react'

/**
 * Launch screen shown while the app boots, like a native app's splash.
 * It is server-rendered so it covers the first paint, then fades out once
 * the app has hydrated. A CSS fallback hides it even if scripts fail.
 */
export function SplashScreen() {
  const [phase, setPhase] = useState<'show' | 'hide' | 'gone'>('show')

  useEffect(() => {
    const hide = window.setTimeout(() => setPhase('hide'), 650)
    const gone = window.setTimeout(() => setPhase('gone'), 1100)
    return () => {
      window.clearTimeout(hide)
      window.clearTimeout(gone)
    }
  }, [])

  if (phase === 'gone') return null

  return (
    <div
      aria-hidden
      data-phase={phase}
      className="zova-splash fixed inset-0 z-[100] flex flex-col items-center justify-center bg-black"
    >
      <img
        src="/icons/zova-512.png"
        alt=""
        width={512}
        height={512}
        className="zova-splash-logo size-36"
      />
      <div className="absolute bottom-[calc(2.5rem+env(safe-area-inset-bottom))] flex flex-col items-center gap-1 text-white/60">
        <span className="text-[11px] tracking-[0.3em] uppercase">from</span>
        <span className="bg-[linear-gradient(110deg,#1ec8ff_0%,#3d5afe_35%,#c030ff_65%,#ff2d75_85%,#ffab00_100%)] bg-clip-text text-base font-extrabold tracking-[0.25em] text-transparent">
          ZOVA
        </span>
      </div>
    </div>
  )
}
