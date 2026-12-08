export type {
  BlacklistPattern,
  KeyCombo,
  KeyboardEventLike,
  ScreenScope,
  ShortcutDefinition,
  ShortcutId,
  ShortcutScope,
} from './types'
export {
  BLACKLISTED_COMBOS,
  PUBLIC_SHORTCUT_SCOPES,
  SHORTCUT_REGISTRY,
  eventToCombo,
  formatComboLabel,
  isBlacklistedCombo,
  isBlacklistedEvent,
  isClinicPath,
  matchShortcut,
  resolveShortcut,
  scopeForPath,
  type ResolveShortcutOptions,
} from './registry'
export {
  dispatchShortcut,
  type DispatchShortcutOptions,
  type ShortcutDispatchHandler,
} from './dispatch'
export { ShortcutProvider } from './ShortcutContext'
export {
  useShortcutAuth,
  useShortcutContext,
  useShortcutHelp,
  useShortcutModal,
  useShortcutScreenScope,
  useShortcuts,
} from './useShortcuts'
export type {
  ScopeRegistration,
  ShortcutAuthState,
  ShortcutContextValue,
  ShortcutHandler,
  ShortcutHandlers,
} from './context'
