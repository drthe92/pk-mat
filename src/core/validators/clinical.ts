/**
 * Validators thuần TypeScript cho Tiếp nhận + Khám lâm sàng.
 *
 * Không phụ thuộc Firestore/React/Zod — chạy được trong unit test không cần
 * Emulator. Quy ước đã chốt:
 * - Thị lực (VA) LUÔN là string, không bao giờ parse thành số/ngày.
 * - Nhãn áp (IOP) là số mmHg trong [0, 80].
 * - Trẻ < 72 tháng tuổi (tính theo Asia/Ho_Chi_Minh) bắt buộc có giám hộ.
 */

import type { Gender, Guardian, IsoDate } from '../../types/firestore'
import {
  clinicDate,
  isIsoDate,
  isValidPhone,
  normalizePhone,
} from './booking'

export const VA_MAX_LENGTH = 30
export const IOP_MIN = 0
export const IOP_MAX = 80
export const WEIGHT_MIN = 0
export const WEIGHT_MAX = 250
/** Ngưỡng tuổi bắt buộc người giám hộ / cân nặng khi kê đơn (tháng). */
export const GUARDIAN_AGE_MONTHS = 72
export const MAX_FULL_NAME_LENGTH = 120
export const MAX_GUARDIAN_NAME_LENGTH = 120
export const MAX_RELATION_LENGTH = 60
export const MAX_TEXT_NOTE_LENGTH = 2000

/*
 * VA — không còn whitelist cứng; chỉ chặn chuỗi dạng ngày và ký tự điều khiển.
 * Giá trị rỗng hợp lệ (chưa đo). Giới hạn 30 ký tự.
 */
const VA_ISO_DATE = /\d{4}-\d{2}-\d{2}/
const VA_SLASH_DATE = /^\d{1,4}\/\d{1,2}\/\d{1,4}$/
const VA_ENGLISH_MONTH =
  /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/

export function isValidPhoneNumber(value: unknown): value is string {
  return isValidPhone(value)
}

/** Chuẩn hóa SĐT (bỏ khoảng trắng/dấu chấm/gạch/ngoặc). */
export function normalizePhoneNumber(value: string): string {
  return normalizePhone(value)
}

/**
 * Thị lực hợp lệ: rỗng, hoặc chuỗi ≤ 30 ký tự không phải ngày / ký tự điều
 * khiển. Chấp nhận mọi cách ghi nhãn khoa (10/10, 12/10, LogMAR 0.1,
 * ĐNT 0,5m, AS (+), CF 1m, HM, LP, NLP…).
 */
export function isValidVaValue(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const raw = value.trim()
  if (raw.length === 0) return true
  if (raw.length > VA_MAX_LENGTH) return false
  if (CONTROL_CHARS.test(raw)) return false
  if (VA_ISO_DATE.test(raw)) return false
  if (VA_SLASH_DATE.test(raw)) return false
  if (VA_ENGLISH_MONTH.test(raw)) return false
  return true
}

/** Cân nặng hợp lệ: > 0, ≤ 250 kg, tối đa 1 chữ số thập phân. */
export function isValidWeightKg(value: unknown): value is number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return false
  if (value <= WEIGHT_MIN || value > WEIGHT_MAX) return false
  const scaled = value * 10
  return Math.abs(scaled - Math.round(scaled)) < 1e-9
}

/** Xóa 1 dòng đơn thuốc theo lineId; không đụng dòng khác. */
export function removePrescriptionLine<T extends { lineId: string }>(
  rows: T[],
  lineId: string,
): T[] {
  return rows.filter((row) => row.lineId !== lineId)
}

/** Nhãn áp hợp lệ: số hữu hạn trong [0, 80] mmHg. */
export function isValidIop(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= IOP_MIN &&
    value <= IOP_MAX
  )
}

/** Giám hộ hợp lệ: đủ tên, quan hệ, SĐT VN 10 số; CCCD tùy chọn 9/12 số. */
export function isValidGuardian(value: unknown): value is Guardian {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const guardian = value as Record<string, unknown>
  const name = guardian.name
  const relation = guardian.relation
  const phone = guardian.phone
  const nationalId = guardian.nationalId

  return (
    typeof name === 'string' &&
    name.trim().length >= 1 &&
    name.trim().length <= MAX_GUARDIAN_NAME_LENGTH &&
    typeof relation === 'string' &&
    relation.trim().length >= 1 &&
    relation.trim().length <= MAX_RELATION_LENGTH &&
    typeof phone === 'string' &&
    isValidPhone(phone) &&
    (nationalId == null ||
      (typeof nationalId === 'string' && /^(\d{9}|\d{12})$/.test(nationalId)))
  )
}

function parseIsoParts(
  value: unknown,
): { year: number; month: number; day: number } | null {
  if (!isIsoDate(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  return { year, month, day }
}

/**
 * Số tháng tuổi đã đủ, tính theo ngày phòng khám (Asia/Ho_Chi_Minh).
 * Trả null nếu ngày sinh không hợp lệ.
 */
export function ageInMonths(
  dob: IsoDate,
  now: Date = new Date(),
): number | null {
  const born = parseIsoParts(dob)
  const today = parseIsoParts(clinicDate(now))
  if (!born || !today) return null

  let months =
    (today.year - born.year) * 12 + (today.month - born.month)
  if (today.day < born.day) months -= 1
  return months
}

/** Trẻ < 72 tháng tuổi (tại thời điểm `now`) bắt buộc có giám hộ. */
export function isGuardianRequired(
  dob: IsoDate,
  now: Date = new Date(),
): boolean {
  const months = ageInMonths(dob, now)
  return months !== null && months < GUARDIAN_AGE_MONTHS
}

/** Bỏ dấu tiếng Việt, chữ thường, gộp khoảng trắng — dùng tìm prefix. */
export function normalizeSearchName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}

/** Tên đã chuẩn hóa có bắt đầu bằng truy vấn đã chuẩn hóa không. */
export function matchesNamePrefix(
  normalizedName: string,
  query: string,
): boolean {
  const needle = normalizeSearchName(query)
  if (needle.length === 0) return true
  return normalizedName.startsWith(needle)
}

export interface PatientDraft {
  fullName: string
  dob: IsoDate
  gender: Gender | ''
  phone: string
  guardian: Guardian | null
}

export type PatientDraftErrors = Partial<
  Record<'fullName' | 'dob' | 'gender' | 'phone' | 'guardian', string>
>

/**
 * Kiểm tra form hành chính bệnh nhân. Trả object lỗi rỗng nếu hợp lệ.
 * Đây là kiểm tra client; Firestore Rules vẫn kiểm tra lại guardian.
 */
export function validatePatientDraft(
  draft: PatientDraft,
  now: Date = new Date(),
): PatientDraftErrors {
  const errors: PatientDraftErrors = {}

  const fullName = draft.fullName.trim()
  if (fullName.length < 1 || fullName.length > MAX_FULL_NAME_LENGTH) {
    errors.fullName = `Họ tên cần 1–${MAX_FULL_NAME_LENGTH} ký tự.`
  }

  if (!isIsoDate(draft.dob)) {
    errors.dob = 'Ngày sinh cần đúng định dạng YYYY-MM-DD.'
  } else {
    const born = parseIsoParts(draft.dob)
    const today = parseIsoParts(clinicDate(now))
    if (
      born &&
      today &&
      (born.year > today.year ||
        (born.year === today.year && born.month > today.month) ||
        (born.year === today.year &&
          born.month === today.month &&
          born.day > today.day))
    ) {
      errors.dob = 'Ngày sinh không được ở tương lai.'
    }
  }

  if (draft.gender !== 'M' && draft.gender !== 'F' && draft.gender !== 'O') {
    errors.gender = 'Chọn giới tính.'
  }

  if (!isValidPhone(draft.phone)) {
    errors.phone = 'Số điện thoại cần đúng 10 số và bắt đầu bằng 0.'
  }

  if (isIsoDate(draft.dob) && isGuardianRequired(draft.dob, now)) {
    if (!isValidGuardian(draft.guardian)) {
      errors.guardian =
        'Bệnh nhi dưới 72 tháng cần đủ tên, quan hệ và SĐT người giám hộ.'
    }
  } else if (draft.guardian != null && !isValidGuardian(draft.guardian)) {
    errors.guardian = 'Thông tin người giám hộ chưa đầy đủ.'
  }

  return errors
}

/** Cấu trúc VA/IOP tối thiểu để kiểm tra trước khi lưu lượt khám. */
export interface EncounterVitals {
  va: {
    ucOd: string
    ucOs: string
    ccOd: string
    ccOs: string
    phOd: string
    phOs: string
    bcOd: string
    bcOs: string
  }
  iop: { od: number | null; os: number | null }
}

export type EncounterVitalsErrors = Partial<
  Record<'va' | 'iop', string>
>

const VA_FIELDS = [
  'ucOd',
  'ucOs',
  'ccOd',
  'ccOs',
  'phOd',
  'phOs',
  'bcOd',
  'bcOs',
] as const

/** Kiểm tra các trường VA và 2 mắt IOP; bỏ trống VA/IOP vẫn hợp lệ. */
export function validateEncounterVitals(
  values: EncounterVitals,
): EncounterVitalsErrors {
  const errors: EncounterVitalsErrors = {}

  const vaInvalid = VA_FIELDS.some(
    (key) => !isValidVaValue(values.va[key]),
  )
  if (vaInvalid) {
    errors.va =
      `Thị lực phải là chuỗi ≤ ${VA_MAX_LENGTH} ký tự, không phải ngày ` +
      '(10/10, 15/10, LogMAR 0.1, ĐNT 0,5m, AS (+), CF 1m, HM, LP, NLP…).'
  }

  const iopInvalid = [values.iop.od, values.iop.os].some(
    (value) => value !== null && !isValidIop(value),
  )
  if (iopInvalid) {
    errors.iop = `Nhãn áp phải là số trong ${IOP_MIN}–${IOP_MAX} mmHg.`
  }

  return errors
}

/** Lỗi cân nặng khi kê đơn: bắt buộc trẻ < 72 tháng. */
export function validatePrescriptionWeight(
  dob: IsoDate,
  weightKg: number | null,
  now: Date = new Date(),
): string | null {
  const months = ageInMonths(dob, now)
  const isChild = months !== null && months < GUARDIAN_AGE_MONTHS
  if (weightKg !== null && !isValidWeightKg(weightKg)) {
    return `Cân nặng phải > 0 và ≤ ${WEIGHT_MAX} kg (tối đa 1 chữ số thập phân).`
  }
  if (isChild && weightKg === null) {
    return 'Bệnh nhi dưới 72 tháng bắt buộc nhập cân nặng trước khi kê đơn.'
  }
  return null
}
