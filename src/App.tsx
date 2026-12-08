import { HashRouter, Navigate, Route, Routes, useNavigate } from 'react-router'
import { AppHeader } from './components/AppHeader'
import { AuthGuard } from './components/AuthGuard'
import { ShortcutHelpModal } from './components/ShortcutHelpModal'
import { ToastProvider } from './components/Toast'
import { BookPage } from './pages/BookPage'
import { ClinicPage } from './pages/ClinicPage'
import { DashboardPage } from './pages/DashboardPage'
import { LookupPage } from './pages/LookupPage'
import { MedicinesPage } from './pages/MedicinesPage'
import { NotFoundPage } from './pages/NotFoundPage'
import {
  ShortcutProvider,
  useShortcutHelp,
  useShortcutScreenScope,
  useShortcuts,
} from './core/shortcuts'

function AppShell() {
  const navigate = useNavigate()
  const { helpOpen, closeHelp, toggleHelp } = useShortcutHelp()
  const screenScope = useShortcutScreenScope()

  useShortcuts('global', {
    'help.toggle': () => toggleHelp(),
    'global.escape': () => {
      if (helpOpen) {
        closeHelp()
        return
      }
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur()
      }
    },
    'global.home': () => {
      const dirty =
        document.querySelector('[data-shortcut-dirty="true"]') !== null
      if (dirty && !window.confirm('Có thay đổi chưa lưu. Vẫn về hàng đợi?')) {
        return
      }
      navigate('/clinic')
    },
  })

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <Routes>
          <Route path="/" element={<Navigate to="/clinic" replace />} />
          <Route path="/book" element={<BookPage />} />
          <Route
            path="/clinic"
            element={
              <AuthGuard>
                <DashboardPage />
              </AuthGuard>
            }
          />
          <Route
            path="/clinic/medicines"
            element={
              <AuthGuard>
                <MedicinesPage />
              </AuthGuard>
            }
          />
          <Route
            path="/clinic/:encounterId"
            element={
              <AuthGuard>
                <ClinicPage />
              </AuthGuard>
            }
          />
          <Route path="/lookup" element={<LookupPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </main>

      <footer className="border-t border-slate-200 bg-white/60">
        <div className="mx-auto flex max-w-5xl flex-col gap-1 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p>PK Mắt Cầu Vồng · Hồ sơ điện tử</p>
          <p>
            Phím tắt: <span className="font-mono">Ctrl+/</span> hoặc{' '}
            <span className="font-mono">?</span> ·{' '}
            <span className="font-mono">Esc</span> đóng lớp đang mở.
          </p>
        </div>
      </footer>

      <ShortcutHelpModal
        open={helpOpen}
        onClose={closeHelp}
        scope={screenScope}
      />
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <ToastProvider>
        <ShortcutProvider>
          <AppShell />
        </ShortcutProvider>
      </ToastProvider>
    </HashRouter>
  )
}
