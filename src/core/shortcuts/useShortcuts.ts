import { useContext, useEffect, useLayoutEffect, useRef } from 'react'
import {
  ShortcutContext,
  type ShortcutContextValue,
  type ShortcutHandlers,
} from './context'
import type { ShortcutScope } from './types'

export function useShortcutContext(): ShortcutContextValue {
  const value = useContext(ShortcutContext)
  if (!value) {
    throw new Error('useShortcut* phải dùng bên trong <ShortcutProvider>.')
  }
  return value
}

/**
 * Đăng ký handler cho một scope. Handler được giữ trong ref nên không bị stale
 * closure dù component cha re-render liên tục.
 */
export function useShortcuts(
  scope: ShortcutScope,
  handlers: ShortcutHandlers,
): void {
  const { registerScope } = useShortcutContext()
  const handlersRef = useRef(handlers)

  useLayoutEffect(() => {
    handlersRef.current = handlers
  })

  useEffect(() => {
    return registerScope(scope, {
      get: (id) => handlersRef.current[id],
    })
  }, [registerScope, scope])
}

/** Báo cho provider biết đang có modal/drawer mở để ưu tiên đúng lớp. */
export function useShortcutModal(isOpen: boolean): void {
  const { pushModal } = useShortcutContext()

  useEffect(() => {
    if (!isOpen) return
    return pushModal()
  }, [isOpen, pushModal])
}

export function useShortcutHelp() {
  const { helpOpen, openHelp, closeHelp, toggleHelp } = useShortcutContext()
  return { helpOpen, openHelp, closeHelp, toggleHelp }
}

export function useShortcutScreenScope() {
  return useShortcutContext().screenScope
}

export function useShortcutAuth() {
  return useShortcutContext().setAuthState
}
