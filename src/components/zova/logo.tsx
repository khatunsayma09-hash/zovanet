import { cn } from '@/lib/utils'

/** The ZOVA app icon (neon "Z" on a black tile). */
export function ZovaLogo({
  className,
  alt = 'ZOVA',
}: {
  className?: string
  alt?: string
}) {
  return (
    <img
      src="/icons/zova-192.png"
      alt={alt}
      width={192}
      height={192}
      draggable={false}
      className={cn(
        'size-10 shrink-0 rounded-[28%] bg-black object-cover shadow-[0_4px_14px_rgb(124_77_255/0.35)] select-none',
        className,
      )}
    />
  )
}

/** Logo tile plus the ZOVA wordmark. */
export function ZovaBrand({
  className,
  logoClassName,
}: {
  className?: string
  logoClassName?: string
}) {
  return (
    <span className={cn('flex items-center gap-2', className)}>
      <ZovaLogo alt="" className={cn('size-8', logoClassName)} />
      <span className="bg-[linear-gradient(110deg,#1ec8ff_0%,#3d5afe_35%,#c030ff_65%,#ff2d75_85%,#ffab00_100%)] bg-clip-text text-[22px] font-extrabold tracking-tight text-transparent">
        ZOVA
      </span>
    </span>
  )
}
