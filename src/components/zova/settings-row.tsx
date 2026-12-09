import { ChevronRight } from 'lucide-react'
import { toast } from 'sonner'

export function Row({
  icon,
  label,
  value,
  danger,
  onClick,
  children,
}: {
  icon: React.ReactNode
  label: string
  value?: string
  danger?: boolean
  onClick?: () => void
  children?: React.ReactNode
}) {
  const content = (
    <>
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-[10px] [&_svg]:size-[18px] ${danger ? 'bg-destructive/10 text-destructive' : 'bg-primary-soft text-primary'}`}
      >
        {icon}
      </span>
      <span
        className={`flex-1 text-sm font-medium ${danger ? 'text-destructive' : ''}`}
      >
        {label}
      </span>
      {children ?? (
        <span className="flex items-center gap-2 text-[13px] text-muted-foreground">
          {value}
          {!danger && <ChevronRight className="size-4" />}
        </span>
      )}
    </>
  )
  const cls =
    'flex w-full items-center gap-3 rounded-xl px-3 py-3.5 text-left transition-colors hover:bg-primary-soft'
  return children ? (
    <label className={cls}>{content}</label>
  ) : (
    <button
      type="button"
      className={cls}
      onClick={onClick ?? (() => toast(`${label} — coming soon`))}
    >
      {content}
    </button>
  )
}
