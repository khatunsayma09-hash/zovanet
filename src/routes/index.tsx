import { Link, createFileRoute } from '@tanstack/react-router'
import {
  ArrowRight,
  AtSign,
  BadgeCheck,
  CheckCheck,
  Globe,
  Lock,
  MessageCircle,
  Paperclip,
  Phone,
  Video,
} from 'lucide-react'

import { ZovaBrand } from '@/components/zova/logo'

export const Route = createFileRoute('/')({
  component: Home,
})

const features = [
  {
    icon: MessageCircle,
    title: 'Chat',
    body: 'Fast, beautiful conversations with typing indicators, delivery ticks and read receipts.',
  },
  {
    icon: Video,
    title: 'Call',
    body: 'One tap voice and HD video calls with anyone on the network — mute, camera and speaker controls built in.',
  },
  {
    icon: Paperclip,
    title: 'Share',
    body: 'Send photos, documents and files right inside the conversation.',
  },
  {
    icon: AtSign,
    title: 'Connect by @username',
    body: 'ZOVA is a fully online network. No phone contacts, no number sharing — find people by their username.',
  },
]

function Home() {
  return (
    <div className="min-h-dvh overflow-x-hidden bg-background">
      <header className="mx-auto flex max-w-content items-center justify-between px-4 py-5 sm:px-6">
        <ZovaBrand logoClassName="size-9" />
        <div className="flex items-center gap-2">
          <Link
            to="/login"
            className="rounded-full px-4 py-2.5 text-sm font-semibold text-foreground transition-colors hover:text-primary"
          >
            Log in
          </Link>
          <Link
            to="/app"
            className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-dark"
          >
            Open ZOVA
          </Link>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-content items-center gap-12 px-4 pt-8 pb-20 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:pt-16">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
              <Globe className="size-3.5" /> An online-first messaging network
            </span>
            <h1 className="mt-5 text-5xl leading-[1.05] font-extrabold tracking-tight text-balance sm:text-6xl lg:text-7xl">
              Connect. Chat.
              <br />
              <span className="text-primary">Call.</span> Share.
            </h1>
            <p className="mt-6 max-w-lg text-lg text-muted-foreground">
              ZOVA brings your messages, voice calls and video calls into one
              fast, private place. Find anyone by their @username — no phone
              contacts required.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/app"
                className="inline-flex items-center gap-2 rounded-2xl bg-primary px-6 py-3.5 font-semibold text-primary-foreground shadow-[0_8px_24px_rgb(30_136_229/0.35)] transition hover:-translate-y-0.5 hover:bg-primary-dark motion-reduce:transition-none"
              >
                Sign up free <ArrowRight className="size-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center gap-2 rounded-2xl border-[1.5px] px-6 py-3.5 font-medium transition-colors hover:border-primary hover:text-primary"
              >
                See features
              </a>
            </div>
            <div className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
              <Lock className="size-4" /> Private by design · works on any
              device, right in the browser
            </div>
          </div>

          <PhonePreview />
        </section>

        <section id="features" className="border-t bg-card py-20">
          <div className="mx-auto max-w-content px-4 sm:px-6">
            <h2 className="max-w-xl text-3xl font-bold tracking-tight sm:text-4xl">
              Everything you need to stay close — in one app.
            </h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {features.map(({ icon: Icon, title, body }) => (
                <article
                  key={title}
                  className="rounded-[20px] border bg-background p-6 transition-shadow hover:shadow-[0_12px_40px_rgb(0_0_0/0.06)]"
                >
                  <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
                    <Icon className="size-5" />
                  </span>
                  <h3 className="mt-4 font-semibold">{title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                    {body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-content px-4 py-20 sm:px-6">
          <div className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#1565C0] to-[#42A5F5] px-8 py-14 text-white sm:px-14">
            <div className="absolute -top-16 -right-16 size-64 rounded-full bg-white/10" />
            <h2 className="relative max-w-lg text-3xl font-bold tracking-tight sm:text-4xl">
              Your world, one platform.
            </h2>
            <p className="relative mt-3 max-w-md text-white/80">
              Open ZOVA, pick a username and start your first conversation in
              seconds.
            </p>
            <Link
              to="/app"
              className="relative mt-8 inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3.5 font-semibold text-[#1565C0] transition hover:-translate-y-0.5 motion-reduce:transition-none"
            >
              Open ZOVA <ArrowRight className="size-4" />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t py-8 text-center text-sm text-muted-foreground">
        © {new Date().getFullYear()} ZOVA · Connect. Chat. Call. Share.
      </footer>
    </div>
  )
}

function PhonePreview() {
  return (
    <div className="relative mx-auto w-full max-w-[340px]" aria-hidden>
      <div className="absolute -inset-10 -z-0 rounded-full bg-primary/15 blur-3xl" />
      <div className="relative rounded-[40px] border bg-card p-3 shadow-[0_24px_60px_rgb(0_0_0/0.12)]">
        <div className="overflow-hidden rounded-[30px] bg-background">
          <div className="flex items-center gap-2.5 border-b bg-card px-4 py-3">
            <div className="grid size-9 place-items-center rounded-full bg-[#7C4DFF] text-xs font-semibold text-white">
              AR
            </div>
            <div className="flex-1">
              <div className="text-sm font-semibold">Alex Rivera</div>
              <div className="text-[11px] text-success">Online</div>
            </div>
            <Phone className="size-4 text-primary" />
            <Video className="ml-2 size-4 text-primary" />
          </div>
          <div className="flex flex-col gap-2 px-3 py-4 text-[13px]">
            <div className="max-w-[80%] self-start rounded-2xl rounded-bl-sm bg-card px-3 py-2 shadow-sm">
              Hey! Are we still on for tomorrow?
            </div>
            <div className="max-w-[80%] self-end rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground">
              Yes, 10 AM works for me.
              <span className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-75">
                10:25 <CheckCheck className="size-3" />
              </span>
            </div>
            <div className="max-w-[80%] self-start rounded-2xl rounded-bl-sm bg-card px-3 py-2 shadow-sm">
              Perfect, see you at 10! 🔥
            </div>
            <div className="max-w-[80%] self-end rounded-2xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground">
              📎 mockups-v3.fig · 2.4 MB
            </div>
            <div className="flex gap-1 self-start rounded-2xl rounded-bl-sm bg-card px-3 py-3 shadow-sm">
              <span className="size-1.5 rounded-full bg-muted-foreground/60" />
              <span className="size-1.5 rounded-full bg-muted-foreground/60" />
              <span className="size-1.5 rounded-full bg-muted-foreground/60" />
            </div>
          </div>
          <div className="mx-3 mb-3 flex items-center gap-2 rounded-full border bg-card py-1.5 pr-1.5 pl-4 text-xs text-muted-foreground">
            <span className="flex-1">Type a message…</span>
            <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
              <ArrowRight className="size-3.5" />
            </span>
          </div>
        </div>
      </div>
      <div className="absolute top-24 -left-8 hidden items-center gap-2 rounded-2xl border bg-card px-3 py-2 text-xs font-semibold shadow-lg sm:flex">
        <BadgeCheck className="size-4 fill-primary text-card" /> @zova verified
      </div>
      <div className="absolute -right-6 bottom-20 hidden items-center gap-2 rounded-2xl border bg-card px-3 py-2 text-xs font-semibold shadow-lg sm:flex">
        <span className="size-2 rounded-full bg-success" /> Video call · 12:14
      </div>
    </div>
  )
}
