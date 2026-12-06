/**
 * Chuẩn hóa lịch sử khúc xạ cho drawer "Lịch sử khám cũ".
 *
 * Hàm thuần: sắp ngày giảm dần, cắt tối đa 5 lượt, lấy chẩn đoán chính và
 * loại tròng để UI/test dùng chung một logic.
 */

import type { LensType, ShareTokenHistoryItem } from '../../types/firestore'

export interface RxHistoryRow {
  visitDate: string
  /** Chẩn đoán chính (đầu danh sách); rỗng nếu không có. */
  diagnosis: string
  finalRx: ShareTokenHistoryItem['finalRx']
  lensType: LensType | null
}

export function historyRowsForDrawer(
  items: ShareTokenHistoryItem[],
  limit = 5,
): RxHistoryRow[] {
  return [...items]
    .sort((a, b) =>
      a.visitDate < b.visitDate ? 1 : a.visitDate > b.visitDate ? -1 : 0,
    )
    .slice(0, limit)
    .map((item) => ({
      visitDate: item.visitDate,
      diagnosis: item.diagnoses[0] ?? '',
      finalRx: item.finalRx ?? null,
      lensType: item.lensType ?? null,
    }))
}

/** Nhãn "Lần khám gần nhất" ở danh sách trùng SĐT. */
export function formatLastVisitLabel(
  visitDate: string | null | undefined,
  formatDate: (value: string) => string = (value) => value,
): string {
  if (visitDate === undefined) return '—'
  if (visitDate === null) return 'Chưa khám lần nào'
  return formatDate(visitDate)
}
