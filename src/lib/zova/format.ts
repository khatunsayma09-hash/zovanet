export function relativeTime(at: number, now = Date.now()) {
  const diff = Math.max(0, now - at)
  const min = Math.floor(diff / 60_000)
  if (min < 1) return 'Just now'
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  const day = Math.floor(hr / 24)
  if (day === 1) return 'Yesterday'
  if (day < 7) return `${day}d`
  return new Date(at).toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export function clockTime(at: number) {
  return new Date(at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function duration(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  const h = Math.floor(m / 60)
  const mm = String(m % 60).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

export function dayLabel(at: number) {
  const d = new Date(at)
  const today = new Date()
  const yest = new Date()
  yest.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return 'Today'
  if (d.toDateString() === yest.toDateString()) return 'Yesterday'
  return d.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  })
}

export function initialsOf(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  return parts
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('')
    .toUpperCase()
}

export function presenceLabel(p: {
  online: boolean
  lastSeenAt: number | null
}) {
  if (p.online) return 'Online'
  if (!p.lastSeenAt) return 'On ZOVA'
  const rel = relativeTime(p.lastSeenAt)
  if (rel === 'Just now') return 'Last seen just now'
  if (rel === 'Yesterday') return 'Last seen yesterday'
  if (/^\d+[mhd]$/.test(rel)) return `Last seen ${rel} ago`
  return `Last seen ${rel}`
}

export type TickStatus = 'pending' | 'sent' | 'delivered' | 'read'

export function tickStatus(
  at: number,
  partnerLastReadAt: number | null,
  partnerLastSeenAt: number,
): TickStatus {
  if (partnerLastReadAt && partnerLastReadAt >= at) return 'read'
  if (partnerLastSeenAt >= at) return 'delivered'
  return 'sent'
}

/** 1,234 → "1,234"; 120,000 → "120K"; 1,250,000 → "1.2M". */
export function compact(n: number) {
  if (n < 10_000) return n.toLocaleString()
  if (n < 1_000_000) {
    const k = n / 1000
    return `${k < 100 ? k.toFixed(1).replace(/\.0$/, '') : Math.floor(k)}K`
  }
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
}
