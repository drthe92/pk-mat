import {
  SHORTCUT_REGISTRY,
  formatComboLabel,
  type ScreenScope,
  type ShortcutDefinition,
} from '../core/shortcuts'
import { KbdHint } from './KbdHint'

const SCOPE_LABELS: Record<ScreenScope, string> = {
  dashboard: 'Hàng đợi /clinic',
  reception: 'Tiếp nhận /clinic/new',
  visit: 'Ca khám /clinic/:encounterId',
  book: 'Đặt lịch /book',
  lookup: 'Tra cứu /lookup',
}

interface ShortcutHelpModalProps {
  open: boolean
  onClose: () => void
  scope: ScreenScope | null
}

interface ShortcutGroupProps {
  title: string
  subtitle?: string
  definitions: readonly ShortcutDefinition[]
}

function ShortcutGroup({ title, subtitle, definitions }: ShortcutGroupProps) {
  if (definitions.length === 0) return null

  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      </div>
      <ul className="space-y-1.5">
        {definitions.map((definition) => (
          <li
            key={definition.id}
            className="flex flex-col gap-1 rounded-lg border border-slate-200 bg-white px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-800">
                {definition.label}
              </p>
              <p className="text-xs text-slate-500">{definition.description}</p>
            </div>
            <div className="flex flex-wrap gap-1 sm:justify-end">
              {definition.combos.map((combo) => (
                <KbdHint
                  key={`${definition.id}-${formatComboLabel(combo)}`}
                  combo={combo}
                />
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Bảng tra cứu phím tắt, đọc trực tiếp từ registry. */
export function ShortcutHelpModal({
  open,
  onClose,
  scope,
}: ShortcutHelpModalProps) {
  if (!open) return null

  const currentDefinitions = scope
    ? SHORTCUT_REGISTRY.filter((definition) => definition.scope === scope)
    : []
  const globalDefinitions = SHORTCUT_REGISTRY.filter(
    (definition) => definition.scope === 'global',
  )

  return (
    <div
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="fixed inset-0 z-[55] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-help-title"
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-slate-50 p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2
              id="shortcut-help-title"
              className="text-lg font-bold text-slate-900"
            >
              Phím tắt
            </h2>
            <p className="text-xs text-slate-500">
              {scope
                ? SCOPE_LABELS[scope]
                : 'Màn hình này chưa có phím tắt riêng.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            Đóng
          </button>
        </div>

        <div className="mt-4 space-y-5">
          <ShortcutGroup
            title="Màn hình hiện tại"
            subtitle={scope ? SCOPE_LABELS[scope] : undefined}
            definitions={currentDefinitions}
          />
          <ShortcutGroup
            title="Toàn cục"
            subtitle="Chỉ trong /clinic* khi đã đăng nhập."
            definitions={globalDefinitions}
          />
        </div>

        <p className="mt-4 text-xs text-slate-500">
          Nhấn <span className="font-mono">Ctrl+/</span>,{' '}
          <span className="font-mono">?</span> hoặc{' '}
          <span className="font-mono">Esc</span> để đóng bảng này.
        </p>
      </div>
    </div>
  )
}
