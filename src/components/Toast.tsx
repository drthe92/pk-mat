import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  ToastContext,
  type ToastApi,
  type ToastTone,
} from './toast-context'

const TOAST_DURATION_MS = 2800

interface ToastItem {
  id: number
  message: string
  tone: ToastTone
}

const TONE_CLASSES: Record<ToastTone, string> = {
  info: 'border-slate-200 bg-white text-slate-800',
  success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  error: 'border-red-200 bg-red-50 text-red-800',
}

interface ToastProviderProps {
  children: ReactNode
}

/** Toast góc dưới phải, tự ẩn sau ~2.8 giây, đọc được bởi screen reader. */
export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const nextIdRef = useRef(0)
  const timersRef = useRef<Set<number>>(new Set())

  useEffect(() => {
    const timers = timersRef.current
    return () => {
      for (const timer of timers) window.clearTimeout(timer)
      timers.clear()
    }
  }, [])

  const showToast = useCallback((message: string, tone: ToastTone = 'info') => {
    const id = nextIdRef.current + 1
    nextIdRef.current = id
    setToasts((current) => [...current, { id, message, tone }])

    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
      timersRef.current.delete(timer)
    }, TOAST_DURATION_MS)
    timersRef.current.add(timer)
  }, [])

  const value = useMemo<ToastApi>(() => ({ showToast }), [showToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role="status"
            className={[
              'pointer-events-auto rounded-xl border px-4 py-2.5 text-sm shadow-lg',
              TONE_CLASSES[toast.tone],
            ].join(' ')}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
