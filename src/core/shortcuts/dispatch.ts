import { resolveShortcut, type ResolveShortcutOptions } from './registry'
import type { ShortcutId, ShortcutScope } from './types'

export type ShortcutDispatchHandler = (event: KeyboardEvent) => void

export interface DispatchShortcutOptions extends ResolveShortcutOptions {
  readonly getHandler: (
    scope: ShortcutScope,
    id: ShortcutId,
  ) => ShortcutDispatchHandler | undefined
}

/**
 * Resolve phím rồi chỉ `preventDefault` + gọi handler khi có handler thực sự
 * đang hoạt động. Phím không khớp hoặc handler inactive → trả false và để
 * trình duyệt xử lý mặc định.
 */
export function dispatchShortcut(
  event: KeyboardEvent,
  options: DispatchShortcutOptions,
): boolean {
  const definition = resolveShortcut(event, options)
  if (!definition) return false

  const handler = options.getHandler(definition.scope, definition.id)
  if (!handler) return false

  event.preventDefault()
  handler(event)
  return true
}
