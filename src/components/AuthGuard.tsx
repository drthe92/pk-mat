import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  EmailAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth'
import { getFirebaseClient, isFirebaseConfigured } from '../core/firebaseClient'
import { useShortcutAuth, useShortcuts } from '../core/shortcuts'

const IDLE_TIMEOUT_MS = 30 * 60 * 1000
const MIN_STAFF_PASSWORD = 16
const IS_EMULATOR = import.meta.env.VITE_USE_EMULATORS === 'true'

type AuthState = 'loading' | 'signedOut' | 'signedIn' | 'unconfigured'

const FIELD_CLASS =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100'

function loginErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code)
      : ''
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Email hoặc mật khẩu không đúng.'
    case 'auth/too-many-requests':
      return 'Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau ít phút.'
    case 'auth/network-request-failed':
      return 'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.'
    case 'auth/user-disabled':
      return 'Tài khoản đã bị khóa.'
    default:
      return 'Không đăng nhập được. Kiểm tra lại tài khoản staff.'
  }
}

interface AppLockOverlayProps {
  online: boolean
  email?: string
  password: string
  error: string | null
  submitting: boolean
  onPasswordChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onSignOut: () => void
}

function AppLockOverlay({
  online,
  email,
  password,
  error,
  submitting,
  onPasswordChange,
  onSubmit,
  onSignOut,
}: AppLockOverlayProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Màn hình đã khóa"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
        <p className="text-xs font-semibold uppercase tracking-widest text-amber-700">
          Đã khóa sau 30 phút
        </p>
        <h2 className="mt-1 text-xl font-bold text-slate-900">
          Mở khóa khu vực phòng khám
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Dữ liệu bệnh nhân đang được ẩn. Nhập lại mật khẩu để tiếp tục phiên
          làm việc.
        </p>
        {email ? (
          <p className="mt-2 truncate rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-600">
            {email}
          </p>
        ) : null}

        {!online && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Cần kết nối mạng để mở khóa — hệ thống tạm dừng khi mất mạng.
          </p>
        )}

        <form onSubmit={onSubmit} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="unlock-password"
              className="text-sm font-medium text-slate-700"
            >
              Mật khẩu staff
            </label>
            <input
              id="unlock-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              className={FIELD_CLASS}
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={!online || submitting}
            className="w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {submitting ? 'Đang mở khóa…' : 'Mở khóa'}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Đăng xuất
          </button>
        </form>
      </div>
    </div>
  )
}

interface AuthGuardProps {
  children: ReactNode
}

/**
 * Bảo vệ route /clinic/*: đăng nhập Email/Password + Custom Claim staff:true
 * (khớp helper isStaff() trong firestore.rules).
 * ONLINE-ONLY (user chốt 6/12/2026): sau 30 phút không thao tác thì KHÓA màn
 * hình bằng overlay (giữ phiên Auth), chỉ mở khóa khi online bằng
 * reauthenticateWithCredential. Không dùng browserSessionPersistence.
 */
export function AuthGuard({ children }: AuthGuardProps) {
  const [state, setState] = useState<AuthState>(() =>
    isFirebaseConfigured() ? 'loading' : 'unconfigured',
  )
  const [error, setError] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [locked, setLocked] = useState(false)
  const [unlockPassword, setUnlockPassword] = useState('')
  const [unlockError, setUnlockError] = useState<string | null>(null)
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const mountedRef = useRef(true)
  const setShortcutAuth = useShortcutAuth()

  // Báo trạng thái phiên cho ShortcutProvider: khóa/chưa đăng nhập thì mọi phím
  // tắt trả null. Không thay đổi logic auto-lock 30 phút bên dưới.
  useEffect(() => {
    setShortcutAuth({
      signedIn: state === 'signedIn',
      locked: state === 'signedIn' && locked,
    })
  }, [setShortcutAuth, state, locked])

  useEffect(() => {
    return () => setShortcutAuth({ signedIn: false, locked: false })
  }, [setShortcutAuth])

  useShortcuts('global', {
    'global.lock': () => setLocked(true),
  })

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    function goOnline() {
      setOnline(true)
    }
    function goOffline() {
      setOnline(false)
    }
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  useEffect(() => {
    if (!isFirebaseConfigured()) return

    const { auth } = getFirebaseClient()
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!mountedRef.current) return

      if (!user) {
        setState('signedOut')
        setLocked(false)
        return
      }

      user
        .getIdTokenResult()
        .then((token) => {
          if (!mountedRef.current) return
          if (token.claims.staff === true) {
            setState('signedIn')
            setError(null)
          } else {
            // Đã đăng nhập nhưng không có claim staff: khóa ngay.
            void signOut(auth)
            setState('signedOut')
            setError(
              'Tài khoản này không có quyền staff. Liên hệ quản trị để gán claim staff:true.',
            )
          }
        })
        .catch(() => {
          if (!mountedRef.current) return
          setState('signedOut')
          setError('Không kiểm tra được quyền tài khoản. Vui lòng thử lại.')
        })
    })

    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (state !== 'signedIn' || locked) return

    let timer = window.setTimeout(() => setLocked(true), IDLE_TIMEOUT_MS)

    const reset = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setLocked(true), IDLE_TIMEOUT_MS)
    }

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ]
    for (const event of events) {
      window.addEventListener(event, reset, { passive: true })
    }

    return () => {
      window.clearTimeout(timer)
      for (const event of events) {
        window.removeEventListener(event, reset)
      }
    }
  }, [state, locked])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (email.trim() === '') {
      setError('Nhập email tài khoản staff.')
      return
    }
    if (password.length < MIN_STAFF_PASSWORD) {
      setError(`Mật khẩu staff cần tối thiểu ${MIN_STAFF_PASSWORD} ký tự.`)
      return
    }
    if (!online) {
      setError('Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.')
      return
    }

    setSubmitting(true)
    try {
      const { auth } = getFirebaseClient()
      await signInWithEmailAndPassword(auth, email.trim(), password)
      setPassword('')
    } catch (loginError) {
      setError(loginErrorMessage(loginError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setUnlockError(null)

    if (!online) {
      setUnlockError('Cần kết nối mạng để mở khóa.')
      return
    }

    const { auth } = getFirebaseClient()
    const user = auth.currentUser
    if (!user || !user.email) {
      setUnlockError('Phiên đăng nhập đã hết. Vui lòng tải lại trang.')
      return
    }

    setSubmitting(true)
    try {
      const credential = EmailAuthProvider.credential(
        user.email,
        unlockPassword,
      )
      await reauthenticateWithCredential(user, credential)
      setUnlockPassword('')
      setLocked(false)
    } catch (unlockFailure) {
      setUnlockError(loginErrorMessage(unlockFailure))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleSignOut() {
    try {
      const { auth } = getFirebaseClient()
      await signOut(auth)
      window.location.reload()
    } catch {
      setError('Không đăng xuất được. Vui lòng tải lại trang.')
    }
  }

  if (state === 'loading') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
        <p className="text-sm text-slate-600">Đang kiểm tra phiên đăng nhập…</p>
      </div>
    )
  }

  if (state === 'unconfigured') {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-6 text-sm text-amber-900">
        <p className="font-semibold">Chưa cấu hình Firebase</p>
        <p className="mt-1">
          Khu vực phòng khám cần Firebase Auth/Firestore. Chạy Emulator
          (<code className="font-mono">npm run emu</code>) rồi{' '}
          <code className="font-mono">npm run dev</code>, hoặc điền{' '}
          <code className="font-mono">.env.local</code> từ{' '}
          <code className="font-mono">.env.example</code>.
        </p>
      </div>
    )
  }

  if (state !== 'signedIn') {
    return (
      <div className="mx-auto w-full max-w-md">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Khu vực nhân viên
          </p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            Đăng nhập phòng khám
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Dùng tài khoản Email/Password đã được gán quyền{' '}
            <code className="font-mono text-xs">staff:true</code>. Sau 30 phút
            không thao tác, màn hình tự khóa và mở khóa lại bằng mật khẩu.
          </p>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="staff-email"
                className="text-sm font-medium text-slate-700"
              >
                Email
              </label>
              <input
                id="staff-email"
                type="email"
                autoComplete="username"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className={FIELD_CLASS}
                placeholder="bacsi@phongkham.vn"
              />
            </div>

            <div>
              <label
                htmlFor="staff-password"
                className="text-sm font-medium text-slate-700"
              >
                Mật khẩu (tối thiểu 16 ký tự)
              </label>
              <input
                id="staff-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={FIELD_CLASS}
              />
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting || !online}
              className="w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>

          <p className="mt-4 text-xs text-slate-500">
            Không có Google Sign-In. Tài khoản staff do quản trị tạo
            {IS_EMULATOR ? (
              <>
                ; trên Emulator chạy{' '}
                <code className="font-mono">npm run seed:emulator</code>
              </>
            ) : null}
            .
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {locked && (
        <AppLockOverlay
          online={online}
          email={getFirebaseClient().auth.currentUser?.email ?? undefined}
          password={unlockPassword}
          error={unlockError}
          submitting={submitting}
          onPasswordChange={setUnlockPassword}
          onSubmit={(event) => void handleUnlock(event)}
          onSignOut={() => void handleSignOut()}
        />
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs text-slate-600 shadow-sm">
        <span>
          Phiên staff đang mở · tự khóa màn hình sau 30 phút không thao tác
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLocked(true)}
            className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-medium text-amber-800 transition hover:bg-amber-100"
          >
            Khóa màn hình
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Đăng xuất
          </button>
        </div>
      </div>
      <div hidden={locked}>{children}</div>
    </div>
  )
}
