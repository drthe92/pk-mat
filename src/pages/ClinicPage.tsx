import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { Combobox } from '../components/Combobox'
import { KbdHint } from '../components/KbdHint'
import { MedicineCatalogDialog } from '../components/MedicineCatalogDialog'
import { useToast } from '../components/toast-context'
import {
  diagnosesForPatch,
  editDiagnosisCode,
  editDiagnosisName,
  selectIcd10Diagnosis,
} from '../core/diagnoses/diagnosisDraft'
import {
  diagnosisWarnings,
  isIcd10Ready,
  loadIcd10Index,
  prefetchIcd10,
  searchIcd10,
  type Icd10Suggestion,
} from '../core/search/icd10Search'
import {
  medicineOptionLines,
  searchMedicines,
} from '../core/search/medicineSearch'
import {
  applyMedicineSelection,
  applyTypedMedicineName,
  isOutsideCatalog,
} from '../core/prescriptions/medicineDefaults'
import { useShortcutModal, useShortcuts } from '../core/shortcuts'
import {
  VISIT_BLOCK_LABELS,
  formatVisitSavedMessage,
  visitSavePlan,
  type VisitBlock,
  type VisitDirtyState,
} from '../core/shortcuts/visit'
import {
  ClinicError,
  createEncounter,
  createPatient,
  createShareToken,
  findPatientsByPhone,
  getClinicInfo,
  getEncounter,
  getLatestVisitDate,
  getOldRx,
  getPatient,
  getPrescription,
  getRefraction,
  listEncounterShareTokens,
  listMedicines,
  listRxHistory,
  revokeToken,
  saveEncounter,
  savePrescription,
  saveRefraction,
  updatePatientAdmin,
  type EncounterPatch,
  type EncounterWithId,
  type MedicineWithId,
  type PatientWithId,
  type RefractionSaveInput,
  type ShareTokenWithId,
} from '../core/repositories'
import { buildSharePayload as buildSharePayloadRecord } from '../core/lookup/sharePayload'
import {
  ADD_MIN,
  ageInMonths,
  isGuardianRequired,
  isValidWeightKg,
  LENS_TYPES,
  LENS_TYPE_LABELS,
  lensFieldVisibility,
  mergeBcvaFromFinalRx,
  normalizePhone,
  normalizeRefractionEye,
  PRISM_BASES,
  PRISM_MIN,
  PRISM_WARN,
  refractionWarnings,
  removePrescriptionLine,
  validateEncounterVitals,
  validatePatientDraft,
  validatePrescriptionLine,
  validatePrescriptionWeight,
  validateRefraction,
  type PatientDraft,
  type PatientDraftErrors,
  type RefractionValidationInput,
} from '../core/validators'
import {
  buildLookupUrl,
  formatPrintDate,
  formatTokenExpiryCountdown,
  printGlassesRx,
  printMedicalRecord,
  printPrescription,
  printSections,
  type GlassesRxPrintData,
  type MedicalRecordPrintData,
  type PrescriptionPrintData,
  type PrintPatient,
  type PrintSection,
} from '../core/printEngine'
import { currentUserIsStaff } from '../core/auth/staffClaim'
import {
  formFromOldFinalRx,
  type OldRxFormFields,
} from '../core/refraction/oldRxForm'
import {
  formatLastVisitLabel,
  historyRowsForDrawer,
} from '../core/refraction/history'
import type {
  ClinicInfo,
  ContactLensSpec,
  Diagnosis,
  EncounterExam,
  EncounterStatus,
  Eye,
  EyeFindings,
  FinalRefraction,
  Gender,
  Guardian,
  IntraocularPressure,
  LensType,
  ObjectiveRefraction,
  OldRefraction,
  PrescriptionItem,
  PrescriptionRoute,
  PrismBase,
  PrismPair,
  PrismSpec,
  Refraction,
  RefractionEye,
  ShareTokenHistoryItem,
  ShareTokenPayload,
  SubjectiveRefraction,
  VisualAcuity,
} from '../types/firestore'

const FIELD_CLASS =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-50 disabled:text-slate-400'

const EXAM_FIELDS: Array<{ key: keyof EyeFindings; label: string }> = [
  { key: 'eyelidLacrimal', label: 'Mi mắt & Lệ bộ' },
  { key: 'conjunctiva', label: 'Kết mạc' },
  { key: 'cornea', label: 'Giác mạc' },
  { key: 'anteriorChamber', label: 'Tiền phòng' },
  { key: 'irisPupil', label: 'Mống mắt & Đồng tử' },
  { key: 'lens', label: 'Thể thủy tinh' },
  { key: 'vitreous', label: 'Dịch kính' },
  { key: 'fundus', label: 'Đáy mắt' },
  { key: 'motilityOrbit', label: 'Vận nhãn & Hốc mắt' },
]

const EYE_OPTIONS: Array<{ value: Eye; label: string }> = [
  { value: 'OD', label: 'Mắt phải (OD)' },
  { value: 'OS', label: 'Mắt trái (OS)' },
  { value: 'OU', label: 'Hai mắt (OU)' },
]

const RX_ROUTE_OPTIONS: Array<{ value: PrescriptionRoute; label: string }> = [
  { value: 'OD', label: 'Mắt phải (OD)' },
  { value: 'OS', label: 'Mắt trái (OS)' },
  { value: 'OU', label: 'Hai mắt (OU)' },
  { value: 'PO', label: 'Uống (PO)' },
  { value: 'OTHER', label: 'Khác' },
]

const VA_SUGGESTIONS = [
  '10/10',
  '12/10',
  '8/10',
  '5/10',
  '1/10',
  'ĐNT 0,5m',
  'ĐNT 2m',
  'BBT',
  'AS (+)',
  'AS (-)',
  'CF',
  'HM',
  'LP',
  'NLP',
  'KHT',
]

const IOP_METHODS = ['NCT', 'Goldmann', 'iCare', 'Schiotz', 'Palpation']

function newLineId(): string {
  return crypto.randomUUID().slice(0, 8)
}

function emptyFindings(): EyeFindings {
  return {
    eyelidLacrimal: '',
    conjunctiva: '',
    cornea: '',
    anteriorChamber: '',
    irisPupil: '',
    lens: '',
    vitreous: '',
    fundus: '',
    motilityOrbit: '',
  }
}

function emptyVa(): VisualAcuity {
  return {
    ucOd: '',
    ucOs: '',
    ccOd: '',
    ccOs: '',
    phOd: '',
    phOs: '',
    bcOd: '',
    bcOs: '',
    bcVaSource: { od: 'finalRx', os: 'finalRx' },
  }
}

/* ------------------------------------------------------------------ */
/* Khúc xạ — form 3 tầng (Old / Objective / Final)                     */
/* ------------------------------------------------------------------ */

interface EyeForm {
  sph: string
  cyl: string
  axis: string
}

interface RefractionForm extends OldRxFormFields {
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
  lensType: LensType
  lensTypeNote: string
  instructions: string
  contactBcOd: string
  contactBcOs: string
  contactDiaOd: string
  contactDiaOs: string
  contactBrand: string
  contactWear: string
}

function emptyEyeForm(): EyeForm {
  return { sph: '', cyl: '', axis: '' }
}

function emptyRefractionForm(): RefractionForm {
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

function parseNumberInput(value: string): number | null {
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

function refractionFormFromRecord(rx: Refraction): RefractionForm {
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
    lensType: rx.lensType ?? 'SV_Glasses',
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

function hasRefractionFormData(form: RefractionForm): boolean {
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
    form.prismOsPower.trim() !== '' ||
    eyeFormHasData(form.subjOd) ||
    eyeFormHasData(form.subjOs) ||
    form.subjVaOd.trim() !== '' ||
    form.subjVaOs.trim() !== '' ||
    form.trialNote.trim() !== ''
  )
}

function refractionSaveInputFromForm(
  form: RefractionForm,
  patientId: string,
  visitDate: string,
): RefractionSaveInput {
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

function refractionValidationInputFromForm(
  form: RefractionForm,
  input: RefractionSaveInput,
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

interface EyeInputsProps {
  od: EyeForm
  os: EyeForm
  onChange: (eye: 'od' | 'os', field: keyof EyeForm, value: string) => void
  /** Tiền tố id cho ô SPH (dùng để focus bằng phím tắt). */
  idPrefix?: string
}

function EyeInputs({ od, os, onChange, idPrefix }: EyeInputsProps) {
  const rows: Array<{ eye: 'od' | 'os'; label: string; value: EyeForm }> = [
    { eye: 'od', label: 'OD (phải)', value: od },
    { eye: 'os', label: 'OS (trái)', value: os },
  ]
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <div
          key={row.eye}
          className="grid grid-cols-[4.5rem_1fr_1fr_1fr] items-center gap-2"
        >
          <span className="text-xs font-medium text-slate-600">{row.label}</span>
          <input
            aria-label={`SPH ${row.label}`}
            id={idPrefix ? `${idPrefix}-${row.eye}-sph` : undefined}
            type="number"
            step="0.25"
            min={-30}
            max={30}
            placeholder="SPH"
            value={row.value.sph}
            onChange={(event) =>
              onChange(row.eye, 'sph', event.target.value)
            }
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
          <input
            aria-label={`CYL ${row.label}`}
            type="number"
            step="0.25"
            min={-12}
            max={12}
            placeholder="CYL"
            value={row.value.cyl}
            onChange={(event) =>
              onChange(row.eye, 'cyl', event.target.value)
            }
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
          <input
            aria-label={`AXIS ${row.label}`}
            type="number"
            step="1"
            min={0}
            max={180}
            placeholder="AXIS"
            value={row.value.axis}
            onChange={(event) =>
              onChange(row.eye, 'axis', event.target.value)
            }
            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
          />
        </div>
      ))}
    </div>
  )
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ClinicError ? error.message : fallback
}

function formatAge(dob: string): string {
  const months = ageInMonths(dob)
  if (months === null) return ''
  if (months < 72) return `${months} tháng`
  return `${Math.floor(months / 12)} tuổi`
}

function formatClockTime(date: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

interface SaveResult {
  ok: boolean
  error?: string
}

interface RefractionPersistResult {
  input: RefractionSaveInput | null
  error?: string
}

interface OldRxLoadResult {
  ok: boolean
  message: string
}

interface ShareLinkResult {
  ok: boolean
  message: string
}

/** Mở cửa sổ in đồng bộ ngay lúc nhấn phím để tránh popup blocker. */
function preOpenPrintWindow(): Window | null {
  if (typeof window === 'undefined') return null
  const win = window.open('', '_blank', 'width=920,height=1200')
  if (!win) return null
  try {
    win.document.open()
    win.document.write(
      '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Đang chuẩn bị in…</title></head>' +
        '<body style="font-family:system-ui,sans-serif;padding:24px;color:#334155">' +
        'Đang tạo mã QR &amp; chuẩn bị bản in…</body></html>',
    )
    win.document.close()
  } catch {
    // Không ghi được placeholder thì vẫn dùng cửa sổ này khi in.
  }
  return win
}

function closePrintWindow(win?: Window | null): void {
  if (win && !win.closed) win.close()
}

const COMBO_SAVE = { code: 'KeyS', ctrl: true } as const
const COMBO_COMPLETE = { code: 'Enter', ctrl: true } as const
const COMBO_PRINT_ALL = { code: 'KeyP', ctrl: true } as const
const COMBO_PRINT_RECORD = { code: 'KeyI', alt: true } as const
const COMBO_PRINT_GLASSES = { code: 'KeyK', alt: true } as const
const COMBO_PRINT_RX = { code: 'KeyP', alt: true } as const
const COMBO_QR = { code: 'KeyQ', alt: true } as const
const COMBO_NORMAL_ALL = { code: 'KeyB', alt: true } as const
const COMBO_COPY_OD = { code: 'KeyO', alt: true } as const
const COMBO_UNDO = { code: 'KeyU', alt: true } as const
const COMBO_ADD_DIAGNOSIS = { code: 'KeyG', alt: true } as const
const COMBO_ADD_MEDICATION = { code: 'KeyM', alt: true } as const
const COMBO_OLD_RX = { code: 'KeyT', alt: true } as const
const COMBO_HISTORY = { code: 'KeyH', alt: true } as const

const COMBO_RECEPTION_FOCUS_PHONE = { code: 'F2' } as const
const COMBO_RECEPTION_NEW_PATIENT = { code: 'KeyN', alt: true } as const
const COMBO_RECEPTION_SUBMIT = { code: 'Enter', ctrl: true } as const

function prismText(power: string, base: PrismBase | ''): string {
  const parsed = parseNumberInput(power)
  if (parsed === null || base === '') return '—'
  return `${parsed.toFixed(2)}Δ ${base}`
}

function signedDp(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return value > 0 ? `+${value.toFixed(2)}` : value.toFixed(2)
}

function shortEyeRx(eye: RefractionEye | null | undefined): string {
  if (!eye) return '—'
  const axis =
    eye.axis === null || eye.axis === undefined
      ? '—'
      : `${Math.round(eye.axis)}°`
  return `S ${signedDp(eye.sph)} · C ${signedDp(eye.cyl)} · A ${axis}`
}

function statusLabel(status: EncounterStatus): string {
  switch (status) {
    case 'in_progress':
      return 'Đang khám'
    case 'completed':
      return 'Đã hoàn tất'
    case 'cancelled':
      return 'Đã hủy'
    default:
      return status
  }
}

function statusClass(status: EncounterStatus): string {
  switch (status) {
    case 'in_progress':
      return 'bg-teal-50 text-teal-700'
    case 'completed':
      return 'bg-emerald-50 text-emerald-700'
    case 'cancelled':
      return 'bg-slate-100 text-slate-500'
    default:
      return 'bg-slate-100 text-slate-600'
  }
}

/* ------------------------------------------------------------------ */
/* Tiếp nhận (route /clinic/new)                                      */
/* ------------------------------------------------------------------ */

interface NewPatientForm {
  fullName: string
  dob: string
  gender: Gender | ''
  phone: string
  address: string
  guardianName: string
  guardianRelation: string
  guardianPhone: string
  guardianNationalId: string
}

function buildGuardian(form: NewPatientForm): Guardian | null {
  const name = form.guardianName.trim()
  const relation = form.guardianRelation.trim()
  const phone = normalizePhone(form.guardianPhone)
  const nationalId = form.guardianNationalId.trim()
  if (name === '' && relation === '' && phone === '' && nationalId === '') {
    return null
  }
  return { name, relation, phone, nationalId: nationalId || null }
}

interface ReceptionProps {
  appointmentId: string | null
  initialPhone: string
  initialName: string
}

function ReceptionView({
  appointmentId,
  initialPhone,
  initialName,
}: ReceptionProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { showToast } = useToast()
  const newPatientFormRef = useRef<HTMLFormElement>(null)
  const [newPatientFocusTick, setNewPatientFocusTick] = useState(0)
  const [phone, setPhone] = useState(initialPhone)
  const [results, setResults] = useState<PatientWithId[] | null>(null)
  const [lastVisits, setLastVisits] = useState<Record<string, string | null>>({})
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<PatientDraftErrors>({})
  const [showNew, setShowNew] = useState(initialPhone === '' && initialName === '')
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [form, setForm] = useState<NewPatientForm>({
    fullName: initialName,
    dob: '',
    gender: '',
    phone: initialPhone,
    address: '',
    guardianName: '',
    guardianRelation: '',
    guardianPhone: '',
    guardianNationalId: '',
  })

  const guardianRequired =
    form.dob.trim() !== '' && isGuardianRequired(form.dob)

  useEffect(() => {
    function goOnline() {
      setOnline(true)
    }
    function goOffline() {
      setOnline(false)
    }
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  // F2 từ Dashboard chuyển sang đây kèm state focusSearchPhone.
  useEffect(() => {
    const state = location.state as { focusSearchPhone?: boolean } | null
    if (!state?.focusSearchPhone) return
    const input = document.getElementById('search-phone')
    if (!(input instanceof HTMLInputElement)) return
    input.focus()
    input.select()
  }, [location.state])

  // Alt+N mở form BN mới: focus ô Họ tên sau khi form đã render.
  useEffect(() => {
    if (newPatientFocusTick === 0) return
    const input = document.getElementById('new-full-name')
    if (input instanceof HTMLInputElement) input.focus()
  }, [newPatientFocusTick])

  function openNewPatientForm() {
    setShowNew(true)
    setResults(null)
    setForm((current) => ({ ...current, phone }))
    setNewPatientFocusTick((tick) => tick + 1)
  }

  function updateForm<K extends keyof NewPatientForm>(
    key: K,
    value: NewPatientForm[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }))
    setFieldErrors((current) => ({ ...current, [key]: undefined }))
  }

  async function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSearching(true)
    setSearchError(null)
    try {
      const found = await findPatientsByPhone(phone)
      setResults(found)
      const visits = await Promise.all(
        found.map(async (item) => {
          try {
            return { id: item.id, date: await getLatestVisitDate(item.id) }
          } catch {
            return { id: item.id, date: undefined as string | null | undefined }
          }
        }),
      )
      const map: Record<string, string | null> = {}
      for (const visit of visits) {
        if (visit.date !== undefined) map[visit.id] = visit.date
      }
      setLastVisits(map)
      if (found.length === 0) {
        setShowNew(true)
        setForm((current) => ({ ...current, phone }))
      }
    } catch (error) {
      setSearchError(
        errorMessage(error, 'Không tìm được bệnh nhân theo SĐT này.'),
      )
    } finally {
      setSearching(false)
    }
  }

  async function startEncounter(patient: PatientWithId) {
    setCreating(true)
    setCreateError(null)
    try {
      const encounter = await createEncounter({
        patient,
        appointmentId,
      })
      navigate(`/clinic/${encounter.id}`)
    } catch (error) {
      setCreateError(errorMessage(error, 'Không tạo được lượt khám.'))
    } finally {
      setCreating(false)
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setCreateError(null)

    const guardian = buildGuardian(form)
    const draft: PatientDraft = {
      fullName: form.fullName,
      dob: form.dob,
      gender: form.gender,
      phone: normalizePhone(form.phone),
      guardian,
    }
    const errors = validatePatientDraft(draft)
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setCreating(true)
    try {
      const patient = await createPatient({
        ...draft,
        gender: draft.gender as Gender,
        guardian,
        address: form.address.trim() || null,
      })
      await startEncounter(patient)
    } catch (error) {
      if (error instanceof ClinicError && error.fieldErrors) {
        setFieldErrors(error.fieldErrors)
      }
      setCreateError(errorMessage(error, 'Không tạo được hồ sơ bệnh nhân.'))
    } finally {
      setCreating(false)
    }
  }

  useShortcuts('reception', {
    'reception.focusPhone': () => {
      const input = document.getElementById('search-phone')
      if (!(input instanceof HTMLInputElement)) return
      input.focus()
      input.select()
    },
    'reception.newPatient': () => {
      openNewPatientForm()
      showToast('Đã mở form bệnh nhân mới.', 'info')
    },
    'reception.submit': () => {
      if (!showNew || creating || !online) return
      newPatientFormRef.current?.requestSubmit()
    },
  })

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Tiếp nhận
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Tiếp nhận bệnh nhân
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tìm theo SĐT để chọn đúng thành viên trong gia đình, hoặc tạo hồ sơ
            mới. Cần kết nối mạng để tiếp nhận và lưu hồ sơ.
          </p>
        </div>
        <Link
          to="/clinic"
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          ← Hàng đợi
        </Link>
      </div>

      {!online && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại. Nút tiếp
          nhận đang bị khóa.
        </div>
      )}

      {appointmentId && (
        <div className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
          Đang tiếp nhận từ lịch hẹn{' '}
          <span className="font-mono text-xs">{appointmentId}</span>. Sau khi tạo
          lượt khám, lịch hẹn sẽ chuyển sang <strong>checked_in</strong>.
        </div>
      )}

      <form
        onSubmit={handleSearch}
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <label
          htmlFor="search-phone"
          className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800"
        >
          Tìm theo số điện thoại
          <KbdHint combo={COMBO_RECEPTION_FOCUS_PHONE} />
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id="search-phone"
            type="tel"
            inputMode="numeric"
            value={phone}
            maxLength={15}
            aria-keyshortcuts="F2"
            title="Tìm theo SĐT (F2)"
            onChange={(event) => setPhone(event.target.value)}
            placeholder="0912345678"
            className={`${FIELD_CLASS} sm:max-w-xs`}
          />
          <button
            type="submit"
            disabled={searching}
            className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {searching ? 'Đang tìm…' : 'Tìm'}
          </button>
          <button
            type="button"
            onClick={openNewPatientForm}
            title="Mở form bệnh nhân mới (Alt+N)"
            aria-keyshortcuts="Alt+N"
            className="inline-flex items-center gap-2 rounded-lg border border-teal-300 bg-white px-4 py-2 text-sm font-medium text-teal-800 transition hover:bg-teal-50"
          >
            + Bệnh nhân mới
            <KbdHint combo={COMBO_RECEPTION_NEW_PATIENT} />
          </button>
        </div>
        {searchError && (
          <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {searchError}
          </p>
        )}
      </form>

      {results && results.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 className="text-base font-semibold text-slate-900">
            {results.length} hồ sơ dùng chung SĐT {phone}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Chọn đúng người, không làm gãy modal như hệ cũ.
          </p>
          <ul className="mt-3 divide-y divide-slate-100">
            {results.map((patient) => (
              <li
                key={patient.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {patient.fullName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {patient.patientCode} · {formatAge(patient.dob)} ·{' '}
                    {patient.gender === 'M'
                      ? 'Nam'
                      : patient.gender === 'F'
                        ? 'Nữ'
                        : 'Khác'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Lần khám gần nhất:{' '}
                    {formatLastVisitLabel(
                      patient.id in lastVisits
                        ? lastVisits[patient.id]
                        : undefined,
                      formatPrintDate,
                    )}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={creating || !online}
                  onClick={() => void startEncounter(patient)}
                  className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:bg-slate-300"
                >
                  {creating ? 'Đang tạo…' : 'Chọn bệnh nhân này'}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showNew && (
        <form
          ref={newPatientFormRef}
          onSubmit={handleCreate}
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <h2 className="text-base font-semibold text-slate-900">
            Hồ sơ bệnh nhân mới
          </h2>

          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="new-full-name"
                className="text-sm font-medium text-slate-700"
              >
                Họ tên <span className="text-red-600">*</span>
              </label>
              <input
                id="new-full-name"
                value={form.fullName}
                maxLength={120}
                onChange={(event) =>
                  updateForm('fullName', event.target.value)
                }
                className={FIELD_CLASS}
              />
              {fieldErrors.fullName && (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.fullName}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="new-phone"
                className="text-sm font-medium text-slate-700"
              >
                Số điện thoại <span className="text-red-600">*</span>
              </label>
              <input
                id="new-phone"
                type="tel"
                inputMode="numeric"
                value={form.phone}
                maxLength={15}
                onChange={(event) => updateForm('phone', event.target.value)}
                className={FIELD_CLASS}
              />
              {fieldErrors.phone && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.phone}</p>
              )}
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="new-address"
                className="text-sm font-medium text-slate-700"
              >
                Địa chỉ
              </label>
              <input
                id="new-address"
                value={form.address}
                maxLength={200}
                onChange={(event) => updateForm('address', event.target.value)}
                className={FIELD_CLASS}
              />
            </div>

            <div>
              <label
                htmlFor="new-dob"
                className="text-sm font-medium text-slate-700"
              >
                Ngày sinh <span className="text-red-600">*</span>
              </label>
              <input
                id="new-dob"
                type="date"
                value={form.dob}
                onChange={(event) => updateForm('dob', event.target.value)}
                className={FIELD_CLASS}
              />
              {fieldErrors.dob && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.dob}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="new-gender"
                className="text-sm font-medium text-slate-700"
              >
                Giới tính <span className="text-red-600">*</span>
              </label>
              <select
                id="new-gender"
                value={form.gender}
                onChange={(event) =>
                  updateForm('gender', event.target.value as Gender | '')
                }
                className={FIELD_CLASS}
              >
                <option value="">— Chọn —</option>
                <option value="M">Nam</option>
                <option value="F">Nữ</option>
                <option value="O">Khác</option>
              </select>
              {fieldErrors.gender && (
                <p className="mt-1 text-xs text-red-600">
                  {fieldErrors.gender}
                </p>
              )}
            </div>
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">
                Người giám hộ{' '}
                {guardianRequired ? (
                  <span className="text-red-600">(bắt buộc &lt; 72 tháng)</span>
                ) : (
                  <span className="text-slate-500">(tùy chọn)</span>
                )}
              </p>
              {form.dob && (
                <span className="text-xs text-slate-500">
                  Tuổi: {formatAge(form.dob)}
                </span>
              )}
            </div>
            <div className="mt-2 grid gap-3 sm:grid-cols-4">
              <input
                aria-label="Tên người giám hộ"
                placeholder="Tên người giám hộ"
                value={form.guardianName}
                maxLength={120}
                onChange={(event) =>
                  updateForm('guardianName', event.target.value)
                }
                className={FIELD_CLASS}
              />
              <input
                aria-label="Quan hệ"
                placeholder="Quan hệ (Bố, Mẹ…)"
                value={form.guardianRelation}
                maxLength={60}
                onChange={(event) =>
                  updateForm('guardianRelation', event.target.value)
                }
                className={FIELD_CLASS}
              />
              <input
                aria-label="SĐT người giám hộ"
                type="tel"
                inputMode="numeric"
                placeholder="SĐT người giám hộ"
                value={form.guardianPhone}
                maxLength={15}
                onChange={(event) =>
                  updateForm('guardianPhone', event.target.value)
                }
                className={FIELD_CLASS}
              />
              <input
                aria-label="CCCD người giám hộ"
                inputMode="numeric"
                placeholder="CCCD (tùy chọn)"
                value={form.guardianNationalId}
                maxLength={12}
                onChange={(event) =>
                  updateForm('guardianNationalId', event.target.value)
                }
                className={FIELD_CLASS}
              />
            </div>
            {fieldErrors.guardian && (
              <p className="mt-1 text-xs text-red-600">
                {fieldErrors.guardian}
              </p>
            )}
          </div>

          {createError && (
            <p
              role="alert"
              className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
            >
              {createError}
            </p>
          )}

          <button
            type="submit"
            disabled={creating || !online}
            title="Tạo hồ sơ & tiếp nhận (Ctrl+S hoặc Ctrl+Enter)"
            aria-keyshortcuts="Control+S Control+Enter"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {creating ? 'Đang tiếp nhận…' : 'Tạo hồ sơ & tiếp nhận'}
            <KbdHint combo={COMBO_RECEPTION_SUBMIT} />
          </button>
        </form>
      )}
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Khám lâm sàng (route /clinic/:encounterId)                          */
/* ------------------------------------------------------------------ */

interface ExamForm {
  chiefComplaint: string
  hpi: string
  history: string
  va: VisualAcuity
  iopOd: string
  iopOs: string
  iopMethod: string
  exam: EncounterExam
  diagnoses: Diagnosis[]
  treatmentPlan: string
  internalDoctorNote: string
  weightKg: string
  followUpDate: string
  followUpNote: string
}

interface RxRow {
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

function formFromEncounter(encounter: EncounterWithId): ExamForm {
  return {
    chiefComplaint: encounter.chiefComplaint ?? '',
    hpi: encounter.hpi ?? '',
    history: encounter.history ?? '',
    va: { ...emptyVa(), ...(encounter.va ?? {}) },
    iopOd:
      encounter.iop?.od === null || encounter.iop?.od === undefined
        ? ''
        : String(encounter.iop.od),
    iopOs:
      encounter.iop?.os === null || encounter.iop?.os === undefined
        ? ''
        : String(encounter.iop.os),
    iopMethod: encounter.iop?.method || 'NCT',
    exam: {
      od: { ...emptyFindings(), ...(encounter.exam?.od ?? {}) },
      os: { ...emptyFindings(), ...(encounter.exam?.os ?? {}) },
      otherFindings: encounter.exam?.otherFindings ?? '',
    },
    diagnoses: Array.isArray(encounter.diagnoses)
      ? encounter.diagnoses.map((item) => ({ ...item }))
      : [],
    treatmentPlan: encounter.treatmentPlan ?? '',
    internalDoctorNote: encounter.internalDoctorNote ?? '',
    weightKg:
      encounter.weightKg === null || encounter.weightKg === undefined
        ? ''
        : String(encounter.weightKg),
    followUpDate: encounter.followUpDate ?? '',
    followUpNote: encounter.followUpNote ?? '',
  }
}

function rxRowFromItem(item: PrescriptionItem): RxRow {
  return {
    lineId: item.lineId || newLineId(),
    medicineId: item.medicineId ?? null,
    name: item.name,
    activeIngredient: item.activeIngredient,
    eye: item.eye,
    dosage: item.dosage,
    frequency: item.frequency,
    durationDays: item.durationDays > 0 ? String(item.durationDays) : '',
    quantity: item.quantity > 0 ? String(item.quantity) : '',
    unit: item.unit,
    instruction: item.instruction,
  }
}

function newRxRow(): RxRow {
  return {
    lineId: newLineId(),
    medicineId: null,
    name: '',
    activeIngredient: '',
    eye: 'OU',
    dosage: '',
    frequency: '',
    durationDays: '',
    quantity: '',
    unit: '',
    instruction: '',
  }
}

function VisitWorkspace({ encounterId }: { encounterId: string }) {
  const { showToast } = useToast()
  const [encounter, setEncounter] = useState<EncounterWithId | null>(null)
  const [patient, setPatient] = useState<PatientWithId | null>(null)
  const [form, setForm] = useState<ExamForm | null>(null)
  const versionRef = useRef(1)
  const [status, setStatus] = useState<EncounterStatus>('in_progress')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [saving, setSaving] = useState(false)
  const [smartSaving, setSmartSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [examUndo, setExamUndo] = useState<EncounterExam | null>(null)

  const [clinicalDirty, setClinicalDirty] = useState(false)
  const [refractionDirty, setRefractionDirty] = useState(false)
  const [prescriptionDirty, setPrescriptionDirty] = useState(false)

  const clinicalSectionRef = useRef<HTMLDivElement>(null)
  const examSectionRef = useRef<HTMLDivElement>(null)
  const refractionSectionRef = useRef<HTMLDivElement>(null)
  const prescriptionSectionRef = useRef<HTMLDivElement>(null)
  const adminSectionRef = useRef<HTMLDivElement>(null)

  const [historyOpen, setHistoryOpen] = useState(false)
  const [completeConfirmOpen, setCompleteConfirmOpen] = useState(false)
  const [diagnosisFocusTick, setDiagnosisFocusTick] = useState(0)
  const [rxFocusTick, setRxFocusTick] = useState(0)

  const [icd10Ready, setIcd10Ready] = useState(() => isIcd10Ready())
  const [medicines, setMedicines] = useState<MedicineWithId[]>([])
  const [medicinesError, setMedicinesError] = useState<string | null>(null)
  const [rxRows, setRxRows] = useState<RxRow[]>([])
  const [catalogLineId, setCatalogLineId] = useState<string | null>(null)
  const [generalAdvice, setGeneralAdvice] = useState('')
  const [rxSaving, setRxSaving] = useState(false)
  const [rxError, setRxError] = useState<string | null>(null)
  const [rxSavedAt, setRxSavedAt] = useState<string | null>(null)

  const [refraction, setRefraction] = useState<RefractionForm>(() =>
    emptyRefractionForm(),
  )
  const [refractionVersion, setRefractionVersion] = useState(0)
  const [refractionSaving, setRefractionSaving] = useState(false)
  const [refractionError, setRefractionError] = useState<string | null>(null)
  const [refractionSavedAt, setRefractionSavedAt] = useState<string | null>(
    null,
  )
  const [refractionConflict, setRefractionConflict] = useState(false)
  const [refractionMessage, setRefractionMessage] = useState<string | null>(
    null,
  )
  const [printingRx, setPrintingRx] = useState(false)
  const [printingRecord, setPrintingRecord] = useState(false)
  const [printingPrescription, setPrintingPrescription] = useState(false)
  const [printingAll, setPrintingAll] = useState(false)
  const [printInternalCopy, setPrintInternalCopy] = useState(false)
  const [printError, setPrintError] = useState<string | null>(null)
  const [prismOpen, setPrismOpen] = useState(false)
  const [oldRxOpen, setOldRxOpen] = useState(true)
  const [objectiveOpen, setObjectiveOpen] = useState(true)
  const [subjectiveOpen, setSubjectiveOpen] = useState(true)
  const [finalRxOpen, setFinalRxOpen] = useState(true)
  const [clinicInfo, setClinicInfo] = useState<ClinicInfo | null>(null)
  const [clinicInfoError, setClinicInfoError] = useState<string | null>(null)
  const [adminOpen, setAdminOpen] = useState(false)
  const [adminSaving, setAdminSaving] = useState(false)
  const [adminError, setAdminError] = useState<string | null>(null)
  const [adminMessage, setAdminMessage] = useState<string | null>(null)
  const [adminForm, setAdminForm] = useState({
    allergies: '',
    medicalHistory: '',
    nationalId: '',
    secondaryPhone: '',
    address: '',
  })
  const [staffClaim, setStaffClaim] = useState(false)
  const [tokenDays, setTokenDays] = useState<7 | 30 | 90>(30)
  const [shareLink, setShareLink] = useState<string | null>(null)
  const [shareExpiresAt, setShareExpiresAt] = useState<Date | null>(null)
  const [shareMessage, setShareMessage] = useState<string | null>(null)
  const [shareError, setShareError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [shareTokens, setShareTokens] = useState<ShareTokenWithId[]>([])
  const [revokingTokenId, setRevokingTokenId] = useState<string | null>(null)
  const [historyItems, setHistoryItems] = useState<ShareTokenHistoryItem[]>([])

  const adminDirty =
    patient !== null &&
    (adminForm.allergies !== (patient.allergies ?? '') ||
      adminForm.medicalHistory !== (patient.medicalHistory ?? '') ||
      adminForm.nationalId !== (patient.nationalId ?? '') ||
      adminForm.secondaryPhone !== (patient.secondaryPhone ?? '') ||
      adminForm.address !== (patient.address ?? ''))
  const visitDirtyState: VisitDirtyState = {
    admin: adminDirty,
    clinical: clinicalDirty,
    refraction: refractionDirty,
    prescription: prescriptionDirty,
  }
  const visitDirty =
    adminDirty || clinicalDirty || refractionDirty || prescriptionDirty
  const visitModalOpen = historyOpen || completeConfirmOpen

  function markClinicalDirty() {
    setClinicalDirty(true)
  }

  function clearClinicalDirty() {
    setClinicalDirty(false)
  }

  function markRefractionDirty() {
    setRefractionDirty(true)
  }

  function clearRefractionDirty() {
    setRefractionDirty(false)
  }

  function markPrescriptionDirty() {
    setPrescriptionDirty(true)
  }

  function clearPrescriptionDirty() {
    setPrescriptionDirty(false)
  }

  function blockElement(block: VisitBlock): HTMLElement | null {
    return document.querySelector<HTMLElement>(
      `[data-visit-block="${block}"]`,
    )
  }

  function scrollToBlock(block: VisitBlock) {
    const target = blockElement(block)
    if (!target) return
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    target.style.outline = '3px solid #14b8a6'
    target.style.outlineOffset = '2px'
    window.setTimeout(() => {
      target.style.outline = ''
      target.style.outlineOffset = ''
    }, 600)
  }

  function focusElement(id: string) {
    const element = document.getElementById(id)
    if (element instanceof HTMLElement) element.focus({ preventScroll: true })
  }

  function jumpToVisitBlock(
    block: 'clinical' | 'exam' | 'refraction' | 'prescription',
  ) {
    const target = document.querySelector<HTMLElement>(
      `[data-visit-block="${block}"]`,
    )
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      target.style.outline = '3px solid #14b8a6'
      target.style.outlineOffset = '2px'
      window.setTimeout(() => {
        target.style.outline = ''
        target.style.outlineOffset = ''
      }, 600)
    }
    if (block === 'clinical') {
      focusElement('chief-complaint')
    } else if (block === 'exam') {
      focusElement('exam-od-first')
    } else if (block === 'refraction') {
      const firstOpen = oldRxOpen
        ? 'old'
        : objectiveOpen
          ? 'objective'
          : subjectiveOpen
            ? 'subjective'
            : finalRxOpen
              ? 'final'
              : null
      focusElement(firstOpen ? `refraction-${firstOpen}-od-sph` : 'refraction-old-od-sph')
    } else {
      focusElement(rxRows.length > 0 ? 'rx-name-last' : 'rx-add-row')
    }
  }

  function jumpToClinicalBlock() {
    jumpToVisitBlock('clinical')
  }

  function jumpToExamBlock() {
    jumpToVisitBlock('exam')
  }

  function jumpToRefractionBlock() {
    jumpToVisitBlock('refraction')
  }

  function jumpToPrescriptionBlock() {
    jumpToVisitBlock('prescription')
  }

  function guardVisitShortcut(run: () => void): () => void {
    return () => {
      if (visitModalOpen || !form || !encounter) return
      run()
    }
  }

  function runPrintShortcut(run: (win: Window | null) => Promise<void>) {
    if (visitModalOpen) return
    if (printingAll || printingRecord || printingPrescription || printingRx) {
      showToast('Đang in, vui lòng chờ…', 'info')
      return
    }
    const win = preOpenPrintWindow()
    showToast('Đang tạo mã QR & mở cửa sổ in…', 'info')
    void run(win).catch(() => closePrintWindow(win))
  }

  useShortcutModal(visitModalOpen)

  // Các handler dưới đây chỉ chạy khi keydown (không chạy trong render);
  // ref chỉ được đọc bên trong handler/async, không phải lúc render.
  /* oxlint-disable react/refs */
  useShortcuts('visit', {
    'visit.save': guardVisitShortcut(() => {
      void handleSmartSave()
    }),
    'visit.complete': guardVisitShortcut(() => {
      if (status === 'completed' || status === 'cancelled') {
        showToast('Lượt khám đã kết thúc, không thể hoàn tất lại.', 'info')
        return
      }
      setCompleteConfirmOpen(true)
    }),
    'visit.printAll': guardVisitShortcut(() => {
      runPrintShortcut((win) => handlePrintAll(win))
    }),
    'visit.section1': guardVisitShortcut(jumpToClinicalBlock),
    'visit.section2': guardVisitShortcut(jumpToExamBlock),
    'visit.section3': guardVisitShortcut(jumpToRefractionBlock),
    'visit.section4': guardVisitShortcut(jumpToPrescriptionBlock),
    'visit.normalAll': guardVisitShortcut(() => {
      setAllExamNormal()
      showToast(
        'Đã đánh dấu tất cả bình thường. Nhấn Alt+U để hoàn tác.',
        'success',
      )
    }),
    'visit.copyOdToOs': guardVisitShortcut(() => {
      if (copyAllOdToOs()) {
        showToast('Đã chép OD → OS. Nhấn Alt+U để hoàn tác.', 'success')
      }
    }),
    'visit.undo': guardVisitShortcut(() => {
      if (!examUndo) {
        showToast('Không có thao tác khám nào để hoàn tác.', 'info')
        return
      }
      undoExamCopy()
      showToast('Đã hoàn tác thay đổi khám.', 'success')
    }),
    'visit.addDiagnosis': guardVisitShortcut(() => {
      addDiagnosis()
      setDiagnosisFocusTick((tick) => tick + 1)
      showToast('Đã thêm dòng chẩn đoán.', 'success')
    }),
    'visit.addMedication': guardVisitShortcut(() => {
      addRxRow()
      setRxFocusTick((tick) => tick + 1)
      showToast('Đã thêm dòng thuốc.', 'success')
    }),
    'visit.history': guardVisitShortcut(() => {
      if (historyItems.length === 0) {
        showToast('Chưa có lịch sử khám cũ.', 'info')
        return
      }
      setHistoryOpen(true)
    }),
    'visit.oldRx': guardVisitShortcut(() => {
      void handleLoadOldRx().then((result) => {
        showToast(result.message, result.ok ? 'success' : 'info')
      })
    }),
    'visit.toggleRefraction': guardVisitShortcut(() => {
      const allOpen = oldRxOpen && objectiveOpen && subjectiveOpen
      setOldRxOpen(!allOpen)
      setObjectiveOpen(!allOpen)
      setSubjectiveOpen(!allOpen)
      showToast(
        allOpen ? 'Đã thu gọn 3 tầng khúc xạ phụ.' : 'Đã mở 3 tầng khúc xạ phụ.',
        'info',
      )
    }),
    'visit.printRecord': guardVisitShortcut(() => {
      runPrintShortcut((win) => handlePrintMedicalRecord(win))
    }),
    'visit.printGlasses': guardVisitShortcut(() => {
      runPrintShortcut((win) => handlePrintRx(win))
    }),
    'visit.printRx': guardVisitShortcut(() => {
      runPrintShortcut((win) => handlePrintPrescription(win))
    }),
    'visit.qr': guardVisitShortcut(() => {
      void handleCopyShareLink().then((result) => {
        showToast(result.message, result.ok ? 'success' : 'error')
      })
    }),
  })
  /* oxlint-enable react/refs */

  useEffect(() => {
    if (!visitModalOpen) return
    function lockBackground(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopImmediatePropagation()
        setCompleteConfirmOpen(false)
        setHistoryOpen(false)
        return
      }
      const helpCombo =
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.code === 'Slash'
      if (helpCombo) return
      // Modal/drawer mở: chặn mọi phím nền, chỉ nhận Esc và Ctrl+/.
      event.preventDefault()
      event.stopImmediatePropagation()
    }
    window.addEventListener('keydown', lockBackground, true)
    return () => window.removeEventListener('keydown', lockBackground, true)
  }, [visitModalOpen])

  useEffect(() => {
    if (diagnosisFocusTick === 0) return
    const inputs = document.querySelectorAll<HTMLInputElement>(
      'input[aria-label^="Tên chẩn đoán"]',
    )
    const last = inputs[inputs.length - 1]
    if (last) {
      last.focus()
      last.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [diagnosisFocusTick])

  useEffect(() => {
    if (rxFocusTick === 0) return
    const inputs = document.querySelectorAll<HTMLInputElement>(
      'input[aria-label^="Tên thuốc"]',
    )
    const last = inputs[inputs.length - 1]
    if (last) {
      last.focus()
      last.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [rxFocusTick])

  useEffect(() => {
    let cancelled = false
    currentUserIsStaff().then((value) => {
      if (!cancelled) setStaffClaim(value)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getClinicInfo()
      .then((value) => {
        if (cancelled) return
        setClinicInfo(value)
        setClinicInfoError(
          value
            ? null
            : 'Chưa cấu hình thông tin phòng khám (clinic_config/schedule.clinicInfo) — không thể in.',
        )
      })
      .catch(() => {
        if (!cancelled) {
          setClinicInfo(null)
          setClinicInfoError(
            'Không tải được thông tin phòng khám — kết nối mạng rồi tải lại trước khi in.',
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    function goOnline() {
      setOnline(true)
    }
    function goOffline() {
      setOnline(false)
    }
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  useEffect(() => {
    // Nạp nền danh mục ICD-10 ngay khi mở lượt khám (chunk riêng).
    let cancelled = false
    prefetchIcd10()
    loadIcd10Index()
      .then(() => {
        if (!cancelled) setIcd10Ready(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [encounterId])

  useEffect(() => {
    let cancelled = false
    getEncounter(encounterId)
      .then(async (found) => {
        if (cancelled) return
        if (!found) {
          setLoadError('Không tìm thấy lượt khám này.')
          return
        }
        setEncounter(found)
        setForm(formFromEncounter(found))
        versionRef.current = found.version ?? 1
        setStatus(found.status)
        clearClinicalDirty()
        const foundPatient = await getPatient(found.patientId)
        if (!cancelled) {
          setPatient(foundPatient)
          if (foundPatient) {
            setAdminForm({
              allergies: foundPatient.allergies ?? '',
              medicalHistory: foundPatient.medicalHistory ?? '',
              nationalId: foundPatient.nationalId ?? '',
              secondaryPhone: foundPatient.secondaryPhone ?? '',
              address: foundPatient.address ?? '',
            })
          }
        }

        const [savedRx, latestRx, activeTokens, history] = await Promise.all([
          getRefraction(encounterId).catch(() => null),
          getOldRx(found.patientId).catch(() => null),
          listEncounterShareTokens(encounterId).catch(() => []),
          listRxHistory(found.patientId, found.visitDate, 5).catch(() => []),
        ])
        if (!cancelled) {
          setHistoryItems(history)
          setShareTokens(activeTokens)
          const activeToken = activeTokens[0] ?? null
          if (activeToken) {
            setShareLink(buildLookupUrl(activeToken.id))
            setShareExpiresAt(activeToken.expiresAt.toDate())
          }
          if (savedRx) {
            setRefraction(refractionFormFromRecord(savedRx))
            setRefractionVersion(savedRx.version ?? 1)
            setPrismOpen(
              Boolean(
                savedRx.finalRx?.prism?.od || savedRx.finalRx?.prism?.os,
              ),
            )
            clearRefractionDirty()
          } else {
            setRefractionVersion(0)
            if (latestRx?.finalRx) {
              setRefraction((current) =>
                formFromOldFinalRx(latestRx.finalRx, current),
              )
              markRefractionDirty()
            }
          }
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadError(errorMessage(error, 'Không tải được lượt khám.'))
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [encounterId])

  useEffect(() => {
    let cancelled = false
    listMedicines()
      .then((items) => {
        if (!cancelled) {
          setMedicines(items)
          setMedicinesError(null)
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setMedicines([])
          setMedicinesError(
            errorMessage(error, 'Không tải được danh mục thuốc.'),
          )
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    getPrescription(encounterId)
      .then((prescription) => {
        if (!cancelled && prescription) {
          setRxRows(prescription.items.map(rxRowFromItem))
          setGeneralAdvice(prescription.generalAdvice ?? '')
          clearPrescriptionDirty()
        }
      })
      .catch(() => {
        // Chưa có đơn thuốc hoặc không đọc được: bắt đầu với danh sách rỗng.
      })
    return () => {
      cancelled = true
    }
  }, [encounterId])

  function updateForm<K extends keyof ExamForm>(key: K, value: ExamForm[K]) {
    markClinicalDirty()
    setForm((current) => (current ? { ...current, [key]: value } : current))
  }

  function updateVa(key: keyof VisualAcuity, value: string) {
    markClinicalDirty()
    setForm((current) => {
      if (!current) return current
      const va: VisualAcuity = { ...current.va, [key]: value }
      if (key === 'bcOd' || key === 'bcOs') {
        const side = key === 'bcOd' ? 'od' : 'os'
        va.bcVaSource = {
          ...va.bcVaSource,
          [side]: value.trim() === '' ? 'finalRx' : 'manual',
        }
      }
      return { ...current, va }
    })
  }

  function updateExam(
    eye: 'od' | 'os',
    field: keyof EyeFindings,
    value: string,
  ) {
    markClinicalDirty()
    setForm((current) =>
      current
        ? {
            ...current,
            exam: {
              ...current.exam,
              [eye]: { ...current.exam[eye], [field]: value },
            },
          }
        : current,
    )
  }

  function updateOtherFindings(value: string) {
    markClinicalDirty()
    setForm((current) =>
      current
        ? { ...current, exam: { ...current.exam, otherFindings: value } }
        : current,
    )
  }

  function applyExamCopy(nextExam: EncounterExam) {
    if (!form) return
    markClinicalDirty()
    setExamUndo(form.exam)
    setForm((current) => (current ? { ...current, exam: nextExam } : current))
  }

  function copyAllOdToOs(): boolean {
    if (!form) return false
    const { od, os } = form.exam
    const osHasDifferent = EXAM_FIELDS.some(
      (field) => os[field.key].trim() !== '' && os[field.key] !== od[field.key],
    )
    if (
      osHasDifferent &&
      typeof window !== 'undefined' &&
      !window.confirm(
        'Mắt trái (OS) đã có dữ liệu khác. Ghi đè toàn bộ OS bằng OD?',
      )
    ) {
      return false
    }
    applyExamCopy({ ...form.exam, os: { ...od } })
    return true
  }

  function copyExamField(field: keyof EyeFindings) {
    if (!form) return
    const { od, os } = form.exam
    if (
      os[field].trim() !== '' &&
      os[field] !== od[field] &&
      typeof window !== 'undefined' &&
      !window.confirm('Ô OS đã có dữ liệu khác. Ghi đè bằng OD?')
    ) {
      return
    }
    applyExamCopy({
      ...form.exam,
      os: { ...os, [field]: od[field] },
    })
  }

  function undoExamCopy() {
    if (examUndo) {
      markClinicalDirty()
      setForm((current) =>
        current ? { ...current, exam: examUndo } : current,
      )
      setExamUndo(null)
    }
  }

  function setExamFieldNormal(field: keyof EyeFindings) {
    if (!form) return
    applyExamCopy({
      ...form.exam,
      od: { ...form.exam.od, [field]: 'Bình thường' },
      os: { ...form.exam.os, [field]: 'Bình thường' },
    })
  }

  function setAllExamNormal() {
    if (!form) return
    const normal = { ...emptyFindings() }
    for (const field of EXAM_FIELDS) {
      normal[field.key] = 'Bình thường'
    }
    applyExamCopy({
      ...form.exam,
      od: { ...normal },
      os: { ...normal },
    })
  }

  function updateDiagnosis(index: number, patch: Partial<Diagnosis>) {
    markClinicalDirty()
    setForm((current) =>
      current
        ? {
            ...current,
            diagnoses: current.diagnoses.map((item, itemIndex) =>
              itemIndex === index ? { ...item, ...patch } : item,
            ),
          }
        : current,
    )
  }

  /** Sửa mã: khác mã đang có → chuyển free-text và bỏ icdVersion. */
  function handleDiagnosisCodeChange(index: number, value: string) {
    const current = form?.diagnoses[index]
    if (!current) return
    updateDiagnosis(index, editDiagnosisCode(current, value))
  }

  /** Sửa tên: giữ nguyên code/source/icdVersion nếu chỉ bổ sung tên. */
  function handleDiagnosisNameChange(index: number, value: string) {
    const current = form?.diagnoses[index]
    if (!current) return
    updateDiagnosis(index, editDiagnosisName(current, value))
  }

  /** Chọn gợi ý ICD-10: điền code + name + source/icdVersion. */
  function handleDiagnosisSelect(index: number, suggestion: Icd10Suggestion) {
    const current = form?.diagnoses[index]
    if (!current) return
    updateDiagnosis(index, selectIcd10Diagnosis(current, suggestion))
  }

  function addDiagnosis() {
    markClinicalDirty()
    setForm((current) =>
      current
        ? {
            ...current,
            diagnoses: [
              ...current.diagnoses,
              { code: '', name: '', eye: 'OU', source: 'free-text' },
            ],
          }
        : current,
    )
  }

  function removeDiagnosis(index: number) {
    markClinicalDirty()
    setForm((current) =>
      current
        ? {
            ...current,
            diagnoses: current.diagnoses.filter(
              (_item, itemIndex) => itemIndex !== index,
            ),
          }
        : current,
    )
  }

  function updateRxRow(lineId: string, patch: Partial<RxRow>) {
    markPrescriptionDirty()
    setRxRows((current) =>
      current.map((row) => (row.lineId === lineId ? { ...row, ...patch } : row)),
    )
  }

  /** Gõ tay: không ghi đè ô khác; rời danh mục thì medicineId = null. */
  function handleRxNameChange(lineId: string, value: string) {
    markPrescriptionDirty()
    setRxRows((current) =>
      current.map((row) =>
        row.lineId === lineId
          ? applyTypedMedicineName(row, value, medicines)
          : row,
      ),
    )
  }

  /** Chọn từ gợi ý/danh mục: quy tắc 1–3 (chọn lại đúng thuốc = no-op). */
  function handleRxMedicineSelect(lineId: string, medicine: MedicineWithId) {
    const row = rxRows.find((item) => item.lineId === lineId)
    setCatalogLineId(null)
    if (!row || row.medicineId === medicine.id) return
    markPrescriptionDirty()
    setRxRows((current) =>
      current.map((item) =>
        item.lineId === lineId ? applyMedicineSelection(item, medicine) : item,
      ),
    )
  }

  function removeRxRow(lineId: string) {
    markPrescriptionDirty()
    setRxRows((current) => removePrescriptionLine(current, lineId))
  }

  function addRxRow() {
    markPrescriptionDirty()
    setRxRows((current) => [...current, newRxRow()])
  }

  function updateGeneralAdvice(value: string) {
    markPrescriptionDirty()
    setGeneralAdvice(value)
  }

  function buildPatch(current: ExamForm): EncounterPatch {
    const iopOd =
      current.iopOd.trim() === '' ? null : Number(current.iopOd)
    const iopOs =
      current.iopOs.trim() === '' ? null : Number(current.iopOs)
    const iop: IntraocularPressure = {
      od: iopOd,
      os: iopOs,
      method: current.iopMethod,
    }

    return {
      chiefComplaint: current.chiefComplaint.trim(),
      hpi: current.hpi.trim(),
      history: current.history.trim(),
      va: current.va,
      iop,
      exam: current.exam,
      diagnoses: diagnosesForPatch(current.diagnoses),
      treatmentPlan: current.treatmentPlan.trim(),
      internalDoctorNote: current.internalDoctorNote.trim(),
      weightKg:
        current.weightKg.trim() === '' ? null : Number(current.weightKg),
      followUpDate:
        current.followUpDate.trim() === '' ? null : current.followUpDate,
      followUpNote: current.followUpNote.trim(),
    }
  }

  function savedLabel(): string {
    return `Đã lưu lúc ${formatClockTime(new Date())}`
  }

  async function persist(
    patch: EncounterPatch,
    nextStatus?: EncounterStatus,
  ): Promise<SaveResult> {
    if (!encounter) return { ok: false, error: 'Chưa tải được lượt khám.' }
    if (!online) {
      const message =
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.'
      setSaveError(message)
      return { ok: false, error: message }
    }
    setSaving(true)
    setSaveError(null)
    setConflict(false)
    try {
      const updated = await saveEncounter(
        encounter.id,
        patch,
        versionRef.current,
      )
      setEncounter(updated)
      versionRef.current = updated.version
      if (nextStatus) setStatus(nextStatus)
      setSavedAt(savedLabel())
      return { ok: true }
    } catch (error) {
      if (error instanceof ClinicError && error.code === 'version_conflict') {
        setConflict(true)
      }
      const message = errorMessage(error, 'Không lưu được hồ sơ.')
      setSaveError(message)
      return { ok: false, error: message }
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveAdmin(): Promise<SaveResult> {
    if (!patient) {
      return { ok: false, error: 'Chưa tải được hồ sơ bệnh nhân.' }
    }
    setAdminSaving(true)
    setAdminError(null)
    setAdminMessage(null)
    try {
      const updated = await updatePatientAdmin(patient.id, {
        allergies: adminForm.allergies,
        medicalHistory: adminForm.medicalHistory,
        nationalId: adminForm.nationalId,
        secondaryPhone: adminForm.secondaryPhone,
        address: adminForm.address,
      })
      setPatient(updated)
      setAdminMessage('Đã lưu hành chính bệnh nhân.')
      return { ok: true }
    } catch (error) {
      const message = errorMessage(
        error,
        'Không lưu được hành chính bệnh nhân.',
      )
      setAdminError(message)
      return { ok: false, error: message }
    } finally {
      setAdminSaving(false)
    }
  }

  async function handleSave(): Promise<SaveResult> {
    if (!form) return { ok: false, error: 'Chưa tải được hồ sơ.' }
    const iopOd = form.iopOd.trim() === '' ? null : Number(form.iopOd)
    const iopOs = form.iopOs.trim() === '' ? null : Number(form.iopOs)
    const vitalsErrors = validateEncounterVitals({
      va: form.va,
      iop: { od: iopOd, os: iopOs },
    })
    if (Object.keys(vitalsErrors).length > 0) {
      const message =
        vitalsErrors.va ?? vitalsErrors.iop ?? 'Dữ liệu chưa hợp lệ.'
      setSaveError(message)
      return { ok: false, error: message }
    }
    if (form.weightKg.trim() !== '' && !isValidWeightKg(Number(form.weightKg))) {
      const message =
        'Cân nặng phải > 0 và ≤ 250 kg (tối đa 1 chữ số thập phân).'
      setSaveError(message)
      return { ok: false, error: message }
    }
    const result = await persist(buildPatch(form))
    if (result.ok) clearClinicalDirty()
    return result
  }

  async function handleComplete(): Promise<SaveResult> {
    if (!form || !encounter) {
      return { ok: false, error: 'Chưa tải được lượt khám.' }
    }
    const diagnoses = form.diagnoses.filter(
      (item) => item.name.trim().length >= 2,
    )
    if (form.chiefComplaint.trim() === '') {
      const message = 'Cần nhập lý do khám trước khi hoàn tất.'
      setSaveError(message)
      return { ok: false, error: message }
    }
    if (diagnoses.length === 0) {
      const message =
        'Cần ít nhất 1 chẩn đoán (tên ≥ 2 ký tự) trước khi hoàn tất.'
      setSaveError(message)
      return { ok: false, error: message }
    }

    const iopOd = form.iopOd.trim() === '' ? null : Number(form.iopOd)
    const iopOs = form.iopOs.trim() === '' ? null : Number(form.iopOs)
    const vitalsErrors = validateEncounterVitals({
      va: form.va,
      iop: { od: iopOd, os: iopOs },
    })
    if (Object.keys(vitalsErrors).length > 0) {
      const message =
        vitalsErrors.va ?? vitalsErrors.iop ?? 'Dữ liệu chưa hợp lệ.'
      setSaveError(message)
      return { ok: false, error: message }
    }
    if (form.weightKg.trim() !== '' && !isValidWeightKg(Number(form.weightKg))) {
      const message =
        'Cân nặng phải > 0 và ≤ 250 kg (tối đa 1 chữ số thập phân).'
      setSaveError(message)
      return { ok: false, error: message }
    }

    const result = await persist(
      { ...buildPatch(form), status: 'completed' },
      'completed',
    )
    if (result.ok) {
      clearClinicalDirty()
      showToast('Đã hoàn tất ca khám.', 'success')
    }
    return result
  }

  async function handleCancel() {
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Hủy lượt khám này? Không mở lại từ trạng thái đã hủy.')
    ) {
      return
    }
    await persist({ status: 'cancelled' }, 'cancelled')
  }

  async function reloadEncounter() {
    try {
      const found = await getEncounter(encounterId)
      if (!found) {
        setLoadError('Không tìm thấy lượt khám này.')
        return
      }
      setEncounter(found)
      setForm(formFromEncounter(found))
      versionRef.current = found.version ?? 1
      setStatus(found.status)
      setConflict(false)
      setSaveError(null)
      clearClinicalDirty()
    } catch (error) {
      setSaveError(errorMessage(error, 'Không tải lại được hồ sơ.'))
    }
  }

  function updateRefraction<K extends keyof RefractionForm>(
    key: K,
    value: RefractionForm[K],
  ) {
    markRefractionDirty()
    setRefraction((current) => ({ ...current, [key]: value }))
  }

  function updateRefractionEye(
    eye:
      | 'oldOd'
      | 'oldOs'
      | 'objOd'
      | 'objOs'
      | 'subjOd'
      | 'subjOs'
      | 'finalOd'
      | 'finalOs',
    field: keyof EyeForm,
    value: string,
  ) {
    markRefractionDirty()
    setRefraction((current) => ({
      ...current,
      [eye]: { ...current[eye], [field]: value },
    }))
  }

  async function handleLoadOldRx(): Promise<OldRxLoadResult> {
    if (!encounter) {
      return { ok: false, message: 'Chưa tải được lượt khám.' }
    }
    setRefractionMessage(null)
    try {
      const latest = await getOldRx(encounter.patientId)
      if (!latest?.finalRx) {
        const message = 'Chưa có đơn kính cũ'
        setRefractionMessage('Chưa có đơn kính cũ để tải.')
        return { ok: false, message }
      }
      setRefraction((current) => formFromOldFinalRx(latest.finalRx, current))
      markRefractionDirty()
      const message = `Đã tải Old Rx từ lần khám ${formatPrintDate(latest.visitDate)}`
      setRefractionMessage(`${message}.`)
      return { ok: true, message }
    } catch (error) {
      const message = errorMessage(error, 'Không tải được Old Rx.')
      setRefractionError(message)
      return { ok: false, message }
    }
  }

  function validateAndBuildRx(): RefractionPersistResult {
    if (!encounter) {
      return { input: null, error: 'Chưa tải được lượt khám.' }
    }
    const input = refractionSaveInputFromForm(
      refraction,
      encounter.patientId,
      encounter.visitDate,
    )
    const errors = validateRefraction(
      refractionValidationInputFromForm(refraction, input),
    )
    const first = Object.values(errors)[0]
    if (first) {
      setRefractionError(first)
      return { input: null, error: first }
    }
    return { input }
  }

  async function syncBcvaFromFinalRx(input: RefractionSaveInput) {
    if (!form || !encounter || !online) return
    const result = mergeBcvaFromFinalRx(form.va, input.finalRx)
    if (!result.changed) return
    try {
      const updated = await saveEncounter(
        encounter.id,
        { va: result.va },
        versionRef.current,
      )
      setEncounter(updated)
      versionRef.current = updated.version
      setStatus(updated.status)
      setForm((current) =>
        current ? { ...current, va: result.va } : current,
      )
    } catch {
      setRefractionMessage(
        'Đã lưu khúc xạ nhưng chưa đồng bộ được BCVA — bấm Đồng bộ dưới ô BCVA.',
      )
    }
  }

  function applyBcvaFromFinalRx(side: 'od' | 'os') {
    const value =
      side === 'od' ? refraction.finalVaOd.trim() : refraction.finalVaOs.trim()
    if (value === '') return
    markClinicalDirty()
    setForm((current) => {
      if (!current) return current
      return {
        ...current,
        va: {
          ...current.va,
          [side === 'od' ? 'bcOd' : 'bcOs']: value,
          bcVaSource: { ...current.va.bcVaSource, [side]: 'finalRx' },
        },
      }
    })
  }

  async function persistRefraction(): Promise<RefractionPersistResult> {
    if (!encounter) {
      return { input: null, error: 'Chưa tải được lượt khám.' }
    }
    if (!online) {
      const message =
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.'
      setRefractionError(message)
      return { input: null, error: message }
    }
    const built = validateAndBuildRx()
    if (!built.input) return built
    const input = built.input
    const warnings = refractionWarnings(
      refractionValidationInputFromForm(refraction, input),
    )
    if (input.objective === null) {
      warnings.objective =
        'Chưa đo khúc xạ khách quan (Objective) — vẫn lưu Final Rx theo quyết định cho phép.'
    }
    setRefractionSaving(true)
    setRefractionError(null)
    setRefractionConflict(false)
    try {
      const saved = await saveRefraction(
        encounter.id,
        input,
        refractionVersion,
      )
      setRefractionVersion(saved.version)
      setRefraction((current) =>
        current
          ? {
              ...current,
              finalVaOd: saved.finalRx.vaOd,
              finalVaOs: saved.finalRx.vaOs,
            }
          : current,
      )
      setEncounter((current) =>
        current ? { ...current, hasRefraction: true } : current,
      )
      await syncBcvaFromFinalRx(input)
      setRefractionSavedAt(
        `Đã lưu khúc xạ lúc ${formatClockTime(new Date())}`,
      )
      if (Object.keys(warnings).length > 0) {
        setRefractionMessage(Object.values(warnings).join(' '))
      }
      clearRefractionDirty()
      return { input }
    } catch (error) {
      if (error instanceof ClinicError && error.code === 'version_conflict') {
        setRefractionConflict(true)
      }
      const message = errorMessage(error, 'Không lưu được khúc xạ.')
      setRefractionError(message)
      return { input: null, error: message }
    } finally {
      setRefractionSaving(false)
    }
  }

  async function handleSaveRefraction(): Promise<SaveResult> {
    const result = await persistRefraction()
    return { ok: result.input !== null, error: result.error }
  }

  async function reloadRefraction() {
    try {
      const saved = await getRefraction(encounterId)
      if (saved) {
        setRefraction(refractionFormFromRecord(saved))
        setRefractionVersion(saved.version ?? 1)
      } else {
        setRefraction(emptyRefractionForm())
        setRefractionVersion(0)
      }
      setRefractionConflict(false)
      setRefractionError(null)
      clearRefractionDirty()
    } catch (error) {
      setRefractionError(errorMessage(error, 'Không tải lại được khúc xạ.'))
    }
  }

  function buildSharePayload(
    finalRx: FinalRefraction | null,
  ): ShareTokenPayload | null {
    if (!encounter) return null
    const prescriptionItems: PrescriptionItem[] = rxRows
      .filter((row) => row.name.trim() !== '')
      .map((row) => ({
        lineId: row.lineId,
        medicineId: row.medicineId,
        name: row.name.trim(),
        activeIngredient: row.activeIngredient.trim(),
        eye: row.eye,
        dosage: row.dosage.trim(),
        frequency: row.frequency.trim(),
        durationDays: Number(row.durationDays) || 0,
        quantity: Number(row.quantity) || 0,
        unit: row.unit.trim(),
        instruction: row.instruction.trim(),
      }))
    const iopOd = form?.iopOd.trim() === '' ? null : Number(form?.iopOd)
    const iopOs = form?.iopOs.trim() === '' ? null : Number(form?.iopOs)
    const weightKg =
      form && form.weightKg.trim() !== '' ? Number(form.weightKg) : null
    const hasRx = hasRefractionFormData(refraction)
    const rxInput = hasRx
      ? refractionSaveInputFromForm(
          refraction,
          encounter.patientId,
          encounter.visitDate,
        )
      : null
    return buildSharePayloadRecord({
      encounter,
      oldRx: rxInput?.oldRx ?? null,
      objective: rxInput?.objective ?? null,
      subjective: rxInput?.subjective ?? null,
      contactLensSpec: rxInput?.contactLensSpec ?? null,
      finalRx,
      lensType: refraction.lensType,
      lensTypeNote: refraction.lensTypeNote,
      instructions: refraction.instructions,
      prescriptionItems,
      generalAdvice,
      chiefComplaint: form?.chiefComplaint ?? encounter.chiefComplaint,
      diagnoses: form?.diagnoses ?? encounter.diagnoses,
      treatmentPlan: form?.treatmentPlan ?? encounter.treatmentPlan,
      va: form?.va ?? encounter.va,
      iop: form
        ? { od: iopOd, os: iopOs, method: form.iopMethod }
        : encounter.iop,
      exam: form?.exam ?? encounter.exam,
      weightKg: form ? weightKg : encounter.weightKg,
      followUpDate: form
        ? form.followUpDate.trim() === ''
          ? null
          : form.followUpDate
        : encounter.followUpDate,
      followUpNote: form?.followUpNote ?? encounter.followUpNote ?? '',
      history: [],
    })
  }

  function printPatient(): PrintPatient {
    return {
      fullName: snapshot.fullName,
      patientCode: snapshot.patientCode,
      dob: snapshot.dob,
      gender: snapshot.gender,
      phone: snapshot.phone,
      secondaryPhone: patient?.secondaryPhone ?? null,
      nationalId: patient?.nationalId ?? null,
      address: patient?.address ?? null,
      guardian: patient?.guardian ?? null,
      allergies: patient?.allergies ?? '',
    }
  }

  function prescriptionItemsFromRows(): PrescriptionItem[] {
    return rxRows
      .filter((row) => row.name.trim() !== '')
      .map((row) => ({
        lineId: row.lineId,
        medicineId: row.medicineId,
        name: row.name.trim(),
        activeIngredient: row.activeIngredient.trim(),
        eye: row.eye,
        dosage: row.dosage.trim(),
        frequency: row.frequency.trim(),
        durationDays: Number(row.durationDays) || 0,
        quantity: Number(row.quantity) || 0,
        unit: row.unit.trim(),
        instruction: row.instruction.trim(),
      }))
  }

  async function resolveGlassesForPrint(): Promise<{
    finalRx: FinalRefraction
    lensType: LensType
    lensTypeNote: string
    instructions: string
  } | null> {
    if (!encounter) return null
    if (hasRefractionFormData(refraction)) {
      const input = refractionSaveInputFromForm(
        refraction,
        encounter.patientId,
        encounter.visitDate,
      )
      const lensType = input.lensType
      if (!lensType) return null
      return {
        finalRx: input.finalRx,
        lensType,
        lensTypeNote: input.lensTypeNote ?? '',
        instructions: input.instructions,
      }
    }
    if (!encounter.hasRefraction) return null
    const saved = await getRefraction(encounter.id).catch(() => null)
    if (!saved) return null
    // lensType null = chưa xác định loại tròng, chưa có đơn kính để in.
    if (!saved.lensType) return null
    return {
      finalRx: saved.finalRx,
      lensType: saved.lensType,
      lensTypeNote: saved.lensTypeNote ?? '',
      instructions: saved.instructions,
    }
  }

  async function ensureShareTokenForPrint(
    finalRx: FinalRefraction | null,
  ): Promise<{
    tokenId: string
    expiresAt: Date
    ttlDays: number
  } | null> {
    if (!encounter) return null
    const payload = buildSharePayload(finalRx)
    if (!payload) return null
    const history = await listRxHistory(
      encounter.patientId,
      encounter.visitDate,
      20,
    ).catch(() => [])
    const token = await createShareToken(
      encounter.id,
      encounter.patientId,
      { ...payload, history },
      tokenDays,
    )
    const url = buildLookupUrl(token.tokenId)
    setShareLink(url)
    setShareExpiresAt(token.expiresAt.toDate())
    await refreshShareTokens()
    return {
      tokenId: token.tokenId,
      expiresAt: token.expiresAt.toDate(),
      ttlDays: token.ttlDays,
    }
  }

  function iopFromForm(current: ExamForm): IntraocularPressure {
    return {
      od: current.iopOd.trim() === '' ? null : Number(current.iopOd),
      os: current.iopOs.trim() === '' ? null : Number(current.iopOs),
      method: current.iopMethod,
    }
  }

  function refractionExtras(): {
    oldRx: RefractionSaveInput['oldRx'] | null
    objective: RefractionSaveInput['objective']
    subjective: RefractionSaveInput['subjective']
    contactLensSpec: RefractionSaveInput['contactLensSpec']
  } {
    if (!encounter || !hasRefractionFormData(refraction)) {
      return {
        oldRx: null,
        objective: null,
        subjective: null,
        contactLensSpec: null,
      }
    }
    const input = refractionSaveInputFromForm(
      refraction,
      encounter.patientId,
      encounter.visitDate,
    )
    return {
      oldRx: input.oldRx,
      objective: input.objective,
      subjective: input.subjective ?? null,
      contactLensSpec: input.contactLensSpec ?? null,
    }
  }

  async function handlePrintMedicalRecord(
    preOpenedWindow?: Window | null,
  ) {
    if (!encounter || !form) {
      closePrintWindow(preOpenedWindow)
      return
    }
    setPrintError(null)
    if (!online) {
      closePrintWindow(preOpenedWindow)
      setPrintError('Cần kết nối mạng để tạo mã QR và in bệnh án.')
      return
    }
    if (!clinicInfo) {
      closePrintWindow(preOpenedWindow)
      setPrintError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in bệnh án thiếu header.',
      )
      return
    }
    setPrintingRecord(true)
    let windowConsumed = false
    try {
      const glasses = await resolveGlassesForPrint()
      const token = await ensureShareTokenForPrint(glasses?.finalRx ?? null)
      if (!token) {
        setPrintError('Không tạo được mã QR để in bệnh án.')
        return
      }
      const items = prescriptionItemsFromRows()
      const extras = refractionExtras()
      const history = await listRxHistory(
        encounter.patientId,
        encounter.visitDate,
        5,
      ).catch(() => [])
      const data: MedicalRecordPrintData = {
        mode: 'clinic',
        clinicInfo,
        patient: printPatient(),
        encounterCode: encounter.encounterCode,
        visitDate: encounter.visitDate,
        chiefComplaint: form.chiefComplaint,
        hpi: form.hpi,
        history: form.history,
        va: form.va,
        iop: iopFromForm(form),
        exam: form.exam,
        examShowEmpty: printInternalCopy,
        diagnoses: form.diagnoses,
        treatmentPlan: form.treatmentPlan,
        weightKg:
          form.weightKg.trim() === '' ? null : Number(form.weightKg),
        patientAgeMonths: encounter.patientAgeMonths,
        followUpDate: form.followUpDate.trim() === '' ? null : form.followUpDate,
        followUpNote: form.followUpNote,
        prescription:
          items.length > 0
            ? { items, generalAdvice }
            : null,
        oldRx: extras.oldRx,
        objective: extras.objective,
        subjective: extras.subjective,
        contactLensSpec: extras.contactLensSpec,
        rxHistory: history,
        glassesRx: glasses,
        tokenId: token.tokenId,
        expiresAt: token.expiresAt,
        tokenTtlDays: token.ttlDays,
      }
      const opened = await printMedicalRecord(data, { preOpenedWindow })
      windowConsumed = opened
      if (!opened) {
        setPrintError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setPrintError(errorMessage(error, 'Không in được bệnh án.'))
    } finally {
      if (!windowConsumed) closePrintWindow(preOpenedWindow)
      setPrintingRecord(false)
    }
  }

  async function handlePrintPrescription(preOpenedWindow?: Window | null) {
    if (!encounter || !form) {
      closePrintWindow(preOpenedWindow)
      return
    }
    setPrintError(null)
    if (!online) {
      closePrintWindow(preOpenedWindow)
      setPrintError('Cần kết nối mạng để tạo mã QR và in đơn thuốc.')
      return
    }
    if (!clinicInfo) {
      closePrintWindow(preOpenedWindow)
      setPrintError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in đơn thiếu header.',
      )
      return
    }
    setPrintingPrescription(true)
    let windowConsumed = false
    try {
      const glasses = await resolveGlassesForPrint()
      const token = await ensureShareTokenForPrint(glasses?.finalRx ?? null)
      if (!token) {
        setPrintError('Không tạo được mã QR để in đơn thuốc.')
        return
      }
      const data: PrescriptionPrintData = {
        mode: 'clinic',
        clinicInfo,
        patient: printPatient(),
        encounterCode: encounter.encounterCode,
        visitDate: encounter.visitDate,
        weightKg:
          form.weightKg.trim() !== '' ? Number(form.weightKg) : null,
        patientAgeMonths: encounter.patientAgeMonths,
        diagnoses: form.diagnoses,
        items: prescriptionItemsFromRows(),
        generalAdvice,
        followUpDate: form.followUpDate.trim() === '' ? null : form.followUpDate,
        followUpNote: form.followUpNote,
        tokenId: token.tokenId,
        expiresAt: token.expiresAt,
        tokenTtlDays: token.ttlDays,
      }
      const opened = await printPrescription(data, { preOpenedWindow })
      windowConsumed = opened
      if (!opened) {
        setPrintError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setPrintError(errorMessage(error, 'Không in được đơn thuốc.'))
    } finally {
      if (!windowConsumed) closePrintWindow(preOpenedWindow)
      setPrintingPrescription(false)
    }
  }

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }

  async function refreshShareTokens(): Promise<ShareTokenWithId[]> {
    try {
      const tokens = await listEncounterShareTokens(encounterId)
      setShareTokens(tokens)
      return tokens
    } catch (error) {
      setShareError(errorMessage(error, 'Không tải được danh sách link tra cứu.'))
      return []
    }
  }

  async function handleCopyToken(tokenId: string) {
    const url = buildLookupUrl(tokenId)
    const copied = await copyText(url)
    setShareMessage(
      copied
        ? 'Đã copy link tra cứu vào clipboard.'
        : 'Không copy tự động được — chọn link bên dưới để copy thủ công.',
    )
    setShareLink(url)
  }

  async function handleRevokeToken(tokenId: string) {
    setShareError(null)
    setShareMessage(null)
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        'Thu hồi link QR này? Mã QR trên giấy đã in sẽ mất hiệu lực ngay lập tức.',
      )
    ) {
      return
    }
    if (!online) {
      setShareError('Cần kết nối mạng để thu hồi link tra cứu.')
      return
    }
    setRevokingTokenId(tokenId)
    try {
      await revokeToken(tokenId)
      setShareTokens((current) => current.filter((item) => item.id !== tokenId))
      if (shareLink?.includes(tokenId)) {
        setShareLink(null)
        setShareExpiresAt(null)
      }
      await refreshShareTokens()
      setShareMessage('Đã thu hồi link. Link cũ mất hiệu lực ngay lập tức.')
    } catch (error) {
      setShareError(errorMessage(error, 'Không thu hồi được link tra cứu.'))
    } finally {
      setRevokingTokenId(null)
    }
  }

  async function handleCopyShareLink(): Promise<ShareLinkResult> {
    if (!encounter) {
      return { ok: false, message: 'Chưa tải được lượt khám.' }
    }
    setShareError(null)
    setShareMessage(null)
    if (!online) {
      const message = 'Cần kết nối mạng để tạo/gia hạn link QR.'
      setShareError(message)
      return { ok: false, message }
    }
    if (tokenDays === 90 && !hasRefractionData) {
      const message = 'Gói 90 ngày chỉ dành cho lượt khám đã có đơn kính.'
      setShareError(message)
      return { ok: false, message }
    }
    setSharing(true)
    try {
      let finalRx: FinalRefraction | null = null
      if (hasRefractionFormData(refraction)) {
        const savedRefraction = await persistRefraction()
        if (!savedRefraction.input) {
          return {
            ok: false,
            message: savedRefraction.error ?? 'Không lưu được khúc xạ.',
          }
        }
        finalRx = savedRefraction.input.finalRx
      } else if (encounter.hasRefraction) {
        const saved = await getRefraction(encounter.id).catch(() => null)
        finalRx = saved?.finalRx ?? null
      }
      const payload = buildSharePayload(finalRx)
      if (!payload) {
        return { ok: false, message: 'Chưa đủ dữ liệu để tạo link QR.' }
      }
      const history = await listRxHistory(
        encounter.patientId,
        encounter.visitDate,
        20,
      ).catch(() => [])
      const token = await createShareToken(
        encounter.id,
        encounter.patientId,
        { ...payload, history },
        tokenDays,
      )
      const url = buildLookupUrl(token.tokenId)
      setShareLink(url)
      setShareExpiresAt(token.expiresAt.toDate())
      const copied = await copyText(url)
      setShareMessage(
        copied
          ? `Đã tạo và copy link QR hiệu lực ${tokenDays} ngày (đến ${token.expiresAt
              .toDate()
              .toLocaleDateString('vi-VN')}).`
          : `Đã tạo link QR hiệu lực ${tokenDays} ngày — copy thủ công bên dưới.`,
      )
      await refreshShareTokens()
      return {
        ok: true,
        message: copied
          ? `Đã copy link QR (${tokenDays} ngày)`
          : `Đã tạo link QR (${tokenDays} ngày) — copy thủ công bên dưới.`,
      }
    } catch (error) {
      const message = errorMessage(error, 'Không tạo được link QR.')
      setShareError(message)
      return { ok: false, message }
    } finally {
      setSharing(false)
    }
  }

  async function handlePrintRx(preOpenedWindow?: Window | null) {
    if (!encounter) {
      closePrintWindow(preOpenedWindow)
      return
    }
    setRefractionError(null)
    setRefractionMessage(null)
    if (!online) {
      closePrintWindow(preOpenedWindow)
      setRefractionError('Cần kết nối mạng để tạo/gia hạn link QR và in đơn.')
      return
    }
    if (!clinicInfo) {
      closePrintWindow(preOpenedWindow)
      setRefractionError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in đơn kính thiếu header.',
      )
      return
    }
    const savedRefraction = await persistRefraction()
    if (!savedRefraction.input) {
      closePrintWindow(preOpenedWindow)
      return
    }
    const input = savedRefraction.input

    setPrintingRx(true)
    let windowConsumed = false
    try {
      const payload = buildSharePayload(input.finalRx)
      if (!payload) return
      const history = await listRxHistory(
        encounter.patientId,
        encounter.visitDate,
        5,
      ).catch(() => [])
      const token = await createShareToken(
        encounter.id,
        encounter.patientId,
        { ...payload, history },
        tokenDays,
      )
      const tokenId = token.tokenId
      const expiresAt = token.expiresAt.toDate()
      const url = buildLookupUrl(token.tokenId)
      setShareLink(url)
      setShareExpiresAt(expiresAt)
      setRefractionMessage(
        `Đã tạo mã QR hiệu lực ${tokenDays} ngày, đến ${expiresAt.toLocaleDateString('vi-VN')}.`,
      )
      await refreshShareTokens()

      const snapshot = encounter.patientSnapshot
      const data: GlassesRxPrintData = {
        mode: 'clinic',
        clinicInfo,
        patientName: snapshot.fullName,
        patientCode: snapshot.patientCode,
        dob: snapshot.dob,
        gender: snapshot.gender,
        phone: snapshot.phone,
        secondaryPhone: patient?.secondaryPhone ?? null,
        nationalId: patient?.nationalId ?? null,
        address: patient?.address ?? null,
        guardian: patient?.guardian ?? null,
        encounterCode: encounter.encounterCode,
        patientAgeMonths: encounter.patientAgeMonths,
        visitDate: encounter.visitDate,
        finalRx: input.finalRx,
        lensType: input.lensType,
        lensTypeNote: input.lensTypeNote ?? '',
        instructions: input.instructions,
        oldRx: input.oldRx,
        contactLensSpec: input.contactLensSpec ?? null,
        va: form?.va ?? null,
        followUpDate:
          form && form.followUpDate.trim() !== '' ? form.followUpDate : null,
        followUpNote: form?.followUpNote ?? '',
        history,
        tokenId,
        expiresAt,
        tokenTtlDays: token.ttlDays,
      }
      const opened = await printGlassesRx(data, { preOpenedWindow })
      windowConsumed = opened
      if (!opened) {
        setRefractionError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setRefractionError(errorMessage(error, 'Không in được đơn kính.'))
    } finally {
      if (!windowConsumed) closePrintWindow(preOpenedWindow)
      setPrintingRx(false)
    }
  }

  async function handlePrintAll(preOpenedWindow?: Window | null) {
    if (!encounter || !form) {
      closePrintWindow(preOpenedWindow)
      return
    }
    setPrintError(null)
    if (!online) {
      closePrintWindow(preOpenedWindow)
      setPrintError('Cần kết nối mạng để tạo mã QR và in trọn bộ.')
      return
    }
    if (!clinicInfo) {
      closePrintWindow(preOpenedWindow)
      setPrintError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in hồ sơ thiếu header.',
      )
      return
    }
    setPrintingAll(true)
    let windowConsumed = false
    try {
      const glasses = await resolveGlassesForPrint()
      const token = await ensureShareTokenForPrint(glasses?.finalRx ?? null)
      if (!token) {
        setPrintError('Không tạo được mã QR để in trọn bộ.')
        return
      }
      const items = prescriptionItemsFromRows()
      const extras = refractionExtras()
      const history = await listRxHistory(
        encounter.patientId,
        encounter.visitDate,
        5,
      ).catch(() => [])
      const tokenFields = {
        tokenId: token.tokenId,
        expiresAt: token.expiresAt,
        tokenTtlDays: token.ttlDays,
      }
      const sections: PrintSection[] = [
        {
          type: 'medical',
          data: {
            mode: 'clinic',
            clinicInfo,
            patient: printPatient(),
            encounterCode: encounter.encounterCode,
            visitDate: encounter.visitDate,
            chiefComplaint: form.chiefComplaint,
            hpi: form.hpi,
            history: form.history,
            va: form.va,
            iop: iopFromForm(form),
            exam: form.exam,
            examShowEmpty: printInternalCopy,
            diagnoses: form.diagnoses,
            treatmentPlan: form.treatmentPlan,
            weightKg:
              form.weightKg.trim() === '' ? null : Number(form.weightKg),
            patientAgeMonths: encounter.patientAgeMonths,
            followUpDate:
              form.followUpDate.trim() === '' ? null : form.followUpDate,
            followUpNote: form.followUpNote,
            prescription:
              items.length > 0 ? { items, generalAdvice } : null,
            oldRx: extras.oldRx,
            objective: extras.objective,
            subjective: extras.subjective,
            contactLensSpec: extras.contactLensSpec,
            rxHistory: history,
            glassesRx: glasses,
            ...tokenFields,
          },
        },
      ]
      if (glasses) {
        const snapshot = encounter.patientSnapshot
        sections.push({
          type: 'glasses',
          data: {
            mode: 'clinic',
            clinicInfo,
            patientName: snapshot.fullName,
            patientCode: snapshot.patientCode,
            dob: snapshot.dob,
            gender: snapshot.gender,
            phone: snapshot.phone,
            secondaryPhone: patient?.secondaryPhone ?? null,
            nationalId: patient?.nationalId ?? null,
            address: patient?.address ?? null,
            guardian: patient?.guardian ?? null,
            encounterCode: encounter.encounterCode,
            patientAgeMonths: encounter.patientAgeMonths,
            visitDate: encounter.visitDate,
            finalRx: glasses.finalRx,
            lensType: glasses.lensType,
            lensTypeNote: glasses.lensTypeNote,
            instructions: glasses.instructions,
            oldRx: extras.oldRx,
            contactLensSpec: extras.contactLensSpec,
            va: form.va,
            followUpDate:
              form.followUpDate.trim() === '' ? null : form.followUpDate,
            followUpNote: form.followUpNote,
            history,
            ...tokenFields,
          },
        })
      }
      if (items.length > 0) {
        sections.push({
          type: 'prescription',
          data: {
            mode: 'clinic',
            clinicInfo,
            patient: printPatient(),
            encounterCode: encounter.encounterCode,
            visitDate: encounter.visitDate,
            weightKg:
              form.weightKg.trim() === '' ? null : Number(form.weightKg),
            patientAgeMonths: encounter.patientAgeMonths,
            diagnoses: form.diagnoses,
            items,
            generalAdvice,
            followUpDate:
              form.followUpDate.trim() === '' ? null : form.followUpDate,
            followUpNote: form.followUpNote,
            ...tokenFields,
          },
        })
      }
      const opened = await printSections(
        sections,
        `Hồ sơ lượt khám — ${encounter.patientSnapshot.fullName}`,
        { preOpenedWindow },
      )
      windowConsumed = opened
      if (!opened) {
        setPrintError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setPrintError(errorMessage(error, 'Không in được trọn bộ hồ sơ.'))
    } finally {
      if (!windowConsumed) closePrintWindow(preOpenedWindow)
      setPrintingAll(false)
    }
  }

  async function handleSavePrescription(): Promise<SaveResult> {
    const fail = (message: string): SaveResult => {
      setRxError(message)
      return { ok: false, error: message }
    }
    setRxError(null)
    if (!online) {
      return fail(
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
      )
    }
    const parsedWeight =
      form && form.weightKg.trim() !== '' ? Number(form.weightKg) : null
    if (parsedWeight !== null && !isValidWeightKg(parsedWeight)) {
      return fail(
        'Cân nặng phải > 0 và ≤ 250 kg (tối đa 1 chữ số thập phân).',
      )
    }
    const weightError = validatePrescriptionWeight(
      snapshot.dob,
      parsedWeight,
    )
    if (weightError) return fail(weightError)

    const items: PrescriptionItem[] = []
    for (const row of rxRows) {
      const name = row.name.trim()
      if (name === '') continue
      if (name.length < 2 || name.length > 150) {
        return fail('Tên thuốc cần 2–150 ký tự.')
      }
      if (row.dosage.trim() === '') {
        return fail(`Thuốc "${name}" thiếu liều dùng.`)
      }
      if (row.frequency.trim() === '') {
        return fail(`Thuốc "${name}" thiếu tần suất.`)
      }
      if (row.unit.trim() === '') {
        return fail(`Thuốc "${name}" thiếu đơn vị.`)
      }
      const quantity = Number(row.quantity)
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 999) {
        return fail(`Thuốc "${name}" cần số lượng > 0 và ≤ 999.`)
      }
      let durationDays = 0
      if (row.durationDays.trim() !== '') {
        durationDays = Number(row.durationDays)
        if (
          !Number.isInteger(durationDays) ||
          durationDays < 1 ||
          durationDays > 365
        ) {
          return fail(`Thuốc "${name}" cần số ngày 1–365.`)
        }
      }

      items.push({
        lineId: row.lineId,
        medicineId: row.medicineId,
        name,
        activeIngredient: row.activeIngredient.trim(),
        eye: row.eye,
        dosage: row.dosage.trim(),
        frequency: row.frequency.trim(),
        durationDays,
        quantity,
        unit: row.unit.trim(),
        instruction: row.instruction.trim(),
      })
    }

    setRxSaving(true)
    try {
      // Lưu cân nặng lên encounter trước để Rules kiểm tra khi ghi đơn.
      if (form && parsedWeight !== encounter?.weightKg) {
        const saved = await persist({ weightKg: parsedWeight })
        if (!saved.ok) {
          return fail('Không lưu được cân nặng trước khi kê đơn.')
        }
      }
      await savePrescription(encounterId, items, generalAdvice)
      setRxSavedAt(`Đã lưu đơn lúc ${formatClockTime(new Date())}`)
      clearPrescriptionDirty()
      return { ok: true }
    } catch (error) {
      return fail(errorMessage(error, 'Không lưu được đơn thuốc.'))
    } finally {
      setRxSaving(false)
    }
  }

  async function handleSmartSave(): Promise<void> {
    if (!form || !encounter) return
    if (
      saving ||
      smartSaving ||
      adminSaving ||
      refractionSaving ||
      rxSaving
    ) {
      showToast('Đang lưu, vui lòng chờ…', 'info')
      return
    }
    const plan = visitSavePlan(visitDirtyState)
    if (plan.length === 0) {
      showToast('Không có thay đổi cần lưu.', 'info')
      return
    }
    setSmartSaving(true)
    const savedBlocks: VisitBlock[] = []
    try {
      for (const block of plan) {
        let result: SaveResult
        if (block === 'admin') {
          result = await handleSaveAdmin()
        } else if (block === 'clinical') {
          result = await handleSave()
        } else if (block === 'refraction') {
          result = await handleSaveRefraction()
        } else {
          result = await handleSavePrescription()
        }
        if (!result.ok) {
          showToast(
            `Không lưu được ${VISIT_BLOCK_LABELS[block]}: ${
              result.error ?? 'dữ liệu chưa hợp lệ.'
            }`,
            'error',
          )
          scrollToBlock(block)
          return
        }
        savedBlocks.push(block)
      }
      showToast(formatVisitSavedMessage(savedBlocks, new Date()), 'success')
    } finally {
      setSmartSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
        <p className="text-sm text-slate-600">Đang tải hồ sơ…</p>
      </div>
    )
  }

  if (loadError || !encounter || !form) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-6 text-sm text-red-800">
        <p className="font-semibold">{loadError ?? 'Không tải được hồ sơ.'}</p>
        <Link
          to="/clinic"
          className="mt-3 inline-block rounded-lg border border-red-300 bg-white px-3 py-1.5 font-medium"
        >
          ← Về hàng đợi
        </Link>
      </div>
    )
  }

  const snapshot = encounter.patientSnapshot
  const guardian = patient?.guardian ?? null
  const guardianMissing =
    isGuardianRequired(snapshot.dob) && guardian === null
  const rxVisibility = lensFieldVisibility(refraction.lensType)
  const historyRows = historyRowsForDrawer(historyItems)
  const hasRefractionData =
    encounter.hasRefraction || hasRefractionFormData(refraction)
  const bcvaDiff = {
    od:
      form.va.bcVaSource.od === 'manual' &&
      refraction.finalVaOd.trim() !== '' &&
      form.va.bcOd.trim() !== refraction.finalVaOd.trim(),
    os:
      form.va.bcVaSource.os === 'manual' &&
      refraction.finalVaOs.trim() !== '' &&
      form.va.bcOs.trim() !== refraction.finalVaOs.trim(),
  }

  return (
    <section
      className="space-y-5"
      data-shortcut-dirty={visitDirty ? 'true' : 'false'}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Lượt khám
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {snapshot.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatAge(snapshot.dob)} ·{' '}
            {snapshot.gender === 'M'
              ? 'Nam'
              : snapshot.gender === 'F'
                ? 'Nữ'
                : 'Khác'}{' '}
            · {snapshot.patientCode} · {snapshot.phone}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {historyItems.length > 0 && (
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              title="Mở lịch sử khám cũ (Alt+H)"
              aria-keyshortcuts="Alt+H"
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Lịch sử khám cũ
              <KbdHint combo={COMBO_HISTORY} className="ml-1.5" />
            </button>
          )}
          <span
            className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusClass(
              status,
            )}`}
          >
            {statusLabel(status)}
          </span>
          <Link
            to="/clinic"
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            ← Hàng đợi
          </Link>
        </div>
      </div>

      {(guardianMissing || patient?.allergies) && (
        <div className="flex flex-wrap gap-2 text-xs">
          {guardianMissing && (
            <span className="rounded-lg bg-red-50 px-3 py-1.5 font-medium text-red-700">
              Thiếu người giám hộ cho trẻ &lt; 72 tháng
            </span>
          )}
          {patient?.allergies && (
            <span className="rounded-lg bg-red-600 px-3 py-1.5 font-semibold text-white">
              Dị ứng: {patient.allergies}
            </span>
          )}
        </div>
      )}

      {guardian && (
        <p className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-600 shadow-sm">
          Người giám hộ: <strong>{guardian.name}</strong> ({guardian.relation}) ·{' '}
          {guardian.phone}
        </p>
      )}

      {patient && (
        <div
          ref={adminSectionRef}
          data-visit-block="admin"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">
              Hành chính bệnh nhân
            </h2>
            <button
              type="button"
              onClick={() => setAdminOpen((value) => !value)}
              className="rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
            >
              {adminOpen ? '− Thu gọn' : 'Sửa hành chính'}
            </button>
          </div>
          {adminOpen && (
            <div className="mt-3 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm text-slate-700">
                  Dị ứng
                  <input
                    value={adminForm.allergies}
                    maxLength={500}
                    onChange={(event) =>
                      setAdminForm((current) => ({
                        ...current,
                        allergies: event.target.value,
                      }))
                    }
                    className={FIELD_CLASS}
                  />
                </label>
                <label className="text-sm text-slate-700">
                  Tiền sử bệnh nền
                  <input
                    value={adminForm.medicalHistory}
                    maxLength={1000}
                    onChange={(event) =>
                      setAdminForm((current) => ({
                        ...current,
                        medicalHistory: event.target.value,
                      }))
                    }
                    className={FIELD_CLASS}
                  />
                </label>
                <label className="text-sm text-slate-700">
                  CCCD / Định danh
                  <input
                    inputMode="numeric"
                    value={adminForm.nationalId}
                    maxLength={12}
                    onChange={(event) =>
                      setAdminForm((current) => ({
                        ...current,
                        nationalId: event.target.value,
                      }))
                    }
                    className={FIELD_CLASS}
                  />
                </label>
                <label className="text-sm text-slate-700">
                  SĐT phụ
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={adminForm.secondaryPhone}
                    maxLength={15}
                    onChange={(event) =>
                      setAdminForm((current) => ({
                        ...current,
                        secondaryPhone: event.target.value,
                      }))
                    }
                    className={FIELD_CLASS}
                  />
                </label>
                <label className="text-sm text-slate-700 sm:col-span-2">
                  Địa chỉ
                  <input
                    value={adminForm.address}
                    maxLength={200}
                    onChange={(event) =>
                      setAdminForm((current) => ({
                        ...current,
                        address: event.target.value,
                      }))
                    }
                    className={FIELD_CLASS}
                  />
                </label>
              </div>
              {adminError && (
                <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {adminError}
                </p>
              )}
              {adminMessage && (
                <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">
                  {adminMessage}
                </p>
              )}
              <button
                type="button"
                onClick={() => void handleSaveAdmin()}
                disabled={adminSaving || !online}
                title="Lưu hành chính bệnh nhân (Ctrl+S lưu mọi khối có thay đổi)"
                aria-keyshortcuts="Control+S"
                className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
              >
                {adminSaving ? 'Đang lưu…' : 'Lưu hành chính'}
                <KbdHint combo={COMBO_SAVE} className="ml-1.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {conflict && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>Hồ sơ vừa được sửa, tải bản mới.</span>
          <button
            type="button"
            onClick={() => void reloadEncounter()}
            className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-medium"
          >
            Tải bản mới
          </button>
        </div>
      )}

      {!online && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p className="font-semibold">Mất kết nối mạng</p>
          <p className="mt-1">
            Hệ thống tạm dừng, vui lòng kết nối lại. Mọi nút lưu/in đang bị khóa.
          </p>
        </div>
      )}

      {printError && (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-1.5 text-sm text-red-700"
        >
          {printError}
        </p>
      )}

      <div
        ref={clinicalSectionRef}
        data-visit-block="clinical"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <h2 className="text-base font-semibold text-slate-900">
          Khám lâm sàng
        </h2>

        <div className="mt-3 space-y-4">
          <div>
            <label
              htmlFor="chief-complaint"
              className="text-sm font-medium text-slate-700"
            >
              Lý do khám <span className="text-red-600">*</span>
            </label>
            <input
              id="chief-complaint"
              value={form.chiefComplaint}
              maxLength={300}
              onChange={(event) =>
                updateForm('chiefComplaint', event.target.value)
              }
              className={FIELD_CLASS}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="hpi"
                className="text-sm font-medium text-slate-700"
              >
                Bệnh sử
              </label>
              <textarea
                id="hpi"
                value={form.hpi}
                rows={3}
                maxLength={2000}
                onChange={(event) => updateForm('hpi', event.target.value)}
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="history"
                className="text-sm font-medium text-slate-700"
              >
                Tiền sử đợt khám
              </label>
              <textarea
                id="history"
                value={form.history}
                rows={3}
                maxLength={1000}
                onChange={(event) =>
                  updateForm('history', event.target.value)
                }
                className={FIELD_CLASS}
              />
            </div>
          </div>

          <div>
            <p className="text-sm font-semibold text-slate-800">Thị lực (VA)</p>
            <p className="text-xs text-slate-500">
              Lưu dạng chuỗi tự do ≤ 30 ký tự: 10/10, 12/10, LogMAR 0.1,
              ĐNT 0,5m, AS (+), CF 1m, HM, LP, NLP… Không nhập ngày.
            </p>
            <datalist id="va-suggestions">
              {VA_SUGGESTIONS.map((value) => (
                <option key={value} value={value} />
              ))}
            </datalist>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1 pr-2 font-medium"> </th>
                    <th className="py-1 pr-2 font-medium">OD (mắt phải)</th>
                    <th className="py-1 font-medium">OS (mắt trái)</th>
                  </tr>
                </thead>
                <tbody>
                  {([
                    { label: 'Không kính (UC)', od: 'ucOd', os: 'ucOs' },
                    { label: 'Có kính cũ (CC)', od: 'ccOd', os: 'ccOs' },
                    { label: 'Kính lỗ (PH)', od: 'phOd', os: 'phOs' },
                    { label: 'BCVA (tốt nhất)', od: 'bcOd', os: 'bcOs' },
                  ] as const).map((row) => (
                    <tr key={row.label}>
                      <td className="py-1 pr-2 text-slate-700">{row.label}</td>
                      <td className="py-1 pr-2">
                        <input
                          aria-label={`${row.label} OD`}
                          list="va-suggestions"
                          value={form.va[row.od]}
                          maxLength={30}
                          onChange={(event) =>
                            updateVa(row.od, event.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                        />
                        {row.od === 'bcOd' && bcvaDiff.od && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-amber-800">
                            <span>
                              Khác đơn kính cuối ({refraction.finalVaOd})
                            </span>
                            <button
                              type="button"
                              onClick={() => applyBcvaFromFinalRx('od')}
                              className="rounded border border-amber-300 bg-white px-1.5 py-0.5 font-medium hover:bg-amber-50"
                            >
                              Đồng bộ
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="py-1">
                        <input
                          aria-label={`${row.label} OS`}
                          list="va-suggestions"
                          value={form.va[row.os]}
                          maxLength={30}
                          onChange={(event) =>
                            updateVa(row.os, event.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                        />
                        {row.os === 'bcOs' && bcvaDiff.os && (
                          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs text-amber-800">
                            <span>
                              Khác đơn kính cuối ({refraction.finalVaOs})
                            </span>
                            <button
                              type="button"
                              onClick={() => applyBcvaFromFinalRx('os')}
                              className="rounded border border-amber-300 bg-white px-1.5 py-0.5 font-medium hover:bg-amber-50"
                            >
                              Đồng bộ
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              BCVA tự đồng bộ từ Final Rx khi ô đang trống hoặc nguồn là
              “finalRx”; nếu bác sĩ nhập tay (“manual”) thì giữ nguyên và hiện
              nhắc “Khác đơn kính cuối” để bấm Đồng bộ.
            </p>
          </div>

          <div>
            <p className="text-sm font-semibold text-slate-800">
              Nhãn áp (mmHg)
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-3">
              <div>
                <label
                  htmlFor="iop-od"
                  className="text-xs text-slate-500"
                >
                  OD
                </label>
                <input
                  id="iop-od"
                  type="number"
                  min={0}
                  max={80}
                  step="0.1"
                  value={form.iopOd}
                  onChange={(event) => updateForm('iopOd', event.target.value)}
                  className="mt-1 w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="iop-os"
                  className="text-xs text-slate-500"
                >
                  OS
                </label>
                <input
                  id="iop-os"
                  type="number"
                  min={0}
                  max={80}
                  step="0.1"
                  value={form.iopOs}
                  onChange={(event) => updateForm('iopOs', event.target.value)}
                  className="mt-1 w-28 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="iop-method"
                  className="text-xs text-slate-500"
                >
                  Phương pháp
                </label>
                <select
                  id="iop-method"
                  value={form.iopMethod}
                  onChange={(event) =>
                    updateForm('iopMethod', event.target.value)
                  }
                  className="mt-1 rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  {IOP_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {method}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {(form.iopOd.trim() !== '' &&
              (Number(form.iopOd) > 21 || Number(form.iopOd) < 6)) ||
            (form.iopOs.trim() !== '' &&
              (Number(form.iopOs) > 21 || Number(form.iopOs) < 6)) ? (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                {form.iopOd.trim() !== '' && Number(form.iopOd) > 21
                  ? `OD ${form.iopOd} mmHg (Cao). `
                  : ''}
                {form.iopOd.trim() !== '' && Number(form.iopOd) < 6
                  ? `OD ${form.iopOd} mmHg (Thấp). `
                  : ''}
                {form.iopOs.trim() !== '' && Number(form.iopOs) > 21
                  ? `OS ${form.iopOs} mmHg (Cao). `
                  : ''}
                {form.iopOs.trim() !== '' && Number(form.iopOs) < 6
                  ? `OS ${form.iopOs} mmHg (Thấp). `
                  : ''}
                Kiểm tra lại nhãn áp.
              </p>
            ) : null}
          </div>

          <div ref={examSectionRef} data-visit-block="exam">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">
                Khám thực thể
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {examUndo && (
                  <button
                    type="button"
                    onClick={undoExamCopy}
                    title="Hoàn tác thay đổi khám (Alt+U)"
                    aria-keyshortcuts="Alt+U"
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-50"
                  >
                    Hoàn tác
                    <KbdHint combo={COMBO_UNDO} className="ml-1.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={copyAllOdToOs}
                  title="Chép toàn bộ OD sang OS (Alt+O)"
                  aria-keyshortcuts="Alt+O"
                  className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
                >
                  Chép OD → OS
                  <KbdHint combo={COMBO_COPY_OD} className="ml-1.5" />
                </button>
                <button
                  type="button"
                  onClick={setAllExamNormal}
                  title="Đánh dấu tất cả bình thường (Alt+B)"
                  aria-keyshortcuts="Alt+B"
                  className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-50"
                >
                  Tất cả bình thường
                  <KbdHint combo={COMBO_NORMAL_ALL} className="ml-1.5" />
                </button>
              </div>
            </div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1 pr-2 font-medium">Bộ phận</th>
                    <th className="py-1 pr-2 font-medium">OD</th>
                    <th className="py-1 font-medium">OS</th>
                    <th className="py-1 pl-2 font-medium"> </th>
                  </tr>
                </thead>
                <tbody>
                  {EXAM_FIELDS.map((field) => (
                    <tr key={field.key}>
                      <td className="py-1 pr-2 text-slate-700">
                        {field.label}
                      </td>
                      <td className="py-1 pr-2">
                        <input
                          aria-label={`${field.label} OD`}
                          id={
                            field.key === 'eyelidLacrimal'
                              ? 'exam-od-first'
                              : undefined
                          }
                          value={form.exam.od[field.key]}
                          maxLength={500}
                          onChange={(event) =>
                            updateExam('od', field.key, event.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                        />
                      </td>
                      <td className="py-1">
                        <input
                          aria-label={`${field.label} OS`}
                          value={form.exam.os[field.key]}
                          maxLength={500}
                          onChange={(event) =>
                            updateExam('os', field.key, event.target.value)
                          }
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                        />
                      </td>
                      <td className="py-1 pl-2">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            aria-label={`${field.label} bình thường`}
                            onClick={() => setExamFieldNormal(field.key)}
                            className="rounded-lg border border-emerald-300 bg-white px-2 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-50"
                          >
                            BT
                          </button>
                          <button
                            type="button"
                            aria-label={`Chép ${field.label} OD sang OS`}
                            onClick={() => copyExamField(field.key)}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                          >
                            →
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <label className="mt-2 block text-xs text-slate-600">
              Phát hiện khác
              <textarea
                value={form.exam.otherFindings}
                rows={2}
                maxLength={2000}
                onChange={(event) => updateOtherFindings(event.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">Chẩn đoán</p>
              <button
                type="button"
                onClick={addDiagnosis}
                title="Thêm dòng chẩn đoán (Alt+G)"
                aria-keyshortcuts="Alt+G"
                className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
              >
                + Thêm chẩn đoán
                <KbdHint combo={COMBO_ADD_DIAGNOSIS} className="ml-1.5" />
              </button>
            </div>
            {form.diagnoses.length === 0 && (
              <p className="mt-2 text-sm text-slate-500">
                Chưa có chẩn đoán. Cần ít nhất 1 chẩn đoán để hoàn tất khám.
              </p>
            )}
            <ul className="mt-2 space-y-2">
              {form.diagnoses.map((diagnosis, index) => {
                const warnings = diagnosisWarnings(
                  diagnosis.code,
                  patient?.gender,
                )
                const missingPrimaryCode =
                  index === 0 &&
                  diagnosis.name.trim() !== '' &&
                  diagnosis.code.trim() === ''
                return (
                  <li key={index} className="space-y-1">
                    <div className="grid gap-2 sm:grid-cols-[6rem_1fr_8rem_auto]">
                      <input
                        aria-label={`Mã chẩn đoán ${index + 1}`}
                        placeholder="Mã ICD"
                        value={diagnosis.code}
                        maxLength={10}
                        onChange={(event) =>
                          handleDiagnosisCodeChange(
                            index,
                            event.target.value,
                          )
                        }
                        className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                      />
                      <Combobox
                        ariaLabel={`Tên chẩn đoán ${index + 1}`}
                        placeholder="Tên bệnh hoặc mã ICD (gõ không dấu)"
                        value={diagnosis.name}
                        maxLength={150}
                        className="min-w-0"
                        options={
                          icd10Ready ? searchIcd10(diagnosis.name) : []
                        }
                        getOptionId={(suggestion) =>
                          `dx-${index}-${suggestion.code}`
                        }
                        getOptionLabel={(suggestion) =>
                          `${suggestion.code} · ${suggestion.name}`
                        }
                        renderOption={(suggestion) => (
                          <>
                            <span className="font-medium">
                              {suggestion.code} · {suggestion.name}
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {suggestion.blockName} ·{' '}
                              {suggestion.chapterName}
                            </span>
                          </>
                        )}
                        onValueChange={(value) =>
                          handleDiagnosisNameChange(index, value)
                        }
                        onSelect={(suggestion) =>
                          handleDiagnosisSelect(index, suggestion)
                        }
                        emptyText={
                          !icd10Ready
                            ? 'Đang tải danh mục ICD-10…'
                            : diagnosis.name.trim().length < 2
                              ? 'Gõ ít nhất 2 ký tự để tìm ICD-10.'
                              : 'Không có mã khớp — gõ tự do vẫn lưu được.'
                        }
                      />
                      <select
                        aria-label={`Mắt chẩn đoán ${index + 1}`}
                        value={diagnosis.eye}
                        onChange={(event) =>
                          updateDiagnosis(index, {
                            eye: event.target.value as Eye,
                          })
                        }
                        className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                      >
                        {EYE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removeDiagnosis(index)}
                        className="rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 transition hover:bg-red-50"
                      >
                        Xóa
                      </button>
                    </div>
                    {(missingPrimaryCode || warnings.length > 0) && (
                      <ul className="space-y-0.5 pl-1 text-xs text-amber-700">
                        {missingPrimaryCode && (
                          <li>
                            Chẩn đoán chính chưa gắn mã ICD-10 (cảnh báo
                            mềm, không chặn hoàn tất khám).
                          </li>
                        )}
                        {warnings.map((warning, warningIndex) => (
                          <li key={warningIndex}>{warning}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="treatment-plan"
                className="text-sm font-medium text-slate-700"
              >
                Hướng xử trí &amp; Tư vấn
              </label>
              <textarea
                id="treatment-plan"
                value={form.treatmentPlan}
                rows={3}
                maxLength={2000}
                onChange={(event) =>
                  updateForm('treatmentPlan', event.target.value)
                }
                className={FIELD_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="follow-up"
                className="text-sm font-medium text-slate-700"
              >
                Hẹn tái khám
              </label>
              <input
                id="follow-up"
                type="date"
                value={form.followUpDate}
                onChange={(event) =>
                  updateForm('followUpDate', event.target.value)
                }
                className={FIELD_CLASS}
              />
              <label
                htmlFor="follow-up-note"
                className="mt-2 block text-sm font-medium text-slate-700"
              >
                Ghi chú hẹn tái khám
              </label>
              <input
                id="follow-up-note"
                value={form.followUpNote}
                maxLength={300}
                onChange={(event) =>
                  updateForm('followUpNote', event.target.value)
                }
                placeholder="Ví dụ: mang theo đơn kính cũ"
                className={FIELD_CLASS}
              />
              <label
                htmlFor="weight-kg"
                className="mt-3 block text-sm font-medium text-slate-700"
              >
                Cân nặng (kg)
                {isGuardianRequired(snapshot.dob) && (
                  <span className="text-red-600">
                    {' '}
                    * bắt buộc khi kê đơn cho trẻ &lt; 72 tháng
                  </span>
                )}
              </label>
              <input
                id="weight-kg"
                type="number"
                min={0.1}
                max={250}
                step="0.1"
                value={form.weightKg}
                onChange={(event) => updateForm('weightKg', event.target.value)}
                className={FIELD_CLASS}
              />
            </div>
          </div>

          <div className="rounded-xl border-2 border-dashed border-amber-400 bg-amber-50/60 p-3">
            <label
              htmlFor="internal-doctor-note"
              className="text-sm font-semibold text-amber-900"
            >
              Ghi chú nội bộ — không in, không hiện trên Cổng tra cứu
            </label>
            <textarea
              id="internal-doctor-note"
              value={form.internalDoctorNote}
              rows={3}
              maxLength={2000}
              onChange={(event) =>
                updateForm('internalDoctorNote', event.target.value)
              }
              className="mt-1 w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
            />
          </div>
        </div>

        {saveError && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {saveError}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {savedAt && (
            <span className="text-xs text-slate-500">{savedAt}</span>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving || !online}
            title="Lưu khối lâm sàng (Ctrl+S lưu mọi khối có thay đổi)"
            aria-keyshortcuts="Control+S"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {saving ? 'Đang lưu…' : 'Lưu'}
            <KbdHint combo={COMBO_SAVE} className="ml-1.5" />
          </button>
          <button
            type="button"
            onClick={() => setCompleteConfirmOpen(true)}
            disabled={
              saving || !online || status === 'completed' || status === 'cancelled'
            }
            title="Hoàn tất ca khám (Ctrl+Enter) — có bước xác nhận"
            aria-keyshortcuts="Control+Enter"
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50"
          >
            Hoàn tất khám
            <KbdHint combo={COMBO_COMPLETE} className="ml-1.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleCancel()}
            disabled={saving || !online || status === 'cancelled'}
            className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
          >
            Hủy lượt khám
          </button>
          <button
            type="button"
            onClick={() => void handlePrintMedicalRecord()}
            disabled={saving || printingRecord || !online}
            title="In bệnh án A4 (Alt+I)"
            aria-keyshortcuts="Alt+I"
            className="rounded-xl border border-teal-300 bg-white px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
          >
            {printingRecord ? 'Đang in…' : 'In bệnh án (A4)'}
            <KbdHint combo={COMBO_PRINT_RECORD} className="ml-1.5" />
          </button>
          <button
            type="button"
            onClick={() => void handlePrintAll()}
            disabled={saving || printingAll || !online}
            title="In trọn bộ A4 (Ctrl+P)"
            aria-keyshortcuts="Control+P"
            className="rounded-xl border border-teal-300 bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            {printingAll ? 'Đang in…' : 'In trọn bộ (A4)'}
            <KbdHint combo={COMBO_PRINT_ALL} className="ml-1.5" />
          </button>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={printInternalCopy}
              onChange={(event) => setPrintInternalCopy(event.target.checked)}
            />
            Bản lưu nội bộ (hiện đủ 9 bộ phận, kể cả “Chưa khám”)
          </label>
        </div>
      </div>

      <div
        ref={refractionSectionRef}
        data-visit-block="refraction"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Khúc xạ
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Old Rx → Objective → Final Rx. Lưu vào document riêng nên KTV
              khúc xạ và bác sĩ không đè nhau.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleLoadOldRx()}
            title="Tải Old Rx từ lần khám gần nhất (Alt+T)"
            aria-keyshortcuts="Alt+T"
            className="rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
          >
            Tải Old Rx từ lần gần nhất
            <KbdHint combo={COMBO_OLD_RX} className="ml-1.5" />
          </button>
        </div>

        {refractionConflict && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <span>Khúc xạ vừa được sửa ở nơi khác, tải bản mới.</span>
            <button
              type="button"
              onClick={() => void reloadRefraction()}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1 font-medium"
            >
              Tải bản mới
            </button>
          </div>
        )}

        <div className="mt-4 space-y-5">
          <section className="rounded-xl bg-slate-50 p-3">
            <button
              type="button"
              onClick={() => setOldRxOpen((value) => !value)}
              className="text-sm font-semibold text-slate-800 hover:underline"
            >
              {oldRxOpen ? '−' : '+'} 1. Old Rx (kính cũ)
            </button>
            {oldRxOpen && (
            <div className="mt-2">
              <EyeInputs
                od={refraction.oldOd}
                os={refraction.oldOs}
                idPrefix="refraction-old"
                onChange={(eye, field, value) =>
                  updateRefractionEye(
                    eye === 'od' ? 'oldOd' : 'oldOs',
                    field,
                    value,
                  )
                }
              />
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <label className="text-xs text-slate-600">
                  ADD OD
                  <input
                    type="number"
                    step="0.25"
                    min={ADD_MIN}
                    max={4}
                    value={refraction.oldAddOd}
                    onChange={(event) =>
                      updateRefraction('oldAddOd', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  ADD OS
                  <input
                    type="number"
                    step="0.25"
                    min={ADD_MIN}
                    max={4}
                    value={refraction.oldAddOs}
                    onChange={(event) =>
                      updateRefraction('oldAddOs', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  PD xa (mm)
                  <input
                    type="number"
                    step="0.5"
                    min={40}
                    max={80}
                    value={refraction.oldPd}
                    onChange={(event) =>
                      updateRefraction('oldPd', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  PD gần (mm)
                  <input
                    type="number"
                    step="0.5"
                    min={38}
                    max={78}
                    value={refraction.oldPdNear}
                    onChange={(event) =>
                      updateRefraction('oldPdNear', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <label className="text-xs text-slate-600">
                  VA kính cũ OD
                  <input
                    list="va-suggestions"
                    value={refraction.oldVaOd}
                    maxLength={30}
                    onChange={(event) =>
                      updateRefraction('oldVaOd', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  VA kính cũ OS
                  <input
                    list="va-suggestions"
                    value={refraction.oldVaOs}
                    maxLength={30}
                    onChange={(event) =>
                      updateRefraction('oldVaOs', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
              </div>
              <label className="mt-2 block text-xs text-slate-600">
                Ghi chú kính cũ (không tự chép từ lần trước)
                <input
                  value={refraction.oldNote}
                  maxLength={500}
                  onChange={(event) =>
                    updateRefraction('oldNote', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              {(refraction.oldPrismOdPower.trim() !== '' ||
                refraction.oldPrismOsPower.trim() !== '') && (
                <p className="mt-2 rounded-lg bg-white px-2 py-1.5 text-xs text-slate-600">
                  <span className="font-medium">Lăng kính kính cũ:</span> OD{' '}
                  {prismText(
                    refraction.oldPrismOdPower,
                    refraction.oldPrismOdBase,
                  )}{' '}
                  · OS{' '}
                  {prismText(
                    refraction.oldPrismOsPower,
                    refraction.oldPrismOsBase,
                  )}
                </p>
              )}
            </div>
            )}
          </section>

          <section className="rounded-xl bg-slate-50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setObjectiveOpen((value) => !value)}
                className="text-sm font-semibold text-slate-800 hover:underline"
              >
                {objectiveOpen ? '−' : '+'} 2. Objective (khúc xạ khách quan)
              </button>
              <select
                aria-label="Phương pháp đo khách quan"
                value={refraction.objMethod}
                onChange={(event) =>
                  updateRefraction(
                    'objMethod',
                    event.target.value as ObjectiveRefraction['method'] | '',
                  )
                }
                className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              >
                <option value="">— Chưa đo —</option>
                <option value="autorefractor">AutoRef</option>
                <option value="retinoscopy">Retinoscopy</option>
                <option value="cycloplegic">Cycloplegic (liệt điều tiết)</option>
                <option value="other">Khác</option>
              </select>
            </div>
            {objectiveOpen && (
              <div className="mt-2">
                {refraction.objMethod === 'cycloplegic' && (
                  <label className="mb-2 block text-xs text-slate-600">
                    Tên thuốc liệt điều tiết
                    <input
                      value={refraction.objCycloplegicAgent}
                      maxLength={120}
                      onChange={(event) =>
                        updateRefraction(
                          'objCycloplegicAgent',
                          event.target.value,
                        )
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                )}
                <EyeInputs
                  od={refraction.objOd}
                  os={refraction.objOs}
                  idPrefix="refraction-objective"
                  onChange={(eye, field, value) =>
                    updateRefractionEye(
                      eye === 'od' ? 'objOd' : 'objOs',
                      field,
                      value,
                    )
                  }
                />
              </div>
            )}
          </section>

          <section className="rounded-xl bg-slate-50 p-3">
            <button
              type="button"
              onClick={() => setSubjectiveOpen((value) => !value)}
              className="text-sm font-semibold text-slate-800 hover:underline"
            >
              {subjectiveOpen ? '−' : '+'} 3. Subjective (thử kính chủ quan)
            </button>
            {subjectiveOpen && (
              <div className="mt-2">
                <EyeInputs
                  od={refraction.subjOd}
                  os={refraction.subjOs}
                  idPrefix="refraction-subjective"
                  onChange={(eye, field, value) =>
                    updateRefractionEye(
                      eye === 'od' ? 'subjOd' : 'subjOs',
                      field,
                      value,
                    )
                  }
                />
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <label className="text-xs text-slate-600">
                    VA thử kính OD
                    <input
                      list="va-suggestions"
                      value={refraction.subjVaOd}
                      maxLength={30}
                      onChange={(event) =>
                        updateRefraction('subjVaOd', event.target.value)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    VA thử kính OS
                    <input
                      list="va-suggestions"
                      value={refraction.subjVaOs}
                      maxLength={30}
                      onChange={(event) =>
                        updateRefraction('subjVaOs', event.target.value)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                </div>
                <label className="mt-2 block text-xs text-slate-600">
                  Ghi chú thử kính (trialNote)
                  <input
                    value={refraction.trialNote}
                    maxLength={500}
                    placeholder="Ví dụ: Hạ 0.50D để dễ thích nghi"
                    onChange={(event) =>
                      updateRefraction('trialNote', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-teal-200 bg-teal-50/40 p-3">
            <button
              type="button"
              onClick={() => setFinalRxOpen((value) => !value)}
              className="text-sm font-semibold text-slate-800 hover:underline"
            >
              {finalRxOpen ? '−' : '+'} 4. Final Rx (đơn kính cuối)
            </button>
            {finalRxOpen && (
            <>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-slate-600">
                Loại tròng
                <select
                  aria-label="Loại tròng"
                  value={refraction.lensType}
                  onChange={(event) =>
                    updateRefraction(
                      'lensType',
                      event.target.value as LensType,
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  {LENS_TYPES.map((value) => (
                    <option key={value} value={value}>
                      {LENS_TYPE_LABELS[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-600">
                Tên dòng tròng (nếu có)
                <input
                  value={refraction.lensTypeNote}
                  maxLength={120}
                  onChange={(event) =>
                    updateRefraction('lensTypeNote', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
            </div>

            <div className="mt-2">
              <EyeInputs
                od={refraction.finalOd}
                os={refraction.finalOs}
                idPrefix="refraction-final"
                onChange={(eye, field, value) =>
                  updateRefractionEye(
                    eye === 'od' ? 'finalOd' : 'finalOs',
                    field,
                    value,
                  )
                }
              />
            </div>

            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {rxVisibility.add !== 'hidden' && (
                <>
                  <label className="text-xs text-slate-600">
                    ADD OD
                    {rxVisibility.add === 'required' && (
                      <span className="text-red-600"> *</span>
                    )}
                    <input
                      type="number"
                      step="0.25"
                      min={ADD_MIN}
                      max={4}
                      value={refraction.finalAddOd}
                      onChange={(event) =>
                        updateRefraction('finalAddOd', event.target.value)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                  <label className="text-xs text-slate-600">
                    ADD OS
                    {rxVisibility.add === 'required' && (
                      <span className="text-red-600"> *</span>
                    )}
                    <input
                      type="number"
                      step="0.25"
                      min={ADD_MIN}
                      max={4}
                      value={refraction.finalAddOs}
                      onChange={(event) =>
                        updateRefraction('finalAddOs', event.target.value)
                      }
                      className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                    />
                  </label>
                </>
              )}
              {rxVisibility.pd !== 'hidden' && (
                <label className="text-xs text-slate-600">
                  PD xa (mm)
                  <input
                    type="number"
                    step="0.5"
                    min={40}
                    max={80}
                    value={refraction.finalPdFar}
                    onChange={(event) =>
                      updateRefraction('finalPdFar', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
              )}
              {rxVisibility.pd === 'both' && (
                <label className="text-xs text-slate-600">
                  PD gần (mm)
                  <input
                    type="number"
                    step="0.5"
                    min={38}
                    max={78}
                    value={refraction.finalPdNear}
                    onChange={(event) =>
                      updateRefraction('finalPdNear', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
              )}
              <label className="text-xs text-slate-600">
                VA sau kính OD
                <input
                  list="va-suggestions"
                  value={refraction.finalVaOd}
                  maxLength={30}
                  onChange={(event) =>
                    updateRefraction('finalVaOd', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                VA sau kính OS
                <input
                  list="va-suggestions"
                  value={refraction.finalVaOs}
                  maxLength={30}
                  onChange={(event) =>
                    updateRefraction('finalVaOs', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              VA sau kính dùng cùng định dạng tự do ≤ 30 ký tự như Khối C
              (10/10, ĐNT 0,5m, AS (+), CF 1m…); có gợi ý nhanh khi bấm vào ô.
            </p>

            {rxVisibility.prism && (
              <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
                <button
                  type="button"
                  onClick={() => setPrismOpen((value) => !value)}
                  className="text-xs font-medium text-teal-800 hover:underline"
                >
                  {prismOpen
                    ? '− Ẩn lăng kính (Prism)'
                    : '+ Thêm lăng kính (Prism)'}
                </button>
                {prismOpen && (
                  <div className="mt-2 space-y-2">
                    <p className="text-xs text-slate-500">
                      Công suất {PRISM_MIN}..20 Δ, bước 0.25; gốc BI/BO/BU/BD.
                      Không cộng dồn vào SPH/CYL.
                    </p>
                    {(['od', 'os'] as const).map((side) => {
                      const power =
                        side === 'od'
                          ? refraction.prismOdPower
                          : refraction.prismOsPower
                      const base =
                        side === 'od'
                          ? refraction.prismOdBase
                          : refraction.prismOsBase
                      const warn =
                        parseNumberInput(power) !== null &&
                        (parseNumberInput(power) as number) > PRISM_WARN
                      return (
                        <div
                          key={side}
                          className="grid grid-cols-[3.5rem_1fr_6rem] items-center gap-2"
                        >
                          <span className="text-xs font-medium text-slate-600">
                            {side === 'od' ? 'OD' : 'OS'}
                          </span>
                          <input
                            aria-label={`Prism power ${side.toUpperCase()}`}
                            type="number"
                            step="0.25"
                            min={PRISM_MIN}
                            max={20}
                            placeholder="Δ"
                            value={power}
                            onChange={(event) =>
                              updateRefraction(
                                side === 'od'
                                  ? 'prismOdPower'
                                  : 'prismOsPower',
                                event.target.value,
                              )
                            }
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          />
                          <select
                            aria-label={`Prism base ${side.toUpperCase()}`}
                            value={base}
                            onChange={(event) =>
                              updateRefraction(
                                side === 'od'
                                  ? 'prismOdBase'
                                  : 'prismOsBase',
                                event.target.value as PrismBase | '',
                              )
                            }
                            className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                          >
                            <option value="">— Gốc —</option>
                            {PRISM_BASES.map((option) => (
                              <option key={option} value={option}>
                                {option}
                              </option>
                            ))}
                          </select>
                          {warn && (
                            <p className="col-span-3 text-xs text-amber-700">
                              Công suất &gt; {PRISM_WARN} Δ — kiểm tra lại chỉ
                              định lăng kính.
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {rxVisibility.contactLens && (
              <div className="mt-2 grid grid-cols-2 gap-2 rounded-lg border border-teal-200 bg-white p-2 sm:grid-cols-3">
                <label className="text-xs text-slate-600">
                  BC OD (mm)
                  <input
                    type="number"
                    step="0.1"
                    value={refraction.contactBcOd}
                    onChange={(event) =>
                      updateRefraction('contactBcOd', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  BC OS (mm)
                  <input
                    type="number"
                    step="0.1"
                    value={refraction.contactBcOs}
                    onChange={(event) =>
                      updateRefraction('contactBcOs', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Hãng
                  <input
                    value={refraction.contactBrand}
                    maxLength={80}
                    onChange={(event) =>
                      updateRefraction('contactBrand', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  DIA OD (mm)
                  <input
                    type="number"
                    step="0.1"
                    value={refraction.contactDiaOd}
                    onChange={(event) =>
                      updateRefraction('contactDiaOd', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  DIA OS (mm)
                  <input
                    type="number"
                    step="0.1"
                    value={refraction.contactDiaOs}
                    onChange={(event) =>
                      updateRefraction('contactDiaOs', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
                <label className="text-xs text-slate-600">
                  Lịch đeo
                  <input
                    value={refraction.contactWear}
                    maxLength={120}
                    onChange={(event) =>
                      updateRefraction('contactWear', event.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </label>
              </div>
            )}

            <label className="mt-2 block text-xs text-slate-600">
              Hướng dẫn sử dụng kính
              <textarea
                value={refraction.instructions}
                rows={2}
                maxLength={500}
                onChange={(event) =>
                  updateRefraction('instructions', event.target.value)
                }
                className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
              />
            </label>
            </>
            )}
          </section>
        </div>

        {refractionError && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {refractionError}
          </p>
        )}
        {refractionMessage && (
          <p className="mt-3 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">
            {refractionMessage}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {refractionSavedAt && (
            <span className="text-xs text-slate-500">{refractionSavedAt}</span>
          )}
          <button
            type="button"
            onClick={() => void handleSaveRefraction()}
            disabled={refractionSaving || printingRx || !online}
            title="Lưu khối khúc xạ (Ctrl+S lưu mọi khối có thay đổi)"
            aria-keyshortcuts="Control+S"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {refractionSaving ? 'Đang lưu…' : 'Lưu khúc xạ'}
            <KbdHint combo={COMBO_SAVE} className="ml-1.5" />
          </button>
          <button
            type="button"
            onClick={() => void handlePrintRx()}
            disabled={refractionSaving || printingRx || !online}
            title="In đơn kính A4 (Alt+K)"
            aria-keyshortcuts="Alt+K"
            className="rounded-xl border border-teal-300 bg-white px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
          >
            {printingRx ? 'Đang in…' : 'In đơn kính (A4)'}
            <KbdHint combo={COMBO_PRINT_GLASSES} className="ml-1.5" />
          </button>
        </div>
      </div>

      {staffClaim && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Link &amp; Mã QR tra cứu
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Tạo link riêng cho lượt khám này (không phụ thuộc nút In A4).
                URL chỉ chứa <code className="font-mono">#/lookup?t=…</code>.
              </p>
            </div>
            {shareExpiresAt && (
              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800">
                Hiệu lực đến {shareExpiresAt.toLocaleDateString('vi-VN')}
              </span>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600">
              Hiệu lực:
            </span>
            {([7, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                aria-pressed={tokenDays === days}
                onClick={() => setTokenDays(days)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  tokenDays === days
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {days} ngày
              </button>
            ))}
            {hasRefractionData && (
              <button
                type="button"
                aria-pressed={tokenDays === 90}
                onClick={() => setTokenDays(90)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                  tokenDays === 90
                    ? 'border-teal-700 bg-teal-700 text-white'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                90 ngày (có đơn kính)
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              disabled={sharing || !online}
              title="Tạo/gia hạn và copy link QR theo TTL đang chọn (Alt+Q)"
              aria-keyshortcuts="Alt+Q"
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {sharing ? 'Đang tạo link…' : 'Tạo link mới / gia hạn'}
              <KbdHint combo={COMBO_QR} className="ml-1.5" />
            </button>
          </div>

          {!online && (
            <p className="mt-2 text-xs font-medium text-red-700">
              Cần kết nối mạng để tạo/gia hạn link QR.
            </p>
          )}
          {shareError && (
            <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {shareError}
            </p>
          )}
          {shareMessage && (
            <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-800">
              {shareMessage}
            </p>
          )}
          {shareLink && (
            <input
              readOnly
              aria-label="Link QR tra cứu"
              value={shareLink}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-2 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-700"
            />
          )}

          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Link đang hoạt động ({shareTokens.length})
            </p>
            {shareTokens.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">
                Chưa có link tra cứu còn hiệu lực cho lượt khám này.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {shareTokens.map((token) => (
                  <li
                    key={token.id}
                    className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <code className="font-mono text-xs text-slate-700">
                      {token.id.slice(0, 12)}…
                    </code>
                    <span className="text-xs text-slate-500">
                      {formatTokenExpiryCountdown(token.expiresAt.toDate())}
                    </span>
                    <span className="ml-auto flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleCopyToken(token.id)}
                        className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
                      >
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRevokeToken(token.id)}
                        disabled={revokingTokenId === token.id || !online}
                        className="rounded-lg border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        {revokingTokenId === token.id ? 'Đang thu hồi…' : 'Thu hồi'}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <div
        ref={prescriptionSectionRef}
        data-visit-block="prescription"
        className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Đơn thuốc
          </h2>
          <button
            type="button"
            id="rx-add-row"
            onClick={addRxRow}
            title="Thêm dòng thuốc (Alt+M)"
            aria-keyshortcuts="Alt+M"
            className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
          >
            + Thêm thuốc
            <KbdHint combo={COMBO_ADD_MEDICATION} className="ml-1.5" />
          </button>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          Chọn từ danh mục hoặc gõ tên thuốc ngoài danh mục. Đơn lưu atomic vào
          1 document; chỉ bác sĩ có quyền ghi. Bệnh nhi &lt; 72 tháng bắt buộc
          nhập cân nặng ở khối Khám lâm sàng trước khi lưu đơn.
        </p>

        {medicinesError && (
          <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            {medicinesError} — vẫn có thể nhập tên thuốc tự do.
          </p>
        )}

        {rxRows.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">
            Chưa có thuốc trong đơn.
          </p>
        )}

        <ul className="mt-3 space-y-3">
          {rxRows.map((row, index) => (
            <li
              key={row.lineId}
              className="rounded-xl border border-slate-200 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">
                  Thuốc {index + 1}
                </p>
                <button
                  type="button"
                  onClick={() => removeRxRow(row.lineId)}
                  className="rounded-lg border border-red-200 bg-white px-2 py-0.5 text-xs font-medium text-red-700 transition hover:bg-red-50"
                >
                  Xóa dòng
                </button>
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <div className="flex items-start gap-1">
                  <Combobox
                    ariaLabel={`Tên thuốc ${index + 1}`}
                    inputId={
                      index === rxRows.length - 1 ? 'rx-name-last' : undefined
                    }
                    placeholder="Tên thuốc (gõ không dấu để tìm)"
                    value={row.name}
                    maxLength={150}
                    className="min-w-0 flex-1"
                    options={searchMedicines(row.name, medicines)}
                    getOptionId={(medicine) =>
                      `rx-med-${row.lineId}-${medicine.id}`
                    }
                    getOptionLabel={(medicine) => medicine.name}
                    renderOption={(medicine) => {
                      const lines = medicineOptionLines(medicine)
                      return (
                        <>
                          <span className="flex flex-wrap items-center gap-1.5 font-medium">
                            {lines.primary}
                            {medicine.needsReview && (
                              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                                Chưa rà
                              </span>
                            )}
                          </span>
                          {lines.secondary !== '' && (
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {lines.secondary}
                            </span>
                          )}
                        </>
                      )
                    }}
                    onValueChange={(value) =>
                      handleRxNameChange(row.lineId, value)
                    }
                    onSelect={(medicine) =>
                      handleRxMedicineSelect(row.lineId, medicine)
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setCatalogLineId(row.lineId)}
                    className="shrink-0 rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Chọn từ danh mục
                  </button>
                </div>
                <input
                  aria-label={`Hoạt chất ${index + 1}`}
                  placeholder="Hoạt chất"
                  value={row.activeIngredient}
                  maxLength={150}
                  onChange={(event) =>
                    updateRxRow(row.lineId, {
                      activeIngredient: event.target.value,
                    })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <select
                  aria-label={`Đường dùng ${index + 1}`}
                  value={row.eye}
                  onChange={(event) =>
                    updateRxRow(row.lineId, {
                      eye: event.target.value as PrescriptionRoute,
                    })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  {RX_ROUTE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={`Liều dùng ${index + 1}`}
                  placeholder="Liều (1 giọt, 1 viên…)"
                  value={row.dosage}
                  maxLength={50}
                  onChange={(event) =>
                    updateRxRow(row.lineId, { dosage: event.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <input
                  aria-label={`Tần suất ${index + 1}`}
                  placeholder="Tần suất (4 lần/ngày…)"
                  value={row.frequency}
                  maxLength={80}
                  onChange={(event) =>
                    updateRxRow(row.lineId, { frequency: event.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    aria-label={`Số ngày ${index + 1}`}
                    type="number"
                    min={1}
                    max={365}
                    placeholder="Số ngày"
                    value={row.durationDays}
                    onChange={(event) =>
                      updateRxRow(row.lineId, {
                        durationDays: event.target.value,
                      })
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                  <input
                    aria-label={`Số lượng ${index + 1}`}
                    type="number"
                    min={1}
                    max={999}
                    step="0.5"
                    placeholder="SL"
                    value={row.quantity}
                    onChange={(event) =>
                      updateRxRow(row.lineId, { quantity: event.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                  <input
                    aria-label={`Đơn vị ${index + 1}`}
                    placeholder="Đơn vị"
                    value={row.unit}
                    maxLength={30}
                    onChange={(event) =>
                      updateRxRow(row.lineId, { unit: event.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                </div>
                <input
                  aria-label={`Hướng dẫn ${index + 1}`}
                  placeholder="Hướng dẫn cụ thể"
                  value={row.instruction}
                  maxLength={200}
                  onChange={(event) =>
                    updateRxRow(row.lineId, { instruction: event.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm sm:col-span-2"
                />
              </div>
              {isOutsideCatalog(row) && (
                <p className="mt-2">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                    Ngoài danh mục
                  </span>
                </p>
              )}
              {row.name.trim() !== '' && (
                <ul className="mt-2 space-y-0.5 text-xs text-red-700">
                  {Object.values(validatePrescriptionLine(row))
                    .filter(Boolean)
                    .map((message, errorIndex) => (
                      <li key={errorIndex}>• {message}</li>
                    ))}
                </ul>
              )}
            </li>
          ))}
        </ul>

        <MedicineCatalogDialog
          open={catalogLineId !== null}
          medicines={medicines}
          onSelect={(medicine) => {
            if (catalogLineId) {
              handleRxMedicineSelect(catalogLineId, medicine)
            }
          }}
          onClose={() => setCatalogLineId(null)}
        />

        <label className="mt-3 block text-sm font-medium text-slate-700">
          Lời dặn chung
          <textarea
            value={generalAdvice}
            rows={3}
            maxLength={1000}
            placeholder="Ví dụ: Uống nhiều nước, không dụi mắt, tái khám nếu đau."
            onChange={(event) => updateGeneralAdvice(event.target.value)}
            className={FIELD_CLASS}
          />
          <span className="mt-1 block text-xs text-slate-500">
            Tối đa 1000 ký tự. In ở mục “Lời dặn chung” trên Đơn thuốc.
          </span>
        </label>

        {rxError && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {rxError}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {rxSavedAt && (
            <span className="text-xs text-slate-500">{rxSavedAt}</span>
          )}
          <button
            type="button"
            onClick={() => void handleSavePrescription()}
            disabled={rxSaving || !online}
            title="Lưu đơn thuốc (Ctrl+S lưu mọi khối có thay đổi)"
            aria-keyshortcuts="Control+S"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {rxSaving ? 'Đang lưu đơn…' : 'Lưu đơn thuốc'}
            <KbdHint combo={COMBO_SAVE} className="ml-1.5" />
          </button>
          <button
            type="button"
            onClick={() => void handlePrintPrescription()}
            disabled={rxSaving || printingPrescription || !online}
            title="In đơn thuốc A4 (Alt+P)"
            aria-keyshortcuts="Alt+P"
            className="rounded-xl border border-teal-300 bg-white px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
          >
            {printingPrescription ? 'Đang in…' : 'In đơn thuốc (A4)'}
            <KbdHint combo={COMBO_PRINT_RX} className="ml-1.5" />
          </button>
        </div>
      </div>
      {historyOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Lịch sử khám cũ"
        >
          <button
            type="button"
            aria-label="Đóng lịch sử khám cũ"
            onClick={() => setHistoryOpen(false)}
            className="absolute inset-0 bg-slate-900/40"
          />
          <aside className="relative flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-4 shadow-2xl sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  Lịch sử khám cũ
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Tối đa 5 lần khám gần nhất trước lượt này, ngày giảm dần.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Đóng
              </button>
            </div>

            <ul className="mt-4 space-y-3">
              {historyRows.map((row, index) => (
                <li
                  key={`${row.visitDate}-${index}`}
                  className="rounded-xl border border-slate-200 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-900">
                      {formatPrintDate(row.visitDate)}
                    </p>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                      {row.lensType
                        ? (LENS_TYPE_LABELS[row.lensType] ?? row.lensType)
                        : '—'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    <span className="font-medium">Chẩn đoán chính:</span>{' '}
                    {row.diagnosis || '—'}
                  </p>
                  <p className="mt-1 text-xs text-slate-700">
                    <span className="font-medium">Final Rx:</span> OD{' '}
                    {shortEyeRx(row.finalRx?.od)} · OS{' '}
                    {shortEyeRx(row.finalRx?.os)}
                  </p>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}
      {completeConfirmOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận hoàn tất ca khám"
        >
          <button
            type="button"
            aria-label="Đóng hộp thoại xác nhận hoàn tất"
            onClick={() => setCompleteConfirmOpen(false)}
            className="absolute inset-0 bg-slate-900/40"
          />
          <div className="relative w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
            <h2 className="text-lg font-bold text-slate-900">
              Hoàn tất ca khám?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              Hồ sơ sẽ chuyển sang trạng thái “Đã hoàn tất”. Bạn vẫn có thể in
              lại bệnh án, đơn kính và đơn thuốc sau khi hoàn tất.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompleteConfirmOpen(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompleteConfirmOpen(false)
                  void handleComplete()
                }}
                className="rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800"
              >
                Hoàn tất khám
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}

export function ClinicPage() {
  const { encounterId } = useParams()
  const [searchParams] = useSearchParams()

  if (!encounterId || encounterId === 'new') {
    return (
      <ReceptionView
        appointmentId={searchParams.get('appointmentId')}
        initialPhone={searchParams.get('phone') ?? ''}
        initialName={searchParams.get('name') ?? ''}
      />
    )
  }

  return <VisitWorkspace encounterId={encounterId} />
}
