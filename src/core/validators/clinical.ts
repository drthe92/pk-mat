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

export const VA_MAX_LENGTH = 20
export const IOP_MIN = 0
export const IOP_MAX = 80
/** Ngưỡng tuổi bắt buộc người giám hộ (tháng). */
export const GUARDIAN_AGE_MONTHS = 72
export const MAX_FULL_NAME_LENGTH = 120
export const MAX_GUARDIAN_NAME_LENGTH = 120
export const MAX_RELATION_LENGTH = 60

/*
 * VA — các định dạng nhãn khoa được chấp nhận. Giá trị rỗng hợp lệ (chưa đo).
 * Không chấp nhận chuỗi ngày ISO/Việt (YYYY-MM-DD, DD/MM/YYYY).
 */
const VA_DEC_10 = /^([1-9]|10)\/10(\s*[+-][1-3])?$/
const VA_SNELLEN_20 =
  /^20\/(10|15|20|25|30|40|50|60|70|80|100|200|400)(\s*[+-][1-3])?$/
const VA_DECIMAL = /^(0\.\d{1,2}|1\.[025]|1\.0|1)$/
const VA_LOW_VISION = /^(đnt|dnt)\s*\d+(\.\d+)?\s*(m|cm)$/i
const VA_BBT = /^bbt(\s*\d+(\.\d+)?\s*(m|cm))?$/i
const VA_ST = /^(st|as)\([+-]\)(\s+.{1,12})?$/i
const VA_FIXED = ['kht', 'không hợp tác', 'mù', 'không đo được']

export function isValidPhoneNumber(value: unknown): value is string {
  return isValidPhone(value)
}

/** Chuẩn hóa SĐT (bỏ khoảng trắng/dấu chấm/gạch/ngoặc). */
export function normalizePhoneNumber(value: string): string {
  return normalizePhone(value)
}

/** Thị lực hợp lệ: rỗng hoặc đúng một trong các dạng chuẩn, ≤ 20 ký tự. */
export function isValidVaValue(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const raw = value.trim()
  if (raw.length === 0) return true
  if (raw.length > VA_MAX_LENGTH) return false

  const lower = raw.toLowerCase()
  if (VA_FIXED.includes(lower)) return true

  return (
    VA_DEC_10.test(raw) ||
    VA_SNELLEN_20.test(raw) ||
    VA_DECIMAL.test(raw) ||
    VA_LOW_VISION.test(lower) ||
    VA_BBT.test(lower) ||
    VA_ST.test(lower)
  )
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

/** Giám hộ hợp lệ: đủ tên, quan hệ, SĐT VN 10 số. */
export function isValidGuardian(value: unknown): value is Guardian {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  const guardian = value as Record<string, unknown>
  const name = guardian.name
  const relation = guardian.relation
  const phone = guardian.phone

  return (
    typeof name === 'string' &&
    name.trim().length >= 1 &&
    name.trim().length <= MAX_GUARDIAN_NAME_LENGTH &&
    typeof relation === 'string' &&
    relation.trim().length >= 1 &&
    relation.trim().length <= MAX_RELATION_LENGTH &&
    typeof phone === 'string' &&
    isValidPhone(phone)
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
  }
  iop: { od: number | null; os: number | null }
}

export type EncounterVitalsErrors = Partial<
  Record<'va' | 'iop', string>
>

/** Kiểm tra 6 trường VA và 2 mắt IOP; bỏ trống VA/IOP vẫn hợp lệ. */
export function validateEncounterVitals(
  values: EncounterVitals,
): EncounterVitalsErrors {
  const errors: EncounterVitalsErrors = {}

  const vaInvalid = Object.values(values.va).some(
    (value) => !isValidVaValue(value),
  )
  if (vaInvalid) {
    errors.va =
      `Thị lực phải là chuỗi ≤ ${VA_MAX_LENGTH} ký tự (10/10, 5/10, 20/20, ` +
      'ĐNT 2m, BBT, ST(+), ST(-), Không hợp tác…).'
  }

  const iopInvalid = [values.iop.od, values.iop.os].some(
    (value) => value !== null && !isValidIop(value),
  )
  if (iopInvalid) {
    errors.iop = `Nhãn áp phải là số trong ${IOP_MIN}–${IOP_MAX} mmHg.`
  }

  return errors
}
