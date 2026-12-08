/**
 * Kiểu dữ liệu thuần TypeScript cho hệ phím tắt.
 * Không import React/DOM để dùng được cả trong unit test (lib ES2023).
 */

export const SHORTCUT_SCOPES = [
  'global',
  'dashboard',
  'reception',
  'visit',
  'book',
  'lookup',
  'modal',
] as const

export type ShortcutScope = (typeof SHORTCUT_SCOPES)[number]

export const SCREEN_SCOPES = [
  'dashboard',
  'reception',
  'visit',
  'book',
  'lookup',
] as const

export type ScreenScope = (typeof SCREEN_SCOPES)[number]

export type ShortcutId =
  // Toàn cục (chỉ trong /clinic* khi đã đăng nhập)
  | 'help.toggle'
  | 'global.escape'
  | 'global.home'
  | 'global.lock'
  // Dashboard /clinic
  | 'dashboard.new'
  | 'dashboard.focusNew'
  | 'dashboard.openFirst'
  | 'dashboard.refresh'
  // Tiếp nhận /clinic/new
  | 'reception.focusPhone'
  | 'reception.newPatient'
  | 'reception.submit'
  // Ca khám /clinic/:encounterId
  | 'visit.save'
  | 'visit.complete'
  | 'visit.printAll'
  | 'visit.section1'
  | 'visit.section2'
  | 'visit.section3'
  | 'visit.section4'
  | 'visit.normalAll'
  | 'visit.copyOdToOs'
  | 'visit.undo'
  | 'visit.addDiagnosis'
  | 'visit.addMedication'
  | 'visit.history'
  | 'visit.oldRx'
  | 'visit.toggleRefraction'
  | 'visit.printRecord'
  | 'visit.printGlasses'
  | 'visit.printRx'
  | 'visit.qr'
  // Đặt lịch /book
  | 'book.submit'
  // Tra cứu /lookup
  | 'lookup.print'

export interface KeyCombo {
  /** Giá trị `KeyboardEvent.code`, ví dụ KeyS, Digit1, Slash, BracketLeft. */
  readonly code: string
  /** Dự phòng khi `code` khác layout; thường dùng cho dấu `?`. */
  readonly key?: string
  readonly ctrl?: boolean
  readonly alt?: boolean
  readonly shift?: boolean
  readonly meta?: boolean
  /** Ghi đè `allowInInput` của cả định nghĩa cho riêng tổ hợp này. */
  readonly allowInInput?: boolean
}

export interface ShortcutDefinition {
  readonly id: ShortcutId
  readonly scope: ShortcutScope
  readonly label: string
  readonly description: string
  /** Mặc định có cho phép phím chạy khi con trỏ đang ở ô nhập hay không. */
  readonly allowInInput: boolean
  readonly combos: readonly KeyCombo[]
}

export interface BlacklistPattern {
  /** `*` = mọi phím theo modifier; `Numpad*` = mọi phím numpad. */
  readonly code: string
  readonly ctrl?: boolean
  readonly alt?: boolean
  readonly shift?: boolean
  readonly meta?: boolean
  readonly reason: string
}

/** Hình dạng tối thiểu của KeyboardEvent để registry thuần TS kiểm tra được. */
export interface KeyboardEventLike {
  readonly code: string
  readonly key?: string
  readonly ctrlKey?: boolean
  readonly altKey?: boolean
  readonly shiftKey?: boolean
  readonly metaKey?: boolean
  readonly repeat?: boolean
  readonly isComposing?: boolean
  readonly keyCode?: number
  readonly getModifierState?: (key: string) => boolean
}
