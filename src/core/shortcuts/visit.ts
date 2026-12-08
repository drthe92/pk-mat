/**
 * Quy tắc lưu thông minh của màn khám (/clinic/:encounterId).
 * Thuần TypeScript để unit test không cần DOM/React.
 */

export type VisitBlock = 'admin' | 'clinical' | 'refraction' | 'prescription'

/** Thứ tự lưu bắt buộc: Hành chính → Lâm sàng → Khúc xạ → Đơn thuốc. */
export const VISIT_SAVE_ORDER: readonly VisitBlock[] = [
  'admin',
  'clinical',
  'refraction',
  'prescription',
]

export const VISIT_BLOCK_LABELS: Readonly<Record<VisitBlock, string>> = {
  admin: 'Hành chính',
  clinical: 'Lâm sàng',
  refraction: 'Khúc xạ',
  prescription: 'Đơn thuốc',
}

export interface VisitDirtyState {
  readonly admin: boolean
  readonly clinical: boolean
  readonly refraction: boolean
  readonly prescription: boolean
}

/** Danh sách khối cần lưu, theo đúng thứ tự an toàn. */
export function visitSavePlan(dirty: VisitDirtyState): VisitBlock[] {
  return VISIT_SAVE_ORDER.filter((block) => dirty[block])
}

export function hasVisitDirtyBlocks(dirty: VisitDirtyState): boolean {
  return visitSavePlan(dirty).length > 0
}

function formatClockTime(date: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

/** "Đã lưu: Hành chính, Lâm sàng (10:05)" theo plan §5.3. */
export function formatVisitSavedMessage(
  blocks: readonly VisitBlock[],
  savedAt: Date,
): string {
  if (blocks.length === 0) return 'Không có thay đổi cần lưu.'
  const labels = blocks.map((block) => VISIT_BLOCK_LABELS[block]).join(', ')
  return `Đã lưu: ${labels} (${formatClockTime(savedAt)})`
}
