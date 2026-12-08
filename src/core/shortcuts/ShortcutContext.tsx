import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router'
import {
  ShortcutContext,
  type ScopeRegistration,
  type ShortcutAuthState,
  type ShortcutContextValue,
} from './context'
import { isClinicPath, resolveShortcut, scopeForPath } from './registry'
import type { ShortcutScope } from './types'

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable) return true
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
}

interface ShortcutProviderProps {
  children: ReactNode
}

/**
 * Một listener `keydown` duy nhất cho toàn app.
 * - Handlers nằm trong ref để không stale closure.
 * - Ưu tiên scope: modal > màn hình hiện tại > global.
 * - `locked` hoặc chưa đăng nhập: mọi phím trả null, không preventDefault.
 */
export function ShortcutProvider({ children }: ShortcutProviderProps) {
  const location = useLocation()
  const [locked, setLocked] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [modalDepth, setModalDepth] = useState(0)

  const stateRef = useRef({ locked: false, signedIn: false, modalDepth: 0 })
  const screenScope = scopeForPath(location.pathname)
  const screenScopeRef = useRef(screenScope)
  const clinicPathRef = useRef(isClinicPath(location.pathname))
  const registrationsRef = useRef(
    new Map<ShortcutScope, Set<ScopeRegistration>>(),
  )

  useEffect(() => {
    stateRef.current = { locked, signedIn, modalDepth }
  }, [locked, signedIn, modalDepth])

  useEffect(() => {
    screenScopeRef.current = screenScope
    clinicPathRef.current = isClinicPath(location.pathname)
  }, [screenScope, location.pathname])

  const setAuthState = useCallback((next: ShortcutAuthState) => {
    setSignedIn(next.signedIn)
    setLocked(next.locked)
  }, [])

  const registerScope = useCallback(
    (scope: ShortcutScope, registration: ScopeRegistration) => {
      let set = registrationsRef.current.get(scope)
      if (!set) {
        set = new Set()
        registrationsRef.current.set(scope, set)
      }
      set.add(registration)

      return () => {
        const current = registrationsRef.current.get(scope)
        if (!current) return
        current.delete(registration)
        if (current.size === 0) registrationsRef.current.delete(scope)
      }
    },
    [],
  )

  const openHelp = useCallback(() => setHelpOpen(true), [])
  const closeHelp = useCallback(() => setHelpOpen(false), [])
  const toggleHelp = useCallback(() => setHelpOpen((value) => !value), [])
  const pushModal = useCallback(() => {
    setModalDepth((depth) => depth + 1)
    return () => setModalDepth((depth) => Math.max(0, depth - 1))
  }, [])

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const current = stateRef.current
      if (current.locked || !current.signedIn) return

      const activeScopes: ShortcutScope[] = []
      if (current.modalDepth > 0) activeScopes.push('modal')
      if (screenScopeRef.current) activeScopes.push(screenScopeRef.current)
      if (clinicPathRef.current) activeScopes.push('global')

      const definition = resolveShortcut(event, {
        activeScopes,
        isEditable: isEditableElement(event.target),
        locked: current.locked,
        signedIn: current.signedIn,
      })
      if (!definition) return

      event.preventDefault()

      const registrations = registrationsRef.current.get(definition.scope)
      if (!registrations) return
      for (const registration of registrations) {
        const handler = registration.get(definition.id)
        if (!handler) continue
        handler(event)
        return
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const value = useMemo<ShortcutContextValue>(
    () => ({
      registerScope,
      setAuthState,
      helpOpen,
      openHelp,
      closeHelp,
      toggleHelp,
      pushModal,
      screenScope,
    }),
    [
      registerScope,
      setAuthState,
      helpOpen,
      openHelp,
      closeHelp,
      toggleHelp,
      pushModal,
      screenScope,
    ],
  )

  return (
    <ShortcutContext.Provider value={value}>
      {children}
    </ShortcutContext.Provider>
  )
}
