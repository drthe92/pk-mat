import { Link, NavLink, useLocation } from 'react-router'
import { useShortcutHelp } from '../core/shortcuts'
import { KbdHint } from './KbdHint'

const navItems = [
  { to: '/clinic', label: 'Hàng đợi', end: true },
  { to: '/book', label: 'Đặt lịch' },
]

export function AppHeader() {
  const { helpOpen, toggleHelp } = useShortcutHelp()
  const location = useLocation()
  const inClinic = location.pathname.startsWith('/clinic')

  return (
    <header className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <Link to="/" className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-teal-500 via-sky-500 to-violet-500 text-lg text-white shadow-sm"
          >
            ◠
          </span>
          <span className="leading-tight">
            <span className="block text-sm font-bold tracking-wide text-slate-900 sm:text-base">
              PHÒNG KHÁM MẮT CẦU VỒNG
            </span>
            <span className="block text-xs text-slate-500">
              Hồ sơ điện tử · Phase 1
            </span>
          </span>
        </Link>

        <nav aria-label="Điều hướng chính" className="flex flex-wrap items-center gap-1">
          {[...navItems, ...(inClinic ? [{ to: '/clinic/medicines', label: 'Danh mục thuốc', end: false }] : [])].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                [
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-teal-50 text-teal-800'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                ].join(' ')
              }
            >
              {item.label}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={toggleHelp}
            aria-expanded={helpOpen}
            className="hidden items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:inline-flex"
          >
            Phím tắt <KbdHint>?</KbdHint>
          </button>
        </nav>
      </div>
    </header>
  )
}
