/**
 * Quy tắc tự điền đơn thuốc khi chọn thuốc từ danh mục (Neon chốt):
 *  1. Dòng trống → chọn A: điền TOÀN BỘ mặc định của A.
 *  2. Đang có A → đổi sang B: ghi đè TOÀN BỘ theo B, xóa trắng ô B không có.
 *  3. Chọn lại đúng thuốc đang có: no-op (giữ nguyên sửa tay).
 *  4. Gõ tay không chọn gợi ý: không ghi đè; ngoài danh mục thì medicineId=null.
 *
 * Hàm thuần, không phụ thuộc React/Firestore để test trực tiếp.
 */

import type { PrescriptionRoute } from '../../types/firestore'

export interface PrescriptionDraftRow {
  lineId: string
  medicineId: string | null
  name: string
  activeIngredient: string
  eye: PrescriptionRoute
  dosage: string
  frequency: string
  durationDays: string
  quantity: string
  unit: string
  instruction: string
}

export interface MedicineDefaults {
  id: string
  name: string
  activeIngredient?: string
  unit?: string
  defaultDosage?: string
  defaultFrequency?: string
  defaultInstruction?: string
  defaultEye?: PrescriptionRoute | null
  defaultDurationDays?: number | null
  defaultQuantity?: number | null
}

function text(value: string | null | undefined): string {
  return value ?? ''
}

function numberText(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value)
}

export function prescriptionRowFromMedicine(
  row: PrescriptionDraftRow,
  medicine: MedicineDefaults,
): PrescriptionDraftRow {
  return {
    ...row,
    medicineId: medicine.id,
    name: medicine.name,
    activeIngredient: text(medicine.activeIngredient),
    eye: medicine.defaultEye ?? 'OU',
    dosage: text(medicine.defaultDosage),
    frequency: text(medicine.defaultFrequency),
    durationDays: numberText(medicine.defaultDurationDays),
    quantity: numberText(medicine.defaultQuantity),
    unit: text(medicine.unit),
    instruction: text(medicine.defaultInstruction),
  }
}

/** Chọn thuốc từ combobox/danh mục: áp quy tắc 1–3. */
export function applyMedicineSelection<T extends PrescriptionDraftRow>(
  row: T,
  medicine: MedicineDefaults,
): T {
  if (row.medicineId === medicine.id) return row
  return prescriptionRowFromMedicine(row, medicine) as T
}

/**
 * Gõ tay vào ô tên: chỉ đổi name, không ghi đè ô khác.
 * Giữ medicineId nếu vẫn đúng thuốc đang gắn; ngược lại về null.
 */
export function applyTypedMedicineName<T extends PrescriptionDraftRow>(
  row: T,
  value: string,
  medicines: readonly MedicineDefaults[],
): T {
  const current = row.medicineId
    ? medicines.find((medicine) => medicine.id === row.medicineId)
    : undefined
  const stillSame =
    current !== undefined &&
    current.name.trim().toLowerCase() === value.trim().toLowerCase()
  return {
    ...row,
    name: value,
    medicineId: stillSame ? row.medicineId : null,
  }
}

/** Thuốc đã gõ tên nhưng không gắn được danh mục. */
export function isOutsideCatalog(row: PrescriptionDraftRow): boolean {
  return row.name.trim() !== '' && row.medicineId === null
}
