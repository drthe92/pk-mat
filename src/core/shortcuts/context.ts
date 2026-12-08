import { createContext } from 'react'
import type { ScreenScope, ShortcutId, ShortcutScope } from './types'

export type ShortcutHandler = (event: KeyboardEvent) => void
export type ShortcutHandlers = Partial<Record<ShortcutId, ShortcutHandler>>

export interface ScopeRegistration {
  get(id: ShortcutId): ShortcutHandler | undefined
}

export interface ShortcutAuthState {
  signedIn: boolean
  locked: boolean
}

export interface ShortcutContextValue {
  registerScope(scope: ShortcutScope, registration: ScopeRegistration): () => void
  setAuthState(state: ShortcutAuthState): void
  helpOpen: boolean
  openHelp(): void
  closeHelp(): void
  toggleHelp(): void
  pushModal(): () => void
  screenScope: ScreenScope | null
}

export const ShortcutContext = createContext<ShortcutContextValue | null>(null)
