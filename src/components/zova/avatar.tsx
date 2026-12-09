import { BadgeCheck, Crown, ShieldCheck } from 'lucide-react'
import { useState } from 'react'

import { cn } from '@/lib/utils'
import { initialsOf } from '@/lib/zova/format'

const sizes = {
  sm: 'size-10 text-sm',
  md: 'size-13 text-base',
  lg: 'size-24 text-3xl',
  xl: 'size-32 text-5xl',
}

export function Avatar({
  person,
  size = 'md',
  showOnline = true,
  className,
}: {
  person: {
    name: string
    color: string
    online?: boolean
    avatarUrl?: string | null
    verified?: boolean
    role?: 'official' | 'founder' | null
  }
  size?: keyof typeof sizes
  showOnline?: boolean
  className?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const url =
    person.avatarUrl && failed !== person.avatarUrl ? person.avatarUrl : null
  return (
    <div
      className={cn(
        'relative grid shrink-0 place-items-center rounded-full font-semibold text-white',
        person.verified && 'ring-2 ring-card',
        sizes[size],
        className,
      )}
      style={{ background: person.color }}
      aria-hidden
    >
      {person.verified && (
        // Official accounts get a gradient ring, separated by a card-colored gap.
        <span
          className={cn(
            person.role === 'founder'
              ? 'zova-founder-ring'
              : 'zova-official-ring',
            'pointer-events-none absolute rounded-full',
            size === 'sm' ? '-inset-[3px]' : '-inset-1',
          )}
        />
      )}
      {url ? (
        <img
          src={url}
          alt=""
          className="size-full rounded-full object-cover"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(url)}
        />
      ) : (
        initialsOf(person.name)
      )}
      {showOnline && person.online && (
        <span
          className={cn(
            'absolute rounded-full border-card bg-success',
            size === 'sm'
              ? 'right-0 bottom-0 size-3 border-2'
              : 'right-0.5 bottom-0.5 size-3.5 border-[2.5px]',
          )}
        />
      )}
    </div>
  )
}

export function Verified({
  className,
  founder = false,
}: {
  className?: string
  founder?: boolean
}) {
  const label = founder
    ? 'Verified · Founder & CEO of ZOVA'
    : 'Verified · Official ZOVA account'
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex shrink-0"
    >
      <BadgeCheck
        className={cn('size-4 shrink-0 fill-primary text-white', className)}
        aria-hidden
      />
    </span>
  )
}

/** "Official" pill shown next to official ZOVA accounts. */
export function OfficialTag({
  className,
  size = 'md',
}: {
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <span
      className={cn(
        'zova-official-tag inline-flex shrink-0 items-center gap-1 rounded-full font-semibold tracking-wide text-white uppercase',
        size === 'sm' ? 'px-1.5 py-px text-[9px]' : 'px-2.5 py-0.5 text-[11px]',
        className,
      )}
    >
      <ShieldCheck
        className={size === 'sm' ? 'size-2.5' : 'size-3.5'}
        aria-hidden
      />
      Official
    </span>
  )
}

/** Gold "Founder & CEO" pill shown next to the founder's account. */
export function FounderTag({
  className,
  size = 'md',
}: {
  className?: string
  size?: 'sm' | 'md'
}) {
  return (
    <span
      title="Founder & CEO of ZOVA"
      className={cn(
        'zova-founder-tag inline-flex shrink-0 items-center gap-1 rounded-full font-bold tracking-wide whitespace-nowrap text-[#3b2600] uppercase',
        size === 'sm' ? 'px-1.5 py-px text-[9px]' : 'px-2.5 py-0.5 text-[11px]',
        className,
      )}
    >
      <Crown className={size === 'sm' ? 'size-2.5' : 'size-3.5'} aria-hidden />
      Founder &amp; CEO
    </span>
  )
}

/** The tag that matches a special account (Official or Founder & CEO). */
export function RoleTag({
  person,
  size = 'md',
  className,
}: {
  person: { role?: 'official' | 'founder' | null }
  size?: 'sm' | 'md'
  className?: string
}) {
  if (person.role === 'founder')
    return <FounderTag size={size} className={className} />
  if (person.role === 'official')
    return <OfficialTag size={size} className={className} />
  return null
}

/** Blue tick + role tag, for name rows. */
export function NameBadges({
  person,
  size = 'sm',
  tickClassName,
}: {
  person: { verified?: boolean; role?: 'official' | 'founder' | null }
  size?: 'sm' | 'md'
  tickClassName?: string
}) {
  if (!person.verified) return null
  return (
    <>
      <Verified className={tickClassName} founder={person.role === 'founder'} />
      <RoleTag person={person} size={size} />
    </>
  )
}

/** One-line caption under the username of a special account. */
export function RoleCaption({
  person,
}: {
  person: { role?: 'official' | 'founder' | null }
}) {
  if (!person.role) return null
  return (
    <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
      <RoleTag person={person} />
      {person.role === 'founder'
        ? 'Founder & CEO of ZOVA'
        : 'Official ZOVA account'}
    </p>
  )
}

/** Gradient cover shown behind official and founder profiles. */
export function OfficialCover({
  className,
  role = 'official',
}: {
  className?: string
  role?: 'official' | 'founder' | null
}) {
  const founder = role === 'founder'
  return (
    <div
      aria-hidden
      className={cn(
        founder ? 'zova-founder-cover' : 'zova-official-tag',
        'pointer-events-none absolute inset-x-0 top-0 h-24 overflow-hidden',
        className,
      )}
    >
      <div className="absolute -top-10 -right-6 size-32 rounded-full bg-white/15" />
      <div className="absolute -bottom-12 left-6 size-24 rounded-full bg-white/10" />
      <span className="absolute top-3 left-4 text-[11px] font-bold tracking-[0.2em] text-white/80 uppercase">
        {founder ? 'Founder & CEO' : 'ZOVA Official'}
      </span>
    </div>
  )
}
