import { logout } from '@netlify/identity'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import {
  Bell,
  BellRing,
  CheckCheck,
  Eye,
  LogOut,
  Mail,
  Moon,
  Phone,
  Volume2,
} from 'lucide-react'
import { toast } from 'sonner'

import { Switch } from '@/components/ui/switch'
import { BottomNav } from '@/components/zova/bottom-nav'
import { ScreenHeader } from '@/components/zova/screen-header'
import { Row } from '@/components/zova/settings-row'
import type { Preferences } from '@/lib/zova/store'
import { useZova } from '@/lib/zova/store'

export const Route = createFileRoute('/app/settings')({
  head: () => ({ meta: [{ title: 'ZOVA · Settings' }] }),
  component: SettingsScreen,
})

function SettingsScreen() {
  const { prefs, setPref, me, updateProfile } = useZova()
  const navigate = useNavigate()

  const privacy = (
    key: 'readReceipts' | 'showPresence',
    label: string,
    icon: React.ReactNode,
  ) => (
    <Row icon={icon} label={label}>
      <Switch
        checked={me[key]}
        onCheckedChange={(v) => {
          updateProfile({ [key]: v })
            .then(() => toast(`${label} ${v ? 'on' : 'off'}`))
            .catch(() => toast('Could not save. Try again.'))
        }}
        aria-label={label}
      />
    </Row>
  )

  const toggle = (
    key: keyof Preferences,
    label: string,
    icon: React.ReactNode,
  ) => (
    <Row icon={icon} label={label}>
      <Switch
        checked={prefs[key]}
        onCheckedChange={(v) => {
          setPref(key, v)
          // Turning push on reports its own result (permission prompt).
          if (key !== 'push' || !v) toast(`${label} ${v ? 'on' : 'off'}`)
        }}
        aria-label={label}
      />
    </Row>
  )

  return (
    <>
      <ScreenHeader title="Settings" />
      <div className="zova-scroll flex-1 overflow-y-auto p-5">
        <Section title="Appearance">
          {toggle('dark', 'Dark mode', <Moon />)}
        </Section>
        <Section title="Notifications">
          {toggle('push', 'Browser notifications', <Bell />)}
          {toggle('sounds', 'Message sounds', <Volume2 />)}
          {toggle('callAlerts', 'Call alerts', <BellRing />)}
        </Section>
        <Section title="Privacy">
          {privacy('readReceipts', 'Read receipts', <CheckCheck />)}
          {privacy('showPresence', 'Show last seen & online', <Eye />)}
        </Section>
        <Section title="Calls">
          <Row
            icon={<Phone />}
            label="Call history"
            onClick={() => navigate({ to: '/app/calls' })}
          />
        </Section>
        <Section title="Account">
          <Row icon={<Mail />} label="Signed in as" value={me.email} />
          <Row
            icon={<LogOut />}
            label="Log out"
            danger
            onClick={async () => {
              try {
                await logout()
              } catch {
                /* session already gone */
              }
              window.location.href = '/'
            }}
          />
        </Section>
        <p className="pt-2 pb-4 text-center text-xs text-muted-foreground">
          ZOVA v1.0.0 · Connect. Chat. Call. Share.
        </p>
      </div>
      <BottomNav />
    </>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <section className="mb-5">
      <h2 className="px-1 pb-2 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
        {title}
      </h2>
      {children}
    </section>
  )
}
