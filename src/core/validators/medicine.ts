/**
 * Validate danh mục thuốc + dòng đơn thuốc.
 *
 * Giữ đúng validation đang dùng ở ClinicPage:
 * - Tên thuốc bắt buộc (2–150 ký tự khi đã nhập).
 * - eye/dosage/frequency/unit bắt buộc; quantity > 0 và ≤ 999.
 * - durationDays tùy chọn: trống = 0, nếu nhập phải nguyên 1–365.
 * - instruction, activeIngredient tùy chọn.
 */

import type { PrescriptionRoute } from '../../types/firestore'

export const PRESCRIPTION_ROUTES: PrescriptionRoute[] = [
  'OD',
  'OS',
  'OU',
  'PO',
  'OTHER',
]

export const MEDICINE_UNIT_SUGGESTIONS = [
  'Lọ 5ml',
  'Lọ 10ml',
  'Chai 5ml',
  'Tuýp 5g',
  'Tuýp 3.5g',
  'Viên',
  'Hộp',
  'Tép',
  'Gói',
]

/** Chuẩn hóa mL/ML/Ml → ml, giữ phần còn lại và trim. */
export function normalizeMedicineUnit(value: string): string {
  return value.trim().replace(/[mM][lL]/g, 'ml')
}

function toNumberText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  return String(value).trim()
}

export interface PrescriptionLineInput {
  name: string
  eye: PrescriptionRoute | ''
  dosage: string
  frequency: string
  durationDays: string | number | null | undefined
  quantity: string | number | null | undefined
  unit: string
  instruction?: string
  activeIngredient?: string
}

export type PrescriptionLineErrors = Partial<
  Record<
    'name' | 'eye' | 'dosage' | 'frequency' | 'durationDays' | 'quantity' | 'unit',
    string
  >
>

export function validatePrescriptionLine(
  line: PrescriptionLineInput,
): PrescriptionLineErrors {
  const errors: PrescriptionLineErrors = {}
  const name = line.name.trim()
  if (name === '') {
    errors.name = 'Tên thuốc bắt buộc.'
  } else if (name.length < 2 || name.length > 150) {
    errors.name = 'Tên thuốc cần 2–150 ký tự.'
  }

  if (!PRESCRIPTION_ROUTES.includes(line.eye as PrescriptionRoute)) {
    errors.eye = 'Chọn đường dùng.'
  }
  if (line.dosage.trim() === '') errors.dosage = 'Thiếu liều dùng.'
  if (line.frequency.trim() === '') errors.frequency = 'Thiếu tần suất.'
  if (line.unit.trim() === '') errors.unit = 'Thiếu đơn vị.'

  const quantityText = toNumberText(line.quantity)
  const quantity = Number(quantityText)
  if (
    quantityText === '' ||
    !Number.isFinite(quantity) ||
    quantity <= 0 ||
    quantity > 999
  ) {
    errors.quantity = 'Số lượng phải > 0 và ≤ 999.'
  }

  const durationText = toNumberText(line.durationDays)
  if (durationText !== '') {
    const duration = Number(durationText)
    if (!Number.isInteger(duration) || duration < 1 || duration > 365) {
      errors.durationDays = 'Số ngày phải là số nguyên 1–365.'
    }
  }
  return errors
}

export interface MedicineDraftInput {
  name: string
  activeIngredient?: string
  unit?: string
  defaultDosage?: string
  defaultFrequency?: string
  defaultInstruction?: string
  defaultDurationDays?: string | number | null
  defaultQuantity?: string | number | null
  defaultEye?: string | null
  searchKeywords?: string[] | string
  active?: boolean
}

export type MedicineDraftErrors = Partial<
  Record<
    | 'name'
    | 'defaultEye'
    | 'defaultDurationDays'
    | 'defaultQuantity'
    | 'searchKeywords',
    string
  >
>

/** Validate form thêm/sửa danh mục. Trường mặc định được phép trống. */
export function validateMedicineDraft(
  draft: MedicineDraftInput,
): MedicineDraftErrors {
  const errors: MedicineDraftErrors = {}
  const name = draft.name.trim()
  if (name === '') errors.name = 'Tên thuốc bắt buộc.'
  else if (name.length > 200) errors.name = 'Tên thuốc tối đa 200 ký tự.'

  if (
    draft.defaultEye !== undefined &&
    draft.defaultEye !== null &&
    draft.defaultEye !== '' &&
    !PRESCRIPTION_ROUTES.includes(draft.defaultEye as PrescriptionRoute)
  ) {
    errors.defaultEye = 'Đường dùng mặc định không hợp lệ.'
  }

  const durationText = toNumberText(draft.defaultDurationDays)
  if (durationText !== '') {
    const duration = Number(durationText)
    if (!Number.isInteger(duration) || duration < 1 || duration > 365) {
      errors.defaultDurationDays = 'Số ngày mặc định phải nguyên 1–365.'
    }
  }

  const quantityText = toNumberText(draft.defaultQuantity)
  if (quantityText !== '') {
    const quantity = Number(quantityText)
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 999) {
      errors.defaultQuantity = 'Số lượng mặc định phải > 0 và ≤ 999.'
    }
  }

  const keywords = Array.isArray(draft.searchKeywords)
    ? draft.searchKeywords
    : (draft.searchKeywords ?? '').split(',')
  const cleaned = keywords.map((keyword) => keyword.trim()).filter(Boolean)
  if (cleaned.length > 20) {
    errors.searchKeywords = 'Tối đa 20 từ khóa.'
  }
  return errors
}
