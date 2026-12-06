/**
 * Logic thuần cho Cổng tra cứu (không đụng Firestore) — tách riêng để unit
 * test chạy được không cần Emulator.
 *
 * Rules `share_tokens` chỉ cho anonymous `get` khi token còn hạn VÀ chưa thu
 * hồi. Vì vậy với người lạ, Firestore trả `permission-denied` cho cả 3 trường
 * hợp (không tồn tại / hết hạn / đã thu hồi); repository ánh xạ thành một thông
 * báo chung, không lộ trạng thái nội bộ. Khi đọc được dữ liệu (staff), hàm
 * `classifyShareTokenStatus` phân biệt chính xác từng trường hợp.
 */

/** Token 32 byte base64url = 43 ký tự; chấp nhận dài hơn để tương thích cũ. */
export const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,}$/

export type ShareTokenStatus = 'active' | 'not_found' | 'expired' | 'revoked'

export type ShareTokenLookupState =
  | ShareTokenStatus
  | 'denied'
  | 'offline'
  | 'error'

export const LOOKUP_MESSAGES = {
  not_found:
    'Mã tra cứu không tồn tại. Vui lòng kiểm tra lại link hoặc liên hệ phòng khám.',
  expired:
    'Mã tra cứu đã hết hạn. Vui lòng liên hệ phòng khám để được cấp link mới.',
  revoked:
    'Mã tra cứu đã bị thu hồi. Vui lòng liên hệ phòng khám để được cấp link mới.',
  denied:
    'Mã tra cứu không tồn tại, đã hết hạn hoặc đã bị thu hồi. Vui lòng liên hệ phòng khám để được cấp link mới.',
  offline: 'Tra cứu cần kết nối mạng.',
  error: 'Không tra cứu được lúc này. Vui lòng thử lại sau.',
  invalid_input: 'Mã tra cứu không hợp lệ. Dán đúng link QR hoặc mã 43 ký tự.',
} as const

/**
 * Thông báo HIỂN THỊ cho người tra cứu khi link lỗi — cố ý giống nhau cho
 * không tồn tại / hết hạn / đã thu hồi / bị từ chối, không phân biệt lý do.
 */
export const PUBLIC_LINK_ERROR_MESSAGE =
  'Không mở được link tra cứu. Vui lòng liên hệ phòng khám để được cấp link mới.'

export function lookupPublicMessage(state: ShareTokenLookupState): string {
  if (state === 'active') return ''
  if (state === 'offline') return LOOKUP_MESSAGES.offline
  if (state === 'error') return LOOKUP_MESSAGES.error
  return PUBLIC_LINK_ERROR_MESSAGE
}

export function lookupMessage(state: ShareTokenLookupState): string {
  switch (state) {
    case 'active':
      return ''
    case 'not_found':
      return LOOKUP_MESSAGES.not_found
    case 'expired':
      return LOOKUP_MESSAGES.expired
    case 'revoked':
      return LOOKUP_MESSAGES.revoked
    case 'denied':
      return LOOKUP_MESSAGES.denied
    case 'offline':
      return LOOKUP_MESSAGES.offline
    case 'error':
      return LOOKUP_MESSAGES.error
  }
}

function readExpiryMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (value && typeof value === 'object') {
    const candidate = value as {
      toMillis?: () => number
      seconds?: number
    }
    if (typeof candidate.toMillis === 'function') {
      const millis = candidate.toMillis()
      return Number.isFinite(millis) ? millis : null
    }
    if (typeof candidate.seconds === 'number') {
      return candidate.seconds * 1000
    }
  }
  return null
}

/**
 * Phân biệt trạng thái khi đã đọc được document. Thứ tự: không tồn tại →
 * thu hồi → hết hạn → còn hạn. `revoked` thắng `expiresAt` để thông báo đúng
 * thao tác staff vừa thực hiện.
 */
export function classifyShareTokenStatus(
  exists: boolean,
  data: { revoked?: unknown; expiresAt?: unknown } | null | undefined,
  nowMs = Date.now(),
): ShareTokenStatus {
  if (!exists || !data) return 'not_found'
  if (data.revoked === true) return 'revoked'
  const expiresAt = readExpiryMillis(data.expiresAt)
  if (expiresAt === null || expiresAt <= nowMs) return 'expired'
  return 'active'
}

/**
 * Nhận link QR đầy đủ (`https://…/#/lookup?t=…`), chuỗi `?t=…` hoặc mã token
 * thuần. Trả `null` khi không tìm thấy token hợp lệ.
 */
export function parseLookupToken(input: string): string | null {
  const trimmed = input.trim()
  if (trimmed === '') return null

  let candidate = trimmed
  const match = trimmed.match(/[?&]t=([^&#\s]+)/)
  if (match) {
    try {
      candidate = decodeURIComponent(match[1])
    } catch {
      candidate = match[1]
    }
  } else {
    try {
      const url = new URL(trimmed)
      const fromQuery = url.searchParams.get('t')
      if (fromQuery) candidate = fromQuery
    } catch {
      // Không phải URL — coi như mã token thuần.
    }
  }

  return SHARE_TOKEN_PATTERN.test(candidate) ? candidate : null
}
