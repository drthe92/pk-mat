/**
 * Tìm kiếm danh mục thuốc — TypeScript thuần, không phụ thuộc Firestore/React.
 *
 * Kích hoạt từ ≥ 1 ký tự. So khớp không dấu trên tên + hoạt chất +
 * searchKeywords. Xếp hạng tăng dần:
 *   1. Tên bắt đầu bằng truy vấn
 *   2. searchKeywords khớp (bằng hoặc bắt đầu bằng truy vấn)
 *   3. Tên chứa đủ các từ của truy vấn
 *   4. Hoạt chất chứa đủ các từ của truy vấn
 *   5. searchKeywords chứa đủ các từ của truy vấn
 *
 * `normalizeSearchName` đã có sẵn trong validators/clinical; chuẩn hóa mỗi lần
 * trong bộ nhớ thay vì lưu thêm field vào Firestore.
 */

import { normalizeSearchName } from '../validators/clinical'

export interface MedicineSearchItem {
  id: string
  name: string
  nameNormalized?: string
  activeIngredient?: string
  unit?: string
  defaultDosage?: string
  defaultFrequency?: string
  defaultDurationDays?: number | null
  defaultEye?: string | null
  needsReview?: boolean
  searchKeywords?: string[]
}

export const MEDICINE_SUGGESTION_LIMIT = 8

function tokensOf(query: string): string[] {
  const normalized = normalizeSearchName(query)
  return normalized === '' ? [] : normalized.split(' ')
}

function itemName(item: MedicineSearchItem): string {
  return item.nameNormalized ?? normalizeSearchName(item.name)
}

function itemKeywords(item: MedicineSearchItem): string[] {
  return (item.searchKeywords ?? []).map((keyword) => normalizeSearchName(keyword))
}

function containsAllTokens(haystack: string, tokens: string[]): boolean {
  return tokens.length > 0 && tokens.every((token) => haystack.includes(token))
}

function rankOf(
  item: MedicineSearchItem,
  query: string,
  tokens: string[],
): number | null {
  const name = itemName(item)
  const ingredients = normalizeSearchName(item.activeIngredient ?? '')
  const keywords = itemKeywords(item)

  if (name.startsWith(query)) return 1
  if (keywords.some((keyword) => keyword.startsWith(query))) return 2
  if (containsAllTokens(name, tokens)) return 3
  if (containsAllTokens(ingredients, tokens)) return 4
  if (keywords.some((keyword) => containsAllTokens(keyword, tokens))) return 5
  return null
}

export interface RankedMedicine<T extends MedicineSearchItem> {
  medicine: T
  rank: number
}

/** Trả toàn bộ kết quả đã xếp hạng (dùng cho trang quản lý). */
export function filterMedicines<T extends MedicineSearchItem>(
  query: string,
  medicines: readonly T[],
): RankedMedicine<T>[] {
  const normalized = normalizeSearchName(query)
  if (normalized === '') return []
  const tokens = tokensOf(query)
  const ranked: RankedMedicine<T>[] = []
  for (const medicine of medicines) {
    const rank = rankOf(medicine, normalized, tokens)
    if (rank !== null) ranked.push({ medicine, rank })
  }
  ranked.sort((left, right) => {
    if (left.rank !== right.rank) return left.rank - right.rank
    return itemName(left.medicine).localeCompare(itemName(right.medicine))
  })
  return ranked
}

/** Tối đa 8 gợi ý cho combobox kê đơn. */
export function searchMedicines<T extends MedicineSearchItem>(
  query: string,
  medicines: readonly T[],
  limit = MEDICINE_SUGGESTION_LIMIT,
): T[] {
  return filterMedicines(query, medicines)
    .slice(0, limit)
    .map((entry) => entry.medicine)
}

/** Dòng 1 gợi ý: tên + đơn vị. Dòng 2: hoạt chất · đường · liều · tần suất · ngày. */
export function medicineOptionLines(item: MedicineSearchItem): {
  primary: string
  secondary: string
} {
  const unit = (item.unit ?? '').trim()
  const primary = unit === '' ? item.name : `${item.name} · ${unit}`

  const parts: string[] = []
  if ((item.activeIngredient ?? '').trim() !== '') {
    parts.push(item.activeIngredient!.trim())
  }
  if ((item.defaultEye ?? '').trim() !== '') parts.push(item.defaultEye!)
  if ((item.defaultDosage ?? '').trim() !== '') parts.push(item.defaultDosage!)
  if ((item.defaultFrequency ?? '').trim() !== '') {
    parts.push(item.defaultFrequency!)
  }
  if (
    item.defaultDurationDays !== null &&
    item.defaultDurationDays !== undefined &&
    item.defaultDurationDays > 0
  ) {
    parts.push(`${item.defaultDurationDays} ngày`)
  }
  return { primary, secondary: parts.join(' · ') }
}
