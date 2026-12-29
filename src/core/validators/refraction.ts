/**
 * Validators thuần TypeScript cho Khúc xạ + Kê đơn kính.
 *
 * Không phụ thuộc Firestore/React/Zod — chạy unit test không cần Emulator.
 * Quyết định đã chốt (design-neon §3, plan-neon-gap §1.3, review 6/12/2026):
 * - SPH -30..+30, CYL -12..+12, bước 0.25 (trụ dương chỉ cảnh báo mềm).
 * - AXIS số nguyên 0..180; bắt buộc khi CYL khác 0; chuẩn hóa 0 → 180.
 * - ADD 0.5..+4; PD xa 40..80 mm, PD gần 38..78 mm, bước 0.5; PD gần ≤ PD xa.
 * - Lăng kính (prism) 0.25..20 Δ bước 0.25, base BI/BO/BU/BD, đủ cặp.
 * - `lensType` đúng 8 giá trị enum chặt.
 */

import type { LensType, PrismBase } from '../../types/firestore'
import { isValidVaValue } from './clinical'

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

export const SPH_MIN = -30
export const SPH_MAX = 30
export const CYL_MIN = -12
export const CYL_MAX = 12
export const AXIS_MIN = 0
export const AXIS_MAX = 180
export const ADD_MIN = 0.5
export const ADD_MAX = 4
export const PD_FAR_MIN = 40
export const PD_FAR_MAX = 80
export const PD_NEAR_MIN = 38
export const PD_NEAR_MAX = 78
/** Giữ tên cũ cho tương thích: PD mặc định là PD xa. */
export const PD_MIN = PD_FAR_MIN
export const PD_MAX = PD_FAR_MAX
export const PRISM_MIN = 0.25
export const PRISM_MAX = 20
/** Ngưỡng cảnh báo mềm trên UI (không phải lỗi validator). */
export const PRISM_WARN = 10
export const REFRACTION_STEP = 0.25
export const PD_STEP = 0.5

export const PRISM_BASES: readonly PrismBase[] = ['BI', 'BO', 'BU', 'BD']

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
  /** Có hiện khối lăng kính (chỉ nhóm kính gọng, không áp tròng/Ortho-K). */
  prism: boolean
  /** `hidden`: không hiện; `optional`: tùy chọn; `required`: bắt buộc. */
  note: 'hidden' | 'optional' | 'required'
}

/** Quy tắc ẩn/hiện trường Final Rx theo từng loại tròng (§1.3). */
export function lensFieldVisibility(
  lensType: LensType | '' | null | undefined,
): LensFieldVisibility {
  switch (lensType) {
    case 'SV_Glasses':
      return {
        add: 'hidden',
        pd: 'far',
        contactLens: false,
        prism: true,
        note: 'optional',
      }
    case 'Bifocal':
    case 'Progressive':
      return {
        add: 'required',
        pd: 'both',
        contactLens: false,
        prism: true,
        note: 'optional',
      }
    case 'Myopia_Control':
      return {
        add: 'hidden',
        pd: 'far',
        contactLens: false,
        prism: true,
        note: 'optional',
      }
    case 'SV_Contact':
      return {
        add: 'hidden',
        pd: 'hidden',
        contactLens: true,
        prism: false,
        note: 'optional',
      }
    case 'Progressive_Contact':
      return {
        add: 'required',
        pd: 'hidden',
        contactLens: true,
        prism: false,
        note: 'optional',
      }
    case 'Ortho_K':
      return {
        add: 'hidden',
        pd: 'hidden',
        contactLens: true,
        prism: false,
        note: 'optional',
      }
    case 'Other':
      return {
        add: 'optional',
        pd: 'both',
        contactLens: false,
        prism: true,
        note: 'optional',
      }
    default:
      return {
        add: 'optional',
        pd: 'both',
        contactLens: false,
        prism: true,
        note: 'optional',
      }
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

/** PD xa 40..80 mm, bước 0.5. */
export function isValidPdFar(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    inRange(value, PD_FAR_MIN, PD_FAR_MAX) &&
    Math.abs(value * 2 - Math.round(value * 2)) < EPSILON
  )
}

/** PD gần 38..78 mm, bước 0.5. */
export function isValidPdNear(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    inRange(value, PD_NEAR_MIN, PD_NEAR_MAX) &&
    Math.abs(value * 2 - Math.round(value * 2)) < EPSILON
  )
}

/** Lăng kính 0.25..20 Δ, bước 0.25. */
export function isValidPrismPower(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    inRange(value, PRISM_MIN, PRISM_MAX) &&
    isQuarterStep(value)
  )
}

export function isPrismBase(value: unknown): value is PrismBase {
  return (
    typeof value === 'string' &&
    (PRISM_BASES as readonly string[]).includes(value)
  )
}

/** CYL khác 0 bắt buộc có AXIS. */
export function cylRequiresAxis(eye: RefractionEyeValue): boolean {
  return eye.cyl !== null && eye.cyl !== 0
}

/**
 * Chuẩn hóa AXIS: khi CYL null/0 thì axis = null; khi axis = 0 thì quy về 180.
 * Dùng trước khi lưu hoặc trước khi in để không hiện "0°" vô nghĩa.
 */
export function normalizeAxis(
  cyl: number | null,
  axis: number | null,
): number | null {
  if (cyl === null || cyl === 0) return null
  if (axis === null) return null
  return axis === 0 ? 180 : axis
}

export function normalizeRefractionEye(
  eye: RefractionEyeValue,
): RefractionEyeValue {
  return { ...eye, axis: normalizeAxis(eye.cyl, eye.axis) }
}

/** Cảnh báo mềm (không chặn lưu): trụ dương, cầu rất cao (|SPH| > 15), lăng kính > 10 Δ. */
export function refractionWarnings(
  input: RefractionValidationInput,
): RefractionErrors {
  const warnings: RefractionErrors = {}
  const eyes: Array<['od' | 'os', RefractionEyeValue, string]> = [
    ['od', input.finalRx.od, 'finalRx.od'],
    ['os', input.finalRx.os, 'finalRx.os'],
  ]
  for (const [side, eye, base] of eyes) {
    const label = side === 'od' ? 'OD (mắt phải)' : 'OS (mắt trái)'
    if (eye.cyl !== null && eye.cyl > 0) {
      warnings[`${base}.cyl`] =
        `${label}: CYL dương — kiểm tra lại quy ước trụ (thường ghi trụ âm).`
    }
    if (eye.sph !== null && Math.abs(eye.sph) > 15) {
      warnings[`${base}.sph`] =
        `${label}: SPH độ cao (|SPH| > 15 D) — kiểm tra lại số đo và khoảng cách đỉnh.`
    }
    const prismEye = input.finalRx.prism?.[side]
    if (prismEye && prismEye.power !== null && prismEye.power > PRISM_WARN) {
      warnings[`finalRx.prism.${side}.power`] =
        `${label}: lăng kính lớn (> ${PRISM_WARN} Δ) — kiểm tra lại chỉ định.`
    }
  }
  return warnings
}

export type RefractionErrors = Record<string, string>

export interface RefractionEyeDraft extends RefractionEyeValue {}

export interface PrismEyeDraft {
  power: number | null
  base: PrismBase | '' | null
}

export interface PrismDraft {
  od: PrismEyeDraft
  os: PrismEyeDraft
}

export interface RefractionValidationInput {
  oldRx: {
    od: RefractionEyeDraft
    os: RefractionEyeDraft
    addOd: number | null
    addOs: number | null
    pd: number | null
    pdNear?: number | null
    /** Thị lực với kính cũ (tùy chọn). */
    vaOd?: string | null
    vaOs?: string | null
    /** Ghi chú kính cũ (tùy chọn, ≤ 500 ký tự). */
    note?: string | null
  }
  objective: {
    od: RefractionEyeDraft
    os: RefractionEyeDraft
    method?: string
  } | null
  subjective?: {
    od: RefractionEyeDraft
    os: RefractionEyeDraft
    vaOd: string
    vaOs: string
    trialNote?: string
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
    prism?: PrismDraft | null
  }
  lensType: LensType | '' | null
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
      `${eyeLabel(prefix)}: ADD phải trong ${ADD_MIN}..+${ADD_MAX}, bước ${REFRACTION_STEP}.`
  }
}

function validatePrism(
  prefix: 'od' | 'os',
  eye: PrismEyeDraft,
  errors: RefractionErrors,
): void {
  const hasPower = eye.power !== null
  const hasBase = eye.base !== null && eye.base !== ''
  if (!hasPower && !hasBase) return
  if (!hasPower || !hasBase) {
    errors[`finalRx.prism.${prefix}`] =
      `${eyeLabel(prefix)}: lăng kính cần đủ cả công suất (Δ) và gốc BI/BO/BU/BD.`
    return
  }
  if (!isValidPrismPower(eye.power)) {
    errors[`finalRx.prism.${prefix}.power`] =
      `${eyeLabel(prefix)}: lăng kính phải trong ${PRISM_MIN}..${PRISM_MAX} Δ, bước ${REFRACTION_STEP}.`
  }
  if (!isPrismBase(eye.base)) {
    errors[`finalRx.prism.${prefix}.base`] =
      `${eyeLabel(prefix)}: gốc lăng kính phải là BI, BO, BU hoặc BD.`
  }
}

function validatePdPair(
  far: number | null,
  near: number | null,
  errors: RefractionErrors,
  base: string,
  includeNear: boolean,
): void {
  if (far !== null && !isValidPdFar(far)) {
    errors[`${base}.pdFar`] = `PD xa phải trong ${PD_FAR_MIN}..${PD_FAR_MAX} mm, bước ${PD_STEP}.`
  }
  if (!includeNear) return
  if (near !== null && !isValidPdNear(near)) {
    errors[`${base}.pdNear`] = `PD gần phải trong ${PD_NEAR_MIN}..${PD_NEAR_MAX} mm, bước ${PD_STEP}.`
  }
  if (far !== null && near !== null && near > far) {
    errors[`${base}.pdNear`] = 'PD gần phải nhỏ hơn hoặc bằng PD xa.'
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

  // Q1=1A: bắt buộc chọn loại tròng khi lưu, kể cả doc migrate lensType null.
  if (!isLensType(input.lensType)) {
    errors.lensType = 'Bắt buộc chọn loại tròng trước khi lưu.'
  }

  validateEye('od', input.oldRx.od, errors, 'oldRx')
  validateEye('os', input.oldRx.os, errors, 'oldRx')
  validateAdd('od', input.oldRx.addOd, errors, 'oldRx')
  validateAdd('os', input.oldRx.addOs, errors, 'oldRx')
  if (input.oldRx.pd !== null && input.oldRx.pd !== undefined && !isValidPdFar(input.oldRx.pd)) {
    errors['oldRx.pd'] =
      `PD phải trong ${PD_FAR_MIN}..${PD_FAR_MAX} mm, bước ${PD_STEP}.`
  }
  const oldPdNear = input.oldRx.pdNear ?? null
  if (oldPdNear !== null && !isValidPdNear(oldPdNear)) {
    errors['oldRx.pdNear'] =
      `PD gần phải trong ${PD_NEAR_MIN}..${PD_NEAR_MAX} mm, bước ${PD_STEP}.`
  }
  if (
    input.oldRx.pd !== null &&
    input.oldRx.pd !== undefined &&
    oldPdNear !== null &&
    oldPdNear > input.oldRx.pd
  ) {
    errors['oldRx.pdNear'] = 'PD gần phải nhỏ hơn hoặc bằng PD xa.'
  }
  if (
    input.oldRx.vaOd !== undefined &&
    input.oldRx.vaOd !== null &&
    !isValidVaValue(input.oldRx.vaOd)
  ) {
    errors['oldRx.vaOd'] =
      'VA kính cũ OD phải là chuỗi ≤ 30 ký tự, không phải ngày.'
  }
  if (
    input.oldRx.vaOs !== undefined &&
    input.oldRx.vaOs !== null &&
    !isValidVaValue(input.oldRx.vaOs)
  ) {
    errors['oldRx.vaOs'] =
      'VA kính cũ OS phải là chuỗi ≤ 30 ký tự, không phải ngày.'
  }
  if (
    input.oldRx.note !== undefined &&
    input.oldRx.note !== null &&
    input.oldRx.note.length > 500
  ) {
    errors['oldRx.note'] = 'Ghi chú kính cũ tối đa 500 ký tự.'
  }

  if (input.objective) {
    validateEye('od', input.objective.od, errors, 'objective')
    validateEye('os', input.objective.os, errors, 'objective')
  }

  if (input.subjective) {
    validateEye('od', input.subjective.od, errors, 'subjective')
    validateEye('os', input.subjective.os, errors, 'subjective')
    if (!isValidVaValue(input.subjective.vaOd)) {
      errors['subjective.vaOd'] =
        'VA thử kính OD phải là chuỗi ≤ 30 ký tự, không phải ngày.'
    }
    if (!isValidVaValue(input.subjective.vaOs)) {
      errors['subjective.vaOs'] =
        'VA thử kính OS phải là chuỗi ≤ 30 ký tự, không phải ngày.'
    }
    if ((input.subjective.trialNote ?? '').length > 500) {
      errors['subjective.trialNote'] = 'Ghi chú thử kính tối đa 500 ký tự.'
    }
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
        'Loại tròng này cần ADD cho ít nhất một mắt (0.5..+4).'
    }
  }

  if (visibility.pd !== 'hidden') {
    validatePdPair(
      input.finalRx.pdFar,
      input.finalRx.pdNear,
      errors,
      'finalRx',
      visibility.pd === 'both',
    )
  }

  if (visibility.prism && input.finalRx.prism) {
    validatePrism('od', input.finalRx.prism.od, errors)
    validatePrism('os', input.finalRx.prism.os, errors)
  }

  if (!isValidVaValue(input.finalRx.vaOd)) {
    errors['finalRx.vaOd'] =
      'VA sau kính OD phải là chuỗi ≤ 30 ký tự, không phải ngày.'
  }
  if (!isValidVaValue(input.finalRx.vaOs)) {
    errors['finalRx.vaOs'] =
      'VA sau kính OS phải là chuỗi ≤ 30 ký tự, không phải ngày.'
  }

  if (input.instructions.length > 500) {
    errors.instructions = 'Hướng dẫn sử dụng kính tối đa 500 ký tự.'
  }

  return errors
}
