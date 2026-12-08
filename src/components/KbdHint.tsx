import type { ReactNode } from 'react'
import { formatComboLabel, type KeyCombo } from '../core/shortcuts'

interface KbdHintProps {
  combo?: KeyCombo
  children?: ReactNode
  className?: string
}

/** Nhãn phím kiểu `<kbd>`, chỉ hiện trên desktop (nơi có bàn phím). */
export function KbdHint({ combo, children, className }: KbdHintProps) {
  const label = children ?? (combo ? formatComboLabel(combo) : '')

  return (
    <kbd
      className={[
        'hidden items-center rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-600 shadow-sm sm:inline-flex',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {label}
    </kbd>
  )
}
