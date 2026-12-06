import { HashRouter, Route, Routes } from 'react-router'
import { AppHeader } from './components/AppHeader'
import { BookPage } from './pages/BookPage'
import { ClinicPage } from './pages/ClinicPage'
import { DashboardPage } from './pages/DashboardPage'
import { LookupPage } from './pages/LookupPage'
import { NotFoundPage } from './pages/NotFoundPage'

export default function App() {
  return (
    <HashRouter>
      <div className="flex min-h-screen flex-col">
        <AppHeader />

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/book" element={<BookPage />} />
            <Route path="/clinic/*" element={<ClinicPage />} />
            <Route path="/lookup" element={<LookupPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
        </main>

        <footer className="border-t border-slate-200 bg-white/60">
          <div className="mx-auto flex max-w-5xl flex-col gap-1 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p>PK Mắt Cầu Vồng · Hồ sơ điện tử</p>
            <p>Scaffold Phase 1 — chưa nối dữ liệu thật, chưa migrate.</p>
          </div>
        </footer>
      </div>
    </HashRouter>
  )
}
