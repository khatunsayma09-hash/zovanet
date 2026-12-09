import { Moon, Sun } from 'lucide-react'

import { ZovaBrand } from '@/components/zova/logo'

import { cn } from '@/lib/utils'
import { useZova } from '@/lib/zova/store'

export function ScreenHeader({
  title,
  children,
}: {
  title?: string
  children?: React.ReactNode
}) {
  const { prefs, setPref } = useZova()
  return (
    <header className="zova-topbar z-10 flex shrink-0 items-center justify-between border-b bg-card/85 px-5 backdrop-blur-xl">
      {title ? (
        <h1 className="text-xl font-bold tracking-tight">{title}</h1>
      ) : (
        <h1>
          <ZovaBrand />
        </h1>
      )}
      <div className="flex items-center gap-1">
        {children}
        <IconButton
          label={prefs.dark ? 'Switch to light mode' : 'Switch to dark mode'}
          onClick={() => setPref('dark', !prefs.dark)}
        >
          {prefs.dark ? (
            <Sun className="size-5" />
          ) : (
            <Moon className="size-5" />
          )}
        </IconButton>
      </div>
    </header>
  )
}

export function IconButton({
  label,
  children,
  onClick,
  className = '',
}: {
  label: string
  children: React.ReactNode
  onClick?: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cn(
        `zova-press grid size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-primary-soft hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none motion-reduce:transition-none`,
        className,
      )}
    >
      {children}
    </button>
  )
}
