import type {
  BlacklistPattern,
  KeyCombo,
  KeyboardEventLike,
  ScreenScope,
  ShortcutDefinition,
  ShortcutScope,
} from './types'

/**
 * Danh sách tổ hợp bị cấm tuyệt đối: không phím nào trong registry được trùng.
 * `code: '*'` nghĩa là mọi phím khi đủ modifier; `Numpad*` là cả cụm numpad.
 */
export const BLACKLISTED_COMBOS: readonly BlacklistPattern[] = [
  // Phím hệ thống / trình duyệt / cửa sổ
  { code: 'F4', alt: true, reason: 'Alt+F4 đóng cửa sổ' },
  { code: 'Tab', alt: true, reason: 'Alt+Tab chuyển cửa sổ' },
  { code: 'Escape', alt: true, reason: 'Alt+Esc chuyển cửa sổ' },
  { code: 'Space', alt: true, reason: 'Alt+Space mở menu hệ thống' },
  { code: 'KeyD', alt: true, reason: 'Alt+D focus thanh địa chỉ' },
  { code: 'KeyE', alt: true, reason: 'Alt+E menu trình duyệt' },
  { code: 'KeyF', alt: true, reason: 'Alt+F menu trình duyệt' },
  { code: 'Home', alt: true, reason: 'Alt+Home trang chủ' },
  { code: 'ArrowLeft', alt: true, reason: 'Alt+← lùi lịch sử' },
  { code: 'ArrowRight', alt: true, reason: 'Alt+→ tiến lịch sử' },
  { code: 'Numpad*', alt: true, reason: 'Alt+Numpad* bị bỏ qua toàn bộ' },
  { code: '*', meta: true, reason: 'Win+* dành cho hệ điều hành' },
  { code: 'KeyZ', alt: true, reason: 'Alt+Z dành cho tiện ích hệ thống' },
  // Ctrl+Shift / Alt+Shift dành cho phím phụ của trình duyệt & IME
  { code: '*', ctrl: true, shift: true, reason: 'Ctrl+Shift+* dành cho trình duyệt' },
  { code: '*', alt: true, shift: true, reason: 'Alt+Shift+* dành cho chuyển ngôn ngữ' },
  // Phím tắt trình duyệt phổ biến
  { code: 'KeyW', ctrl: true, reason: 'Ctrl+W đóng tab' },
  { code: 'KeyT', ctrl: true, reason: 'Ctrl+T mở tab mới' },
  { code: 'KeyN', ctrl: true, reason: 'Ctrl+N mở cửa sổ mới' },
  { code: 'KeyR', ctrl: true, reason: 'Ctrl+R tải lại trang' },
  { code: 'KeyL', ctrl: true, reason: 'Ctrl+L focus thanh địa chỉ' },
  { code: 'KeyF', ctrl: true, reason: 'Ctrl+F tìm trong trang' },
  { code: 'KeyH', ctrl: true, reason: 'Ctrl+H lịch sử' },
  { code: 'KeyK', ctrl: true, reason: 'Ctrl+K tìm kiếm trình duyệt' },
  { code: 'KeyD', ctrl: true, reason: 'Ctrl+D đánh dấu trang' },
  // Phím chức năng hệ thống
  { code: 'F1', reason: 'F1 trợ giúp hệ thống' },
  { code: 'F3', reason: 'F3 tìm kiếm' },
  { code: 'F5', reason: 'F5 tải lại trang' },
  { code: 'F6', reason: 'F6 focus thanh địa chỉ' },
  { code: 'F7', reason: 'F7 caret browsing' },
  { code: 'F10', reason: 'F10 menu hệ thống' },
  { code: 'F11', reason: 'F11 toàn màn hình' },
  { code: 'F12', reason: 'F12 công cụ dev' },
  // Phím soạn thảo / clipboard
  { code: 'KeyC', ctrl: true, reason: 'Ctrl+C sao chép' },
  { code: 'KeyV', ctrl: true, reason: 'Ctrl+V dán' },
  { code: 'KeyX', ctrl: true, reason: 'Ctrl+X cắt' },
  { code: 'KeyZ', ctrl: true, reason: 'Ctrl+Z hoàn tác' },
  { code: 'KeyY', ctrl: true, reason: 'Ctrl+Y làm lại' },
  { code: 'KeyA', ctrl: true, reason: 'Ctrl+A chọn tất cả' },
  { code: 'KeyC', alt: true, reason: 'Alt+C dành cho menu hệ thống' },
  { code: 'KeyV', alt: true, reason: 'Alt+V dành cho menu hệ thống' },
  { code: 'KeyX', alt: true, reason: 'Alt+X dành cho menu hệ thống' },
]

const SAFE_ALT_INPUT = true

/** Toàn bộ phím đã duyệt: global + 5 scope màn hình. */
export const SHORTCUT_REGISTRY: readonly ShortcutDefinition[] = [
  // ── Toàn cục ────────────────────────────────────────────────────────────
  {
    id: 'help.toggle',
    scope: 'global',
    label: 'Mở/đóng bảng phím tắt',
    description: 'Tra cứu toàn bộ phím tắt của màn hình hiện tại.',
    allowInInput: true,
    combos: [
      { code: 'Slash', ctrl: true },
      { code: 'Slash', key: '?', shift: true, allowInInput: false },
    ],
  },
  {
    id: 'global.escape',
    scope: 'global',
    label: 'Đóng lớp đang mở',
    description: 'Đóng modal/drawer, nếu không có thì bỏ focus ô đang nhập.',
    allowInInput: true,
    combos: [{ code: 'Escape' }],
  },
  {
    id: 'global.home',
    scope: 'global',
    label: 'Về hàng đợi /clinic',
    description: 'Quay về màn hình hàng đợi; hỏi xác nhận nếu có thay đổi chưa lưu.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'Digit0', alt: true }],
  },
  {
    id: 'global.lock',
    scope: 'global',
    label: 'Khóa màn hình ngay',
    description: 'Khóa ngay phiên làm việc, mở lại bằng mật khẩu staff.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyL', alt: true }],
  },

  // ── Dashboard /clinic ───────────────────────────────────────────────────
  {
    id: 'dashboard.new',
    scope: 'dashboard',
    label: 'Tạo hồ sơ mới',
    description: 'Sang màn hình tiếp nhận /clinic/new.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyN', alt: true }],
  },
  {
    id: 'dashboard.focusNew',
    scope: 'dashboard',
    label: 'Tạo hồ sơ + focus SĐT',
    description: 'Sang /clinic/new và đặt con trỏ vào ô tìm số điện thoại.',
    allowInInput: true,
    combos: [{ code: 'F2' }],
  },
  {
    id: 'dashboard.openFirst',
    scope: 'dashboard',
    label: 'Mở ca Đang khám đầu tiên',
    description: 'Mở ca khám đầu tiên trong danh sách Đang khám.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'Digit1', alt: true }],
  },
  {
    id: 'dashboard.refresh',
    scope: 'dashboard',
    label: 'Tải lại lịch hẹn + ca hoàn tất',
    description: 'Làm mới dữ liệu lịch hẹn và ca đã hoàn tất.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyR', alt: true }],
  },

  // ── Tiếp nhận /clinic/new ───────────────────────────────────────────────
  {
    id: 'reception.focusPhone',
    scope: 'reception',
    label: 'Focus ô tìm SĐT',
    description: 'Đặt con trỏ vào ô tìm số điện thoại (#search-phone).',
    allowInInput: true,
    combos: [{ code: 'F2' }],
  },
  {
    id: 'reception.newPatient',
    scope: 'reception',
    label: 'Mở form bệnh nhân mới',
    description: 'Mở form BN mới và focus ô Họ tên.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyN', alt: true }],
  },
  {
    id: 'reception.submit',
    scope: 'reception',
    label: 'Gửi tạo hồ sơ',
    description: 'Gửi form tạo hồ sơ khi form BN mới đang mở.',
    allowInInput: true,
    combos: [
      { code: 'KeyS', ctrl: true },
      { code: 'Enter', ctrl: true },
    ],
  },

  // ── Ca khám /clinic/:encounterId ────────────────────────────────────────
  {
    id: 'visit.save',
    scope: 'visit',
    label: 'Lưu thông minh tất cả khối dirty',
    description: 'Lưu các khối đang có thay đổi chưa lưu.',
    allowInInput: true,
    combos: [{ code: 'KeyS', ctrl: true }],
  },
  {
    id: 'visit.complete',
    scope: 'visit',
    label: 'Hoàn tất ca khám',
    description: 'Hoàn tất ca kèm bước xác nhận.',
    allowInInput: true,
    combos: [{ code: 'Enter', ctrl: true }],
  },
  {
    id: 'visit.printAll',
    scope: 'visit',
    label: 'In trọn bộ',
    description: 'In toàn bộ hồ sơ của ca khám.',
    allowInInput: true,
    combos: [{ code: 'KeyP', ctrl: true }],
  },
  {
    id: 'visit.section1',
    scope: 'visit',
    label: 'Nhảy tới khối 1',
    description: 'Nhảy tới khối thông tin chung.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'Digit1', alt: true }],
  },
  {
    id: 'visit.section2',
    scope: 'visit',
    label: 'Nhảy tới khối 2',
    description: 'Nhảy tới khối thị lực / khúc xạ.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'Digit2', alt: true }],
  },
  {
    id: 'visit.section3',
    scope: 'visit',
    label: 'Nhảy tới khối 3',
    description: 'Nhảy tới khối khám lâm sàng.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'Digit3', alt: true }],
  },
  {
    id: 'visit.section4',
    scope: 'visit',
    label: 'Nhảy tới khối 4',
    description: 'Nhảy tới khối chẩn đoán và đơn thuốc.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'Digit4', alt: true }],
  },
  {
    id: 'visit.normalAll',
    scope: 'visit',
    label: 'Tất cả bình thường',
    description: 'Điền nhanh toàn bộ kết quả bình thường.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyB', alt: true }],
  },
  {
    id: 'visit.copyOdToOs',
    scope: 'visit',
    label: 'Chép OD → OS',
    description: 'Sao chép kết quả mắt phải sang mắt trái.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyO', alt: true }],
  },
  {
    id: 'visit.undo',
    scope: 'visit',
    label: 'Hoàn tác khám',
    description: 'Hoàn tác thay đổi khám khi còn lịch sử examUndo.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyU', alt: true }],
  },
  {
    id: 'visit.addDiagnosis',
    scope: 'visit',
    label: 'Thêm chẩn đoán',
    description: 'Thêm một dòng chẩn đoán.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyG', alt: true }],
  },
  {
    id: 'visit.addMedication',
    scope: 'visit',
    label: 'Thêm thuốc',
    description: 'Thêm một dòng thuốc vào đơn.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyM', alt: true }],
  },
  {
    id: 'visit.history',
    scope: 'visit',
    label: 'Mở lịch sử khám',
    description: 'Mở drawer lịch sử khám của bệnh nhân.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyH', alt: true }],
  },
  {
    id: 'visit.oldRx',
    scope: 'visit',
    label: 'Tải đơn cũ (Old Rx)',
    description: 'Tải đơn kính cũ của bệnh nhân.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyT', alt: true }],
  },
  {
    id: 'visit.toggleRefraction',
    scope: 'visit',
    label: 'Gập/mở 3 tầng khúc xạ phụ',
    description: 'Ẩn hoặc hiện các tầng khúc xạ phụ.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'BracketLeft', alt: true }],
  },
  {
    id: 'visit.printRecord',
    scope: 'visit',
    label: 'In bệnh án',
    description: 'In bệnh án của ca khám.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyI', alt: true }],
  },
  {
    id: 'visit.printGlasses',
    scope: 'visit',
    label: 'In đơn kính',
    description: 'In đơn kính của ca khám.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyK', alt: true }],
  },
  {
    id: 'visit.printRx',
    scope: 'visit',
    label: 'In đơn thuốc',
    description: 'In đơn thuốc của ca khám.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyP', alt: true }],
  },
  {
    id: 'visit.qr',
    scope: 'visit',
    label: 'Tạo/gia hạn & copy link QR',
    description: 'Tạo hoặc gia hạn link chia sẻ và sao chép liên kết QR.',
    allowInInput: SAFE_ALT_INPUT,
    combos: [{ code: 'KeyQ', alt: true }],
  },

  // ── Đặt lịch /book ──────────────────────────────────────────────────────
  {
    id: 'book.submit',
    scope: 'book',
    label: 'Gửi đặt lịch',
    description: 'Gửi form đặt lịch khi nút gửi không bị vô hiệu.',
    allowInInput: true,
    combos: [{ code: 'Enter', ctrl: true }],
  },

  // ── Tra cứu /lookup ─────────────────────────────────────────────────────
  {
    id: 'lookup.print',
    scope: 'lookup',
    label: 'In/lưu PDF',
    description: 'In hoặc lưu PDF khi hồ sơ hợp lệ.',
    allowInInput: true,
    combos: [{ code: 'KeyP', ctrl: true }],
  },
]

function modifierFlags(combo: {
  ctrl?: boolean
  alt?: boolean
  shift?: boolean
  meta?: boolean
}): string {
  return [combo.ctrl, combo.alt, combo.shift, combo.meta]
    .map((value) => (value ? '1' : '0'))
    .join('')
}

function codeMatches(patternCode: string, code: string): boolean {
  if (patternCode === '*') return true
  if (patternCode.endsWith('*')) {
    return code.startsWith(patternCode.slice(0, -1))
  }
  return patternCode === code
}

function blacklistModifiersMatch(
  combo: KeyCombo,
  pattern: BlacklistPattern,
): boolean {
  if (pattern.code === '*') {
    // Pattern modifier rộng: chỉ yêu cầu các cờ được bật, bỏ qua cờ còn lại.
    if (pattern.ctrl && !combo.ctrl) return false
    if (pattern.alt && !combo.alt) return false
    if (pattern.shift && !combo.shift) return false
    if (pattern.meta && !combo.meta) return false
    return true
  }

  return (
    modifierFlags(combo) ===
    modifierFlags({
      ctrl: pattern.ctrl,
      alt: pattern.alt,
      shift: pattern.shift,
      meta: pattern.meta,
    })
  )
}

/** Kiểm tra một tổ hợp khai báo trong registry có rơi vào blacklist không. */
export function isBlacklistedCombo(combo: KeyCombo): boolean {
  return BLACKLISTED_COMBOS.some(
    (pattern) =>
      codeMatches(pattern.code, combo.code) &&
      blacklistModifiersMatch(combo, pattern),
  )
}

/** Chuyển KeyboardEvent thành KeyCombo để đối chiếu blacklist. */
export function eventToCombo(eventLike: KeyboardEventLike): KeyCombo {
  return {
    code: eventLike.code,
    ctrl: eventLike.ctrlKey,
    alt: eventLike.altKey,
    shift: eventLike.shiftKey,
    meta: eventLike.metaKey,
  }
}

export function isBlacklistedEvent(eventLike: KeyboardEventLike): boolean {
  return isBlacklistedCombo(eventToCombo(eventLike))
}

function isIgnoredEvent(eventLike: KeyboardEventLike): boolean {
  if (eventLike.repeat) return true
  if (eventLike.isComposing) return true
  if (eventLike.keyCode === 229) return true
  if (eventLike.getModifierState?.('AltGraph')) return true
  return false
}

function comboMatchesEvent(
  eventLike: KeyboardEventLike,
  combo: KeyCombo,
): boolean {
  const codeMatchesKey =
    eventLike.code === combo.code ||
    (combo.key !== undefined && eventLike.key === combo.key)
  if (!codeMatchesKey) return false

  return (
    Boolean(eventLike.ctrlKey) === Boolean(combo.ctrl) &&
    Boolean(eventLike.altKey) === Boolean(combo.alt) &&
    Boolean(eventLike.shiftKey) === Boolean(combo.shift) &&
    Boolean(eventLike.metaKey) === Boolean(combo.meta)
  )
}

/**
 * Tìm định nghĩa phím khớp event. `activeScopes` xếp theo thứ tự ưu tiên
 * (modal > screen > global); trả null nếu không khớp scope hiện tại.
 */
export function matchShortcut(
  eventLike: KeyboardEventLike,
  activeScopes: readonly ShortcutScope[],
  isEditable: boolean,
  registry: readonly ShortcutDefinition[] = SHORTCUT_REGISTRY,
): ShortcutDefinition | null {
  if (isIgnoredEvent(eventLike)) return null
  // Numpad luôn bị bỏ qua (Alt+Numpad* nằm trong blacklist).
  if (eventLike.code.startsWith('Numpad')) return null
  if (isBlacklistedEvent(eventLike)) return null
  if (activeScopes.length === 0) return null

  for (const scope of activeScopes) {
    for (const definition of registry) {
      if (definition.scope !== scope) continue
      for (const combo of definition.combos) {
        if (!comboMatchesEvent(eventLike, combo)) continue
        if (isBlacklistedCombo(combo)) continue
        const allowInInput = combo.allowInInput ?? definition.allowInInput
        if (isEditable && !allowInInput) continue
        return definition
      }
    }
  }

  return null
}

export interface ResolveShortcutOptions {
  readonly activeScopes: readonly ShortcutScope[]
  readonly isEditable: boolean
  readonly locked?: boolean
  readonly signedIn?: boolean
  readonly registry?: readonly ShortcutDefinition[]
}

/**
 * Scope của cổng công khai (/book, /lookup): vẫn chạy khi chưa đăng nhập.
 * Mọi scope còn lại (global staff, clinic…) chỉ chạy khi đã đăng nhập.
 */
export const PUBLIC_SHORTCUT_SCOPES: readonly ShortcutScope[] = [
  'book',
  'lookup',
]

/**
 * Bọc matchShortcut với điều kiện phiên:
 * - khóa màn hình → null;
 * - chưa đăng nhập → chỉ giữ scope công khai (book/lookup).
 */
export function resolveShortcut(
  eventLike: KeyboardEventLike,
  options: ResolveShortcutOptions,
): ShortcutDefinition | null {
  if (options.locked) return null

  const activeScopes =
    options.signedIn === false
      ? options.activeScopes.filter((scope) =>
          PUBLIC_SHORTCUT_SCOPES.includes(scope),
        )
      : options.activeScopes
  if (activeScopes.length === 0) return null

  return matchShortcut(
    eventLike,
    activeScopes,
    options.isEditable,
    options.registry,
  )
}

const CODE_LABELS: Readonly<Record<string, string>> = {
  Escape: 'Esc',
  Space: 'Space',
  Enter: 'Enter',
  Tab: 'Tab',
  Backspace: 'Backspace',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Slash: '/',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Quote: "'",
  Backquote: '`',
  Minus: '-',
  Equal: '=',
}

function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`
  return CODE_LABELS[code] ?? code
}

/** Nhãn hiển thị cho một tổ hợp, ví dụ Ctrl+S, Alt+1, Esc, ?. */
export function formatComboLabel(combo: KeyCombo): string {
  const isQuestionMark =
    combo.key === '?' &&
    combo.shift &&
    !combo.ctrl &&
    !combo.alt &&
    !combo.meta
  if (isQuestionMark) return '?'

  const parts: string[] = []
  if (combo.ctrl) parts.push('Ctrl')
  if (combo.alt) parts.push('Alt')
  if (combo.shift) parts.push('Shift')
  if (combo.meta) parts.push('Win')
  parts.push(keyLabel(combo.code))
  return parts.join('+')
}

/** Scope màn hình tương ứng pathname hiện tại (null nếu ngoài 5 màn hình). */
export function scopeForPath(pathname: string): ScreenScope | null {
  if (pathname === '/clinic') return 'dashboard'
  if (pathname === '/clinic/new') return 'reception'
  if (/^\/clinic\/[^/]+\/?$/.test(pathname)) return 'visit'
  if (pathname === '/book' || pathname.startsWith('/book/')) return 'book'
  if (pathname === '/lookup' || pathname.startsWith('/lookup/')) return 'lookup'
  return null
}

/** True khi đang ở khu vực /clinic* (nơi áp dụng phím toàn cục). */
export function isClinicPath(pathname: string): boolean {
  return pathname === '/clinic' || pathname.startsWith('/clinic/')
}
