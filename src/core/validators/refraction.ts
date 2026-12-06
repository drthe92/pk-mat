/**
 * Validators thuần TypeScript cho Khúc xạ + Kê đơn kính.
 *
 * Không phụ thuộc Firestore/React/Zod — chạy unit test không cần Emulator.
 * Quyết định đã chốt (design-neon §3, plan-neon-gap §1.3):
 * - SPH -20..+20, CYL -6..0, bước 0.25.
 * - AXIS số nguyên 0..180; bắt buộc khi CYL khác 0.
 * - ADD 0..+4, PD 40..80 mm.
 * - `lensType` đúng 8 giá trị enum chặt.
 */

import type { LensType } from '../../types/firestore'

export const LENS_TYPES: readonly LensType[] = [
  'SV_Glasses',
  'Bifocal',
  'Progressive',
  'Myopia_Control',
  'SV_Contact',
  'Progressive_Contact',
  'Ortho_K',
  'Other',
]

export const LENS_TYPE_LABELS: Record<LensType, string> = {
  SV_Glasses: 'Kính đơn tròng',
  Bifocal: 'Kính hai tròng',
  Progressive: 'Kính đa tròng',
  Myopia_Control: 'Tròng kiểm soát cận thị',
  SV_Contact: 'Kính áp tròng đơn tròng',
  Progressive_Contact: 'Kính áp tròng đa tròng',
  Ortho_K: 'Kính áp tròng ban đêm (Ortho-K)',
  Other: 'Loại khác',
}

export const SPH_MIN = -20
export const SPH_MAX = 20
export const CYL_MIN = -6
export const CYL_MAX = 0
export const AXIS_MIN = 0
export const AXIS_MAX = 180
export const ADD_MIN = 0
export const ADD_MAX = 4
export const PD_MIN = 40
export const PD_MAX = 80
export const REFRACTION_STEP = 0.25

const EPSILON = 1e-9

export interface RefractionEyeValue {
  sph: number | null
  cyl: number | null
  axis: number | null
}

export interface LensFieldVisibility {
  /** `hidden`: không nhập; `optional`: hiện; `required`: bắt buộc ≥1 mắt. */
  add: 'hidden' | 'optional' | 'required'
  /** `hidden`: không nhập PD; `far`: chỉ PD xa; `both`: PD xa + gần. */
  pd: 'hidden' | 'far' | 'both'
  /** Có hiện khối thông số kính áp tròng (BC/DIA/Hãng/Lịch đeo). */
  contactLens: boolean
  /** `hidden`: không hiện; `optional`: tùy chọn; `required`: bắt buộc. */
  note: 'hidden' | 'optional' | 'required'
}

/** Quy tắc ẩn/hiện trường Final Rx theo từng loại tròng (§1.3). */
export function lensFieldVisibility(
  lensType: LensType | '',
): LensFieldVisibility {
  switch (lensType) {
    case 'SV_Glasses':
      return { add: 'hidden', pd: 'far', contactLens: false, note: 'optional' }
    case 'Bifocal':
    case 'Progressive':
      return {
        add: 'required',
        pd: 'both',
        contactLens: false,
        note: 'optional',
      }
    case 'Myopia_Control':
      return { add: 'hidden', pd: 'far', contactLens: false, note: 'optional' }
    case 'SV_Contact':
      return { add: 'hidden', pd: 'hidden', contactLens: true, note: 'optional' }
    case 'Progressive_Contact':
      return {
        add: 'required',
        pd: 'hidden',
        contactLens: true,
        note: 'optional',
      }
    case 'Ortho_K':
      return { add: 'hidden', pd: 'hidden', contactLens: true, note: 'optional' }
    case 'Other':
      return { add: 'optional', pd: 'both', contactLens: false, note: 'optional' }
    default:
      return { add: 'optional', pd: 'both', contactLens: false, note: 'optional' }
  }
}

export function isLensType(value: unknown): value is LensType {
  return (
    typeof value === 'string' &&
    (LENS_TYPES as readonly string[]).includes(value)
  )
}

/** Giá trị số là bội số đúng của 0.25 (âm/dương đều được). */
export function isQuarterStep(value: number): boolean {
  return (
    Number.isFinite(value) &&
    Math.abs(value * 4 - Math.round(value * 4)) < EPSILON
  )
}

function inRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max
}

export function isValidSph(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    inRange(value, SPH_MIN, SPH_MAX) &&
    isQuarterStep(value)
  )
}

export function isValidCyl(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    inRange(value, CYL_MIN, CYL_MAX) &&
    isQuarterStep(value)
  )
}

export function isValidAxis(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= AXIS_MIN &&
    value <= AXIS_MAX
  )
}

export function isValidAdd(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    inRange(value, ADD_MIN, ADD_MAX) &&
    isQuarterStep(value)
  )
}

export function isValidPd(value: unknown): value is number {
  return typeof value === 'number' && inRange(value, PD_MIN, PD_MAX)
}

/** CYL khác 0 bắt buộc có AXIS. */
export function cylRequiresAxis(eye: RefractionEyeValue): boolean {
  return eye.cyl !== null && eye.cyl !== 0
}

export type RefractionErrors = Record<string, string>

export interface RefractionEyeDraft extends RefractionEyeValue {}

export interface RefractionValidationInput {
  oldRx: {
    od: RefractionEyeDraft
    os: RefractionEyeDraft
    addOd: number | null
    addOs: number | null
    pd: number | null
  }
  objective: {
    od: RefractionEyeDraft
    os: RefractionEyeDraft
    method?: string
  } | null
  finalRx: {
    od: RefractionEyeDraft
    os: RefractionEyeDraft
    addOd: number | null
    addOs: number | null
    pdFar: number | null
    pdNear: number | null
    vaOd: string
    vaOs: string
  }
  lensType: LensType | ''
  instructions: string
}

function eyeLabel(prefix: string): string {
  return prefix === 'od' ? 'OD (mắt phải)' : 'OS (mắt trái)'
}

function validateEye(
  prefix: 'od' | 'os',
  eye: RefractionEyeDraft,
  errors: RefractionErrors,
  base: string,
): void {
  const label = eyeLabel(prefix)

  if (eye.sph !== null && !isValidSph(eye.sph)) {
    errors[`${base}.${prefix}.sph`] =
      `${label}: SPH phải trong ${SPH_MIN}..+${SPH_MAX}, bước ${REFRACTION_STEP}.`
  }
  if (eye.cyl !== null && !isValidCyl(eye.cyl)) {
    errors[`${base}.${prefix}.cyl`] =
      `${label}: CYL phải trong ${CYL_MIN}..${CYL_MAX}, bước ${REFRACTION_STEP}.`
  }
  if (eye.axis !== null && !isValidAxis(eye.axis)) {
    errors[`${base}.${prefix}.axis`] =
      `${label}: AXIS phải là số nguyên ${AXIS_MIN}..${AXIS_MAX}.`
  }
  if (cylRequiresAxis(eye) && eye.axis === null) {
    errors[`${base}.${prefix}.axis`] =
      `${label}: CYL khác 0 nên bắt buộc nhập AXIS ${AXIS_MIN}..${AXIS_MAX}.`
  }
}

function validateAdd(
  prefix: 'od' | 'os',
  value: number | null,
  errors: RefractionErrors,
  base: string,
): void {
  if (value !== null && !isValidAdd(value)) {
    errors[`${base}.add${prefix === 'od' ? 'Od' : 'Os'}`] =
      `${eyeLabel(prefix)}: ADD phải trong 0..+${ADD_MAX}, bước ${REFRACTION_STEP}.`
  }
}

/**
 * Kiểm tra toàn bộ form khúc xạ (Old Rx / Objective / Final Rx).
 * Trả object lỗi rỗng nếu hợp lệ. Trường bỏ trống (null) hợp lệ.
 */
export function validateRefraction(
  input: RefractionValidationInput,
): RefractionErrors {
  const errors: RefractionErrors = {}

  validateEye('od', input.oldRx.od, errors, 'oldRx')
  validateEye('os', input.oldRx.os, errors, 'oldRx')
  validateAdd('od', input.oldRx.addOd, errors, 'oldRx')
  validateAdd('os', input.oldRx.addOs, errors, 'oldRx')
  if (input.oldRx.pd !== null && !isValidPd(input.oldRx.pd)) {
    errors['oldRx.pd'] = `PD phải trong ${PD_MIN}..${PD_MAX} mm.`
  }

  if (input.objective) {
    validateEye('od', input.objective.od, errors, 'objective')
    validateEye('os', input.objective.os, errors, 'objective')
  }

  validateEye('od', input.finalRx.od, errors, 'finalRx')
  validateEye('os', input.finalRx.os, errors, 'finalRx')

  const visibility = lensFieldVisibility(input.lensType)

  if (visibility.add !== 'hidden') {
    validateAdd('od', input.finalRx.addOd, errors, 'finalRx')
    validateAdd('os', input.finalRx.addOs, errors, 'finalRx')
  }
  if (visibility.add === 'required') {
    if (input.finalRx.addOd === null && input.finalRx.addOs === null) {
      errors['finalRx.add'] =
        'Loại tròng này cần ADD cho ít nhất một mắt (0..+4).'
    }
  }

  if (visibility.pd !== 'hidden') {
    if (input.finalRx.pdFar !== null && !isValidPd(input.finalRx.pdFar)) {
      errors['finalRx.pdFar'] = `PD xa phải trong ${PD_MIN}..${PD_MAX} mm.`
    }
    if (
      visibility.pd === 'both' &&
      input.finalRx.pdNear !== null &&
      !isValidPd(input.finalRx.pdNear)
    ) {
      errors['finalRx.pdNear'] = `PD gần phải trong ${PD_MIN}..${PD_MAX} mm.`
    }
  }

  if (input.instructions.length > 500) {
    errors.instructions = 'Hướng dẫn sử dụng kính tối đa 500 ký tự.'
  }

  return errors
}
