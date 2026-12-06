/**
 * Validators cho 2 field kiểm toán dữ liệu migrate (migrate-002):
 * - `dataQualityFlags: string[]` — chỉ nhận các cờ script migration đã dùng.
 * - `legacyRawVa: Record<string, string>` — giá trị VA gốc trước khi Sheets
 *   đổi ô thành Date, khóa là đường dẫn field (VD `ucOd`, `finalRx.vaOd`).
 *
 * Hai field này CHỈ dùng nội bộ/kiểm tra dữ liệu cũ. Không được đưa vào
 * `share_tokens.payload`, không in lên bệnh án/đơn kính/đơn thuốc, không hiện
 * trên Portal.
 */

/** Toàn bộ cờ migration đang dùng — thêm cờ mới phải sửa cả script + danh sách này. */
export const DATA_QUALITY_FLAGS = [
  'va_inferred_from_date',
  'appointment_matched_by_name_phone',
] as const

export type DataQualityFlag = (typeof DATA_QUALITY_FLAGS)[number]

const DATA_QUALITY_FLAG_SET: ReadonlySet<string> = new Set(DATA_QUALITY_FLAGS)

export function isDataQualityFlag(value: unknown): value is DataQualityFlag {
  return typeof value === 'string' && DATA_QUALITY_FLAG_SET.has(value)
}

/** Mảng cờ hợp lệ: mỗi phần tử là string thuộc danh sách đã dùng, không trùng. */
export function isValidDataQualityFlags(value: unknown): value is DataQualityFlag[] {
  if (!Array.isArray(value)) return false
  if (!value.every(isDataQualityFlag)) return false
  return new Set(value).size === value.length
}

/**
 * Record string → string, khóa không rỗng, không trùng sau khi ghép. Cho phép
 * object rỗng (không có VA nào bị Sheets đổi thành Date).
 */
export function isValidLegacyRawVa(
  value: unknown,
): value is Record<string, string> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  for (const [key, item] of Object.entries(value)) {
    if (key.trim() === '') return false
    if (typeof item !== 'string') return false
  }
  return true
}

/**
 * Kiểm tra 2 field nếu có mặt trên document. Trả về danh sách lỗi (rỗng = hợp
 * lệ). Field vắng mặt cũng hợp lệ (doc cũ/app mới không gắn cờ).
 */
export function validateDataQualityFields(input: {
  dataQualityFlags?: unknown
  legacyRawVa?: unknown
}): string[] {
  const errors: string[] = []
  if (
    input.dataQualityFlags !== undefined &&
    !isValidDataQualityFlags(input.dataQualityFlags)
  ) {
    errors.push(
      `dataQualityFlags phải là mảng không trùng chỉ gồm: ${DATA_QUALITY_FLAGS.join(', ')}`,
    )
  }
  if (input.legacyRawVa !== undefined && !isValidLegacyRawVa(input.legacyRawVa)) {
    errors.push('legacyRawVa phải là Record<string, string> với khóa không rỗng')
  }
  return errors
}
