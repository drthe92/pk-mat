/**
 * Chuyển đổi giữa form Khúc xạ của ClinicPage và document `refractions`.
 *
 * Hàm thuần, không phụ thuộc React/Firestore để unit test không cần Emulator.
 * Nguyên tắc: KHÔNG tự điền `SV_Glasses` khi doc nguồn có `lensType` null —
 * để nguyên `''` cho người dùng xác nhận rồi lưu.
 */

import {
  lensFieldVisibility,
  normalizeRefractionEye,
} from '../validators'
import type { RefractionValidationInput } from '../validators'
import type { RefractionSaveInput } from '../repositories/refraction'
import type { OldRxFormFields } from './oldRxForm'
import type { RefractionLayerPresence } from './merge'
import type {
  ContactLensSpec,
  FinalRefraction,
  LensType,
  ObjectiveRefraction,
  OldRefraction,
  PrismBase,
  PrismPair,
  PrismSpec,
  Refraction,
  RefractionEye,
  SubjectiveRefraction,
} from '../../types/firestore'

export interface EyeForm {
  sph: string
  cyl: string
  axis: string
}

export interface RefractionForm extends OldRxFormFields {
  objMethod: ObjectiveRefraction['method'] | ''
  objCycloplegicAgent: string
  objOd: EyeForm
  objOs: EyeForm
  subjOd: EyeForm
  subjOs: EyeForm
  subjVaOd: string
  subjVaOs: string
  trialNote: string
  finalOd: EyeForm
  finalOs: EyeForm
  finalAddOd: string
  finalAddOs: string
  finalPdFar: string
  finalPdNear: string
  finalVaOd: string
  finalVaOs: string
  prismOdPower: string
  prismOdBase: PrismBase | ''
  prismOsPower: string
  prismOsBase: PrismBase | ''
  /** '' = chưa xác nhận loại tròng (hồ sơ migrate lensType null). */
  lensType: LensType | ''
  lensTypeNote: string
  instructions: string
  contactBcOd: string
  contactBcOs: string
  contactDiaOd: string
  contactDiaOs: string
  contactBrand: string
  contactWear: string
}

/** Input form trước kiểm định: lensType có thể còn '' (chưa xác nhận). */
export type RefractionDraftInput = Omit<RefractionSaveInput, 'lensType'> & {
  lensType: LensType | ''
}

/** View gộp doc migrate (`rx_...`) mang metadata chỉ đọc từ merge.ts. */
type MigratedRefractionView = Refraction & {
  isMigratedView?: boolean
  presentLayers?: RefractionLayerPresence
}

function emptyEyeForm(): EyeForm {
  return { sph: '', cyl: '', axis: '' }
}

export function emptyRefractionForm(): RefractionForm {
  return {
    oldOd: emptyEyeForm(),
    oldOs: emptyEyeForm(),
    oldAddOd: '',
    oldAddOs: '',
    oldPd: '',
    oldPdNear: '',
    oldVaOd: '',
    oldVaOs: '',
    oldNote: '',
    oldPrismOdPower: '',
    oldPrismOdBase: '',
    oldPrismOsPower: '',
    oldPrismOsBase: '',
    objMethod: '',
    objCycloplegicAgent: '',
    objOd: emptyEyeForm(),
    objOs: emptyEyeForm(),
    subjOd: emptyEyeForm(),
    subjOs: emptyEyeForm(),
    subjVaOd: '',
    subjVaOs: '',
    trialNote: '',
    finalOd: emptyEyeForm(),
    finalOs: emptyEyeForm(),
    finalAddOd: '',
    finalAddOs: '',
    finalPdFar: '',
    finalPdNear: '',
    finalVaOd: '',
    finalVaOs: '',
    prismOdPower: '',
    prismOdBase: '',
    prismOsPower: '',
    prismOsBase: '',
    lensType: 'SV_Glasses',
    lensTypeNote: '',
    instructions: '',
    contactBcOd: '',
    contactBcOs: '',
    contactDiaOd: '',
    contactDiaOs: '',
    contactBrand: '',
    contactWear: '',
  }
}

function numberToInput(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value)
}

export function parseNumberInput(value: string): number | null {
  const raw = value.trim().replace(',', '.')
  if (raw === '') return null
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? parsed : null
}

function eyeToForm(eye: RefractionEye | null | undefined): EyeForm {
  return {
    sph: numberToInput(eye?.sph),
    cyl: numberToInput(eye?.cyl),
    axis: numberToInput(eye?.axis),
  }
}

function formToEye(eye: EyeForm): RefractionEye {
  return normalizeRefractionEye({
    sph: parseNumberInput(eye.sph),
    cyl: parseNumberInput(eye.cyl),
    axis: parseNumberInput(eye.axis),
  })
}

export function refractionFormFromRecord(rx: Refraction): RefractionForm {
  const base = emptyRefractionForm()
  return {
    ...base,
    oldOd: eyeToForm(rx.oldRx?.od),
    oldOs: eyeToForm(rx.oldRx?.os),
    oldAddOd: numberToInput(rx.oldRx?.addOd),
    oldAddOs: numberToInput(rx.oldRx?.addOs),
    oldPd: numberToInput(rx.oldRx?.pd),
    oldPdNear: numberToInput(rx.oldRx?.pdNear),
    oldVaOd: rx.oldRx?.vaOd ?? '',
    oldVaOs: rx.oldRx?.vaOs ?? '',
    oldNote: rx.oldRx?.note ?? '',
    oldPrismOdPower: numberToInput(rx.oldRx?.prism?.od?.power),
    oldPrismOdBase: rx.oldRx?.prism?.od?.base ?? '',
    oldPrismOsPower: numberToInput(rx.oldRx?.prism?.os?.power),
    oldPrismOsBase: rx.oldRx?.prism?.os?.base ?? '',
    objMethod: rx.objective?.method ?? '',
    objCycloplegicAgent: rx.objective?.cycloplegicAgent ?? '',
    objOd: eyeToForm(rx.objective?.od),
    objOs: eyeToForm(rx.objective?.os),
    subjOd: eyeToForm(rx.subjective?.od),
    subjOs: eyeToForm(rx.subjective?.os),
    subjVaOd: rx.subjective?.vaOd ?? '',
    subjVaOs: rx.subjective?.vaOs ?? '',
    trialNote: rx.subjective?.trialNote ?? '',
    finalOd: eyeToForm(rx.finalRx?.od),
    finalOs: eyeToForm(rx.finalRx?.os),
    finalAddOd: numberToInput(rx.finalRx?.addOd),
    finalAddOs: numberToInput(rx.finalRx?.addOs),
    finalPdFar: numberToInput(rx.finalRx?.pdFar),
    finalPdNear: numberToInput(rx.finalRx?.pdNear),
    finalVaOd: rx.finalRx?.vaOd ?? '',
    finalVaOs: rx.finalRx?.vaOs ?? '',
    prismOdPower: numberToInput(rx.finalRx?.prism?.od?.power),
    prismOdBase: rx.finalRx?.prism?.od?.base ?? '',
    prismOsPower: numberToInput(rx.finalRx?.prism?.os?.power),
    prismOsBase: rx.finalRx?.prism?.os?.base ?? '',
    // Tuyệt đối không fallback SV_Glasses: doc migrate lensType null → ''.
    lensType: rx.lensType ?? '',
    lensTypeNote: rx.lensTypeNote ?? '',
    instructions: rx.instructions ?? '',
    contactBcOd: numberToInput(rx.contactLensSpec?.bcOd),
    contactBcOs: numberToInput(rx.contactLensSpec?.bcOs),
    contactDiaOd: numberToInput(rx.contactLensSpec?.diaOd),
    contactDiaOs: numberToInput(rx.contactLensSpec?.diaOs),
    contactBrand: rx.contactLensSpec?.brand ?? '',
    contactWear: rx.contactLensSpec?.wearSchedule ?? '',
  }
}

function objectiveFromForm(form: RefractionForm): ObjectiveRefraction | null {
  const od = formToEye(form.objOd)
  const os = formToEye(form.objOs)
  const hasData =
    od.sph !== null ||
    od.cyl !== null ||
    od.axis !== null ||
    os.sph !== null ||
    os.cyl !== null ||
    os.axis !== null
  if (!hasData && form.objMethod === '') return null
  return {
    method: form.objMethod === '' ? 'other' : form.objMethod,
    cycloplegicAgent:
      form.objMethod === 'cycloplegic'
        ? form.objCycloplegicAgent.trim()
        : null,
    od,
    os,
  }
}

function subjectiveFromForm(form: RefractionForm): SubjectiveRefraction | null {
  const od = formToEye(form.subjOd)
  const os = formToEye(form.subjOs)
  const hasData =
    od.sph !== null ||
    od.cyl !== null ||
    od.axis !== null ||
    os.sph !== null ||
    os.cyl !== null ||
    os.axis !== null ||
    form.subjVaOd.trim() !== '' ||
    form.subjVaOs.trim() !== '' ||
    form.trialNote.trim() !== ''
  if (!hasData) return null
  return {
    od,
    os,
    vaOd: form.subjVaOd.trim(),
    vaOs: form.subjVaOs.trim(),
    trialNote: form.trialNote.trim(),
  }
}

function contactLensFromForm(form: RefractionForm): ContactLensSpec | null {
  const spec: ContactLensSpec = {
    bcOd: parseNumberInput(form.contactBcOd),
    bcOs: parseNumberInput(form.contactBcOs),
    diaOd: parseNumberInput(form.contactDiaOd),
    diaOs: parseNumberInput(form.contactDiaOs),
    brand: form.contactBrand.trim(),
    wearSchedule: form.contactWear.trim(),
  }
  const hasData =
    spec.bcOd !== null ||
    spec.bcOs !== null ||
    spec.diaOd !== null ||
    spec.diaOs !== null ||
    spec.brand !== '' ||
    spec.wearSchedule !== ''
  return hasData ? spec : null
}

function prismEyeFromForm(
  power: string,
  base: PrismBase | '',
): PrismSpec | null {
  const parsed = parseNumberInput(power)
  if (parsed === null || base === '') return null
  return { power: parsed, base }
}

function prismFromForm(form: RefractionForm): PrismPair | null {
  if (!lensFieldVisibility(form.lensType).prism) return null
  const od = prismEyeFromForm(form.prismOdPower, form.prismOdBase)
  const os = prismEyeFromForm(form.prismOsPower, form.prismOsBase)
  if (od === null && os === null) return null
  return { od, os }
}

/** Lăng kính kính cũ — độc lập loại tròng hiện tại, bỏ trống cả hai = null. */
function oldPrismFromForm(form: RefractionForm): PrismPair | null {
  const od = prismEyeFromForm(form.oldPrismOdPower, form.oldPrismOdBase)
  const os = prismEyeFromForm(form.oldPrismOsPower, form.oldPrismOsBase)
  if (od === null && os === null) return null
  return { od, os }
}

function eyeFormHasData(eye: EyeForm): boolean {
  return eye.sph.trim() !== '' || eye.cyl.trim() !== '' || eye.axis.trim() !== ''
}

/** Chỉ Final Rx thật — quyết định tờ Đơn kính, finalRx trên Portal, TTL 90 ngày. */
export function hasFinalRxFormData(form: RefractionForm): boolean {
  return (
    eyeFormHasData(form.finalOd) ||
    eyeFormHasData(form.finalOs) ||
    form.finalAddOd.trim() !== '' ||
    form.finalAddOs.trim() !== '' ||
    form.finalPdFar.trim() !== '' ||
    form.finalPdNear.trim() !== '' ||
    form.finalVaOd.trim() !== '' ||
    form.finalVaOs.trim() !== '' ||
    form.prismOdPower.trim() !== '' ||
    form.prismOsPower.trim() !== ''
  )
}

/** Cả 4 tầng — Old Rx / Objective / Subjective luôn đi cùng Bệnh án A4 & Portal. */
export function hasAnyRefractionFormData(form: RefractionForm): boolean {
  return (
    hasFinalRxFormData(form) ||
    eyeFormHasData(form.oldOd) ||
    eyeFormHasData(form.oldOs) ||
    form.oldAddOd.trim() !== '' ||
    form.oldAddOs.trim() !== '' ||
    form.oldPd.trim() !== '' ||
    form.oldPdNear.trim() !== '' ||
    form.oldVaOd.trim() !== '' ||
    form.oldVaOs.trim() !== '' ||
    form.oldNote.trim() !== '' ||
    form.oldPrismOdPower.trim() !== '' ||
    form.oldPrismOsPower.trim() !== '' ||
    form.objMethod !== '' ||
    eyeFormHasData(form.objOd) ||
    eyeFormHasData(form.objOs) ||
    form.objCycloplegicAgent.trim() !== '' ||
    eyeFormHasData(form.subjOd) ||
    eyeFormHasData(form.subjOs) ||
    form.subjVaOd.trim() !== '' ||
    form.subjVaOs.trim() !== '' ||
    form.trialNote.trim() !== ''
  )
}

/** Trạng thái nạp form: ca migrate luôn version 0 để Lưu tạo doc chuẩn. */
export function refractionViewState(rx: Refraction): {
  isMigratedView: boolean
  version: number
  layers: RefractionLayerPresence | null
} {
  const migrated = rx as MigratedRefractionView
  const isMigratedView = migrated.isMigratedView === true
  return {
    isMigratedView,
    version: isMigratedView ? 0 : (rx.version ?? 1),
    layers: isMigratedView ? (migrated.presentLayers ?? null) : null,
  }
}

/** Ghi chú mềm khi mở ca migrate: nêu rõ tầng nào đã import, tầng nào trống. */
export function migratedLayersNote(layers: RefractionLayerPresence): string {
  const names: string[] = []
  if (layers.old) names.push('Old Rx')
  if (layers.objective) names.push('Objective')
  if (layers.subjective) names.push('Thử kính chủ quan')
  if (layers.final) names.push('Final Rx')
  if (names.length === 0) {
    return 'Dữ liệu cũ đã import nhưng chưa có tầng nào chứa dữ liệu.'
  }
  const suffix = names.length < 4 ? ' — các tầng còn lại để trống' : ''
  return `Dữ liệu cũ đã import: chỉ có ${names.join(', ')}${suffix}.`
}

export function refractionSaveInputFromForm(
  form: RefractionForm,
  patientId: string,
  visitDate: string,
): RefractionDraftInput {
  const oldRx: OldRefraction = {
    od: formToEye(form.oldOd),
    os: formToEye(form.oldOs),
    addOd: parseNumberInput(form.oldAddOd),
    addOs: parseNumberInput(form.oldAddOs),
    pd: parseNumberInput(form.oldPd),
    pdNear: parseNumberInput(form.oldPdNear),
    prism: oldPrismFromForm(form),
    vaOd: form.oldVaOd.trim(),
    vaOs: form.oldVaOs.trim(),
    note: form.oldNote.trim(),
  }
  const finalRx: FinalRefraction = {
    od: formToEye(form.finalOd),
    os: formToEye(form.finalOs),
    addOd: parseNumberInput(form.finalAddOd),
    addOs: parseNumberInput(form.finalAddOs),
    pdFar: parseNumberInput(form.finalPdFar),
    pdNear: parseNumberInput(form.finalPdNear),
    vaOd: form.finalVaOd.trim(),
    vaOs: form.finalVaOs.trim(),
    prism: prismFromForm(form),
  }
  return {
    patientId,
    visitDate,
    oldRx,
    objective: objectiveFromForm(form),
    subjective: subjectiveFromForm(form),
    finalRx,
    lensType: form.lensType,
    lensTypeNote: form.lensTypeNote.trim(),
    contactLensSpec: contactLensFromForm(form),
    instructions: form.instructions,
  }
}

export function refractionValidationInputFromForm(
  form: RefractionForm,
  input: RefractionDraftInput,
): RefractionValidationInput {
  return {
    oldRx: {
      od: input.oldRx.od,
      os: input.oldRx.os,
      addOd: input.oldRx.addOd,
      addOs: input.oldRx.addOs,
      pd: input.oldRx.pd,
      pdNear: parseNumberInput(form.oldPdNear),
      vaOd: input.oldRx.vaOd,
      vaOs: input.oldRx.vaOs,
      note: input.oldRx.note,
    },
    objective: input.objective
      ? { od: input.objective.od, os: input.objective.os, method: input.objective.method }
      : null,
    subjective: input.subjective
      ? {
          od: input.subjective.od,
          os: input.subjective.os,
          vaOd: input.subjective.vaOd,
          vaOs: input.subjective.vaOs,
          trialNote: input.subjective.trialNote,
        }
      : null,
    finalRx: {
      od: input.finalRx.od,
      os: input.finalRx.os,
      addOd: input.finalRx.addOd,
      addOs: input.finalRx.addOs,
      pdFar: input.finalRx.pdFar,
      pdNear: input.finalRx.pdNear,
      vaOd: input.finalRx.vaOd,
      vaOs: input.finalRx.vaOs,
      prism: {
        od: {
          power: parseNumberInput(form.prismOdPower),
          base: form.prismOdBase,
        },
        os: {
          power: parseNumberInput(form.prismOsPower),
          base: form.prismOsBase,
        },
      },
    },
    lensType: form.lensType,
    instructions: form.instructions,
  }
}
