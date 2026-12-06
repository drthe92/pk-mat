import { Link, NavLink } from 'react-router'

const navItems = [
  { to: '/', label: 'Hàng đợi', end: true },
  { to: '/book', label: 'Đặt lịch' },
  { to: '/clinic', label: 'Phòng khám' },
]

export function AppHeader() {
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
              Hồ sơ điện tử · Phase 1 scaffold
            </span>
          </span>
        </Link>

        <nav aria-label="Điều hướng chính" className="flex flex-wrap gap-1">
          {navItems.map((item) => (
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
        </nav>
      </div>
    </header>
  )
}
