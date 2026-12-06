/**
 * Chép Final Rx của lần khám gần nhất sang khối Old Rx (kính cũ).
 *
 * Hàm thuần, không phụ thuộc React/Firestore để unit test không cần Emulator.
 * Chép đủ 8 nhóm trường: SPH/CYL/AXIS, ADD, PD xa/gần, VA, lăng kính.
 * Ghi chú kính cũ (`note`) KHÔNG chép từ lần trước — để bác sĩ ghi tay.
 */

import type { FinalRefraction, PrismBase, RefractionEye } from '../../types/firestore'

export interface OldRxEyeForm {
  sph: string
  cyl: string
  axis: string
}

/** Các trường Old Rx trên form khúc xạ (đều là chuỗi để bind input). */
export interface OldRxFormFields {
  oldOd: OldRxEyeForm
  oldOs: OldRxEyeForm
  oldAddOd: string
  oldAddOs: string
  oldPd: string
  oldPdNear: string
  oldVaOd: string
  oldVaOs: string
  oldNote: string
  oldPrismOdPower: string
  oldPrismOdBase: PrismBase | ''
  oldPrismOsPower: string
  oldPrismOsBase: PrismBase | ''
}

function numberToInput(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value)
}

function eyeToForm(eye: RefractionEye | null | undefined): OldRxEyeForm {
  return {
    sph: numberToInput(eye?.sph),
    cyl: numberToInput(eye?.cyl),
    axis: numberToInput(eye?.axis),
  }
}

export function formFromOldFinalRx<T extends OldRxFormFields>(
  finalRx: FinalRefraction,
  old: T,
): T {
  const prismOd = finalRx.prism?.od ?? null
  const prismOs = finalRx.prism?.os ?? null
  return {
    ...old,
    oldOd: eyeToForm(finalRx.od),
    oldOs: eyeToForm(finalRx.os),
    oldAddOd: numberToInput(finalRx.addOd),
    oldAddOs: numberToInput(finalRx.addOs),
    oldPd: numberToInput(finalRx.pdFar),
    oldPdNear: numberToInput(finalRx.pdNear),
    oldVaOd: finalRx.vaOd ?? '',
    oldVaOs: finalRx.vaOs ?? '',
    oldNote: '',
    oldPrismOdPower: numberToInput(prismOd?.power),
    oldPrismOdBase: prismOd?.base ?? '',
    oldPrismOsPower: numberToInput(prismOs?.power),
    oldPrismOsBase: prismOs?.base ?? '',
  }
}
