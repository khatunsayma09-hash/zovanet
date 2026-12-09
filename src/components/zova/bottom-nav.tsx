import { Link } from '@tanstack/react-router'
import {
  MessageCircle,
  Newspaper,
  Phone,
  Settings,
  UserRound,
} from 'lucide-react'

import { useZova } from '@/lib/zova/store'

const items = [
  { to: '/app', label: 'Chats', icon: MessageCircle, exact: true },
  { to: '/app/feed', label: 'Feed', icon: Newspaper, exact: false },
  { to: '/app/calls', label: 'Calls', icon: Phone, exact: false },
  { to: '/app/profile', label: 'Profile', icon: UserRound, exact: false },
  { to: '/app/settings', label: 'Settings', icon: Settings, exact: false },
] as const

export function BottomNav() {
  const { chats, activeCall } = useZova()
  const unread = chats.reduce((n, c) => n + c.unread, 0)
  const missed = activeCall?.endLabel === 'Missed call' ? 1 : 0

  return (
    <nav
      className="zova-tabbar flex h-[calc(68px+env(safe-area-inset-bottom))] shrink-0 items-start justify-around border-t bg-card/90 px-1 pt-1.5 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl"
      aria-label="Main"
    >
      {items.map(({ to, label, icon: Icon, exact }) => (
        <Link
          key={to}
          to={to}
          activeOptions={{ exact }}
          className="zova-press group relative flex min-w-14 flex-col items-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground data-[status=active]:font-semibold data-[status=active]:text-primary motion-reduce:transition-none"
        >
          <span className="grid h-8 w-14 place-items-center rounded-full transition-colors group-data-[status=active]:bg-primary-soft motion-reduce:transition-none">
            <Icon className="size-[22px] transition-transform group-data-[status=active]:scale-105 group-data-[status=active]:stroke-[2.4]" />
          </span>
          {label}
          {label === 'Chats' && unread > 0 && (
            <span className="absolute top-0.5 right-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-coral px-1 text-[10px] font-bold text-white">
              {unread}
            </span>
          )}
          {label === 'Calls' && missed > 0 && (
            <span className="absolute top-1.5 right-3 size-2 rounded-full border-2 border-card bg-coral" />
          )}
        </Link>
      ))}
    </nav>
  )
}
