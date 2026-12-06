import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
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
  normalizeSearchName,
  PRISM_BASES,
  PRISM_MIN,
  PRISM_WARN,
  refractionWarnings,
  removePrescriptionLine,
  validateEncounterVitals,
  validatePatientDraft,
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
}

function EyeInputs({ od, os, onChange }: EyeInputsProps) {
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
          className="text-sm font-semibold text-slate-800"
        >
          Tìm theo số điện thoại
        </label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input
            id="search-phone"
            type="tel"
            inputMode="numeric"
            value={phone}
            maxLength={15}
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
            onClick={() => {
              setShowNew(true)
              setResults(null)
              setForm((current) => ({ ...current, phone }))
            }}
            className="rounded-lg border border-teal-300 bg-white px-4 py-2 text-sm font-medium text-teal-800 transition hover:bg-teal-50"
          >
            + Bệnh nhân mới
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
            className="mt-4 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
          >
            {creating ? 'Đang tiếp nhận…' : 'Tạo hồ sơ & tiếp nhận'}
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
  const [encounter, setEncounter] = useState<EncounterWithId | null>(null)
  const [patient, setPatient] = useState<PatientWithId | null>(null)
  const [form, setForm] = useState<ExamForm | null>(null)
  const [version, setVersion] = useState(1)
  const [status, setStatus] = useState<EncounterStatus>('in_progress')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [examUndo, setExamUndo] = useState<EncounterExam | null>(null)

  const [medicines, setMedicines] = useState<MedicineWithId[]>([])
  const [medicinesError, setMedicinesError] = useState<string | null>(null)
  const [rxRows, setRxRows] = useState<RxRow[]>([])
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
  const [historyOpen, setHistoryOpen] = useState(false)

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
        setVersion(found.version ?? 1)
        setStatus(found.status)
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
          } else {
            setRefractionVersion(0)
            if (latestRx?.finalRx) {
              setRefraction((current) =>
                formFromOldFinalRx(latestRx.finalRx, current),
              )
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
    setForm((current) => (current ? { ...current, [key]: value } : current))
  }

  function updateVa(key: keyof VisualAcuity, value: string) {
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
    setForm((current) =>
      current
        ? { ...current, exam: { ...current.exam, otherFindings: value } }
        : current,
    )
  }

  function applyExamCopy(nextExam: EncounterExam) {
    if (!form) return
    setExamUndo(form.exam)
    setForm((current) => (current ? { ...current, exam: nextExam } : current))
  }

  function copyAllOdToOs() {
    if (!form) return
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
      return
    }
    applyExamCopy({ ...form.exam, os: { ...od } })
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

  function addDiagnosis() {
    setForm((current) =>
      current
        ? {
            ...current,
            diagnoses: [
              ...current.diagnoses,
              { code: '', name: '', eye: 'OU' },
            ],
          }
        : current,
    )
  }

  function removeDiagnosis(index: number) {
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
    setRxRows((current) =>
      current.map((row) => (row.lineId === lineId ? { ...row, ...patch } : row)),
    )
  }

  function handleRxNameChange(lineId: string, value: string) {
    const normalized = normalizeSearchName(value)
    const medicine = medicines.find(
      (item) => normalizeSearchName(item.name) === normalized,
    )
    setRxRows((current) =>
      current.map((row) => {
        if (row.lineId !== lineId) return row
        if (!medicine) {
          return { ...row, name: value, medicineId: null }
        }
        return {
          ...row,
          name: value,
          medicineId: medicine.id,
          activeIngredient: medicine.activeIngredient,
          unit: medicine.unit,
          dosage: row.dosage || medicine.defaultDosage,
          frequency: row.frequency || medicine.defaultFrequency,
          instruction: row.instruction || medicine.defaultInstruction,
          eye: medicine.defaultEye ?? row.eye,
        }
      }),
    )
  }

  function removeRxRow(lineId: string) {
    setRxRows((current) => removePrescriptionLine(current, lineId))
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
      diagnoses: current.diagnoses
        .filter((item) => item.name.trim() !== '')
        .map((item) => ({
          code: item.code.trim(),
          name: item.name.trim(),
          eye: item.eye,
        })),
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
  ): Promise<boolean> {
    if (!encounter) return false
    if (!online) {
      setSaveError(
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
      )
      return false
    }
    setSaving(true)
    setSaveError(null)
    setConflict(false)
    try {
      const updated = await saveEncounter(encounter.id, patch, version)
      setEncounter(updated)
      setVersion(updated.version)
      if (nextStatus) setStatus(nextStatus)
      setSavedAt(savedLabel())
      return true
    } catch (error) {
      if (error instanceof ClinicError && error.code === 'version_conflict') {
        setConflict(true)
      }
      setSaveError(errorMessage(error, 'Không lưu được hồ sơ.'))
      return false
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveAdmin() {
    if (!patient) return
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
    } catch (error) {
      setAdminError(errorMessage(error, 'Không lưu được hành chính bệnh nhân.'))
    } finally {
      setAdminSaving(false)
    }
  }

  async function handleSave() {
    if (!form) return
    const iopOd = form.iopOd.trim() === '' ? null : Number(form.iopOd)
    const iopOs = form.iopOs.trim() === '' ? null : Number(form.iopOs)
    const vitalsErrors = validateEncounterVitals({
      va: form.va,
      iop: { od: iopOd, os: iopOs },
    })
    if (Object.keys(vitalsErrors).length > 0) {
      setSaveError(vitalsErrors.va ?? vitalsErrors.iop ?? 'Dữ liệu chưa hợp lệ.')
      return
    }
    if (form.weightKg.trim() !== '' && !isValidWeightKg(Number(form.weightKg))) {
      setSaveError('Cân nặng phải > 0 và ≤ 250 kg (tối đa 1 chữ số thập phân).')
      return
    }
    await persist(buildPatch(form))
  }

  async function handleComplete() {
    if (!form || !encounter) return
    const diagnoses = form.diagnoses.filter(
      (item) => item.name.trim().length >= 2,
    )
    if (form.chiefComplaint.trim() === '') {
      setSaveError('Cần nhập lý do khám trước khi hoàn tất.')
      return
    }
    if (diagnoses.length === 0) {
      setSaveError('Cần ít nhất 1 chẩn đoán (tên ≥ 2 ký tự) trước khi hoàn tất.')
      return
    }

    const iopOd = form.iopOd.trim() === '' ? null : Number(form.iopOd)
    const iopOs = form.iopOs.trim() === '' ? null : Number(form.iopOs)
    const vitalsErrors = validateEncounterVitals({
      va: form.va,
      iop: { od: iopOd, os: iopOs },
    })
    if (Object.keys(vitalsErrors).length > 0) {
      setSaveError(vitalsErrors.va ?? vitalsErrors.iop ?? 'Dữ liệu chưa hợp lệ.')
      return
    }
    if (form.weightKg.trim() !== '' && !isValidWeightKg(Number(form.weightKg))) {
      setSaveError('Cân nặng phải > 0 và ≤ 250 kg (tối đa 1 chữ số thập phân).')
      return
    }

    await persist({ ...buildPatch(form), status: 'completed' }, 'completed')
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
      setVersion(found.version ?? 1)
      setStatus(found.status)
      setConflict(false)
      setSaveError(null)
    } catch (error) {
      setSaveError(errorMessage(error, 'Không tải lại được hồ sơ.'))
    }
  }

  function updateRefraction<K extends keyof RefractionForm>(
    key: K,
    value: RefractionForm[K],
  ) {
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
    setRefraction((current) => ({
      ...current,
      [eye]: { ...current[eye], [field]: value },
    }))
  }

  async function handleLoadOldRx() {
    if (!encounter) return
    setRefractionMessage(null)
    try {
      const latest = await getOldRx(encounter.patientId)
      if (!latest?.finalRx) {
        setRefractionMessage('Chưa có đơn kính cũ để tải.')
        return
      }
      setRefraction((current) => formFromOldFinalRx(latest.finalRx, current))
      setRefractionMessage(
        `Đã tải Old Rx từ lần khám ${latest.visitDate}.`,
      )
    } catch (error) {
      setRefractionError(errorMessage(error, 'Không tải được Old Rx.'))
    }
  }

  function validateAndBuildRx(): RefractionSaveInput | null {
    if (!encounter) return null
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
      return null
    }
    return input
  }

  async function syncBcvaFromFinalRx(input: RefractionSaveInput) {
    if (!form || !encounter || !online) return
    const result = mergeBcvaFromFinalRx(form.va, input.finalRx)
    if (!result.changed) return
    try {
      const updated = await saveEncounter(
        encounter.id,
        { va: result.va },
        version,
      )
      setEncounter(updated)
      setVersion(updated.version)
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

  async function persistRefraction(): Promise<RefractionSaveInput | null> {
    if (!encounter) return null
    if (!online) {
      setRefractionError(
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
      )
      return null
    }
    const input = validateAndBuildRx()
    if (!input) return null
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
      return input
    } catch (error) {
      if (error instanceof ClinicError && error.code === 'version_conflict') {
        setRefractionConflict(true)
      }
      setRefractionError(errorMessage(error, 'Không lưu được khúc xạ.'))
      return null
    } finally {
      setRefractionSaving(false)
    }
  }

  async function handleSaveRefraction() {
    await persistRefraction()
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
      return {
        finalRx: input.finalRx,
        lensType: input.lensType,
        lensTypeNote: input.lensTypeNote ?? '',
        instructions: input.instructions,
      }
    }
    if (!encounter.hasRefraction) return null
    const saved = await getRefraction(encounter.id).catch(() => null)
    if (!saved) return null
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

  async function handlePrintMedicalRecord() {
    if (!encounter || !form) return
    setPrintError(null)
    if (!online) {
      setPrintError('Cần kết nối mạng để tạo mã QR và in bệnh án.')
      return
    }
    if (!clinicInfo) {
      setPrintError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in bệnh án thiếu header.',
      )
      return
    }
    setPrintingRecord(true)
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
      const opened = await printMedicalRecord(data)
      if (!opened) {
        setPrintError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setPrintError(errorMessage(error, 'Không in được bệnh án.'))
    } finally {
      setPrintingRecord(false)
    }
  }

  async function handlePrintPrescription() {
    if (!encounter || !form) return
    setPrintError(null)
    if (!online) {
      setPrintError('Cần kết nối mạng để tạo mã QR và in đơn thuốc.')
      return
    }
    if (!clinicInfo) {
      setPrintError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in đơn thiếu header.',
      )
      return
    }
    setPrintingPrescription(true)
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
      const opened = await printPrescription(data)
      if (!opened) {
        setPrintError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setPrintError(errorMessage(error, 'Không in được đơn thuốc.'))
    } finally {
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

  async function handleCopyShareLink() {
    if (!encounter) return
    setShareError(null)
    setShareMessage(null)
    if (!online) {
      setShareError('Cần kết nối mạng để tạo/gia hạn link QR.')
      return
    }
    if (tokenDays === 90 && !hasRefractionData) {
      setShareError('Gói 90 ngày chỉ dành cho lượt khám đã có đơn kính.')
      return
    }
    setSharing(true)
    try {
      let finalRx: FinalRefraction | null = null
      if (hasRefractionFormData(refraction)) {
        const input = await persistRefraction()
        if (!input) return
        finalRx = input.finalRx
      } else if (encounter.hasRefraction) {
        const saved = await getRefraction(encounter.id).catch(() => null)
        finalRx = saved?.finalRx ?? null
      }
      const payload = buildSharePayload(finalRx)
      if (!payload) return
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
    } catch (error) {
      setShareError(errorMessage(error, 'Không tạo được link QR.'))
    } finally {
      setSharing(false)
    }
  }

  async function handlePrintRx() {
    if (!encounter) return
    setRefractionError(null)
    setRefractionMessage(null)
    if (!online) {
      setRefractionError('Cần kết nối mạng để tạo/gia hạn link QR và in đơn.')
      return
    }
    if (!clinicInfo) {
      setRefractionError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in đơn kính thiếu header.',
      )
      return
    }
    const input = await persistRefraction()
    if (!input) return

    setPrintingRx(true)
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
      const opened = await printGlassesRx(data)
      if (!opened) {
        setRefractionError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setRefractionError(errorMessage(error, 'Không in được đơn kính.'))
    } finally {
      setPrintingRx(false)
    }
  }

  async function handlePrintAll() {
    if (!encounter || !form) return
    setPrintError(null)
    if (!online) {
      setPrintError('Cần kết nối mạng để tạo mã QR và in trọn bộ.')
      return
    }
    if (!clinicInfo) {
      setPrintError(
        clinicInfoError ??
          'Chưa có thông tin phòng khám — không in hồ sơ thiếu header.',
      )
      return
    }
    setPrintingAll(true)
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
      )
      if (!opened) {
        setPrintError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch (error) {
      setPrintError(errorMessage(error, 'Không in được trọn bộ hồ sơ.'))
    } finally {
      setPrintingAll(false)
    }
  }

  async function handleSavePrescription() {
    setRxError(null)
    if (!online) {
      setRxError(
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
      )
      return
    }
    const parsedWeight =
      form && form.weightKg.trim() !== '' ? Number(form.weightKg) : null
    if (parsedWeight !== null && !isValidWeightKg(parsedWeight)) {
      setRxError('Cân nặng phải > 0 và ≤ 250 kg (tối đa 1 chữ số thập phân).')
      return
    }
    const weightError = validatePrescriptionWeight(
      snapshot.dob,
      parsedWeight,
    )
    if (weightError) {
      setRxError(weightError)
      return
    }

    const items: PrescriptionItem[] = []
    for (const row of rxRows) {
      const name = row.name.trim()
      if (name === '') continue
      if (name.length < 2 || name.length > 150) {
        setRxError('Tên thuốc cần 2–150 ký tự.')
        return
      }
      if (row.dosage.trim() === '') {
        setRxError(`Thuốc "${name}" thiếu liều dùng.`)
        return
      }
      if (row.frequency.trim() === '') {
        setRxError(`Thuốc "${name}" thiếu tần suất.`)
        return
      }
      if (row.unit.trim() === '') {
        setRxError(`Thuốc "${name}" thiếu đơn vị.`)
        return
      }
      const quantity = Number(row.quantity)
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 999) {
        setRxError(`Thuốc "${name}" cần số lượng > 0 và ≤ 999.`)
        return
      }
      let durationDays = 0
      if (row.durationDays.trim() !== '') {
        durationDays = Number(row.durationDays)
        if (
          !Number.isInteger(durationDays) ||
          durationDays < 1 ||
          durationDays > 365
        ) {
          setRxError(`Thuốc "${name}" cần số ngày 1–365.`)
          return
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
        if (!saved) {
          setRxError('Không lưu được cân nặng trước khi kê đơn.')
          return
        }
      }
      await savePrescription(encounterId, items, generalAdvice)
      setRxSavedAt(`Đã lưu đơn lúc ${formatClockTime(new Date())}`)
    } catch (error) {
      setRxError(errorMessage(error, 'Không lưu được đơn thuốc.'))
    } finally {
      setRxSaving(false)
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
    <section className="space-y-5">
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
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Lịch sử khám cũ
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
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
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
                className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
              >
                {adminSaving ? 'Đang lưu…' : 'Lưu hành chính'}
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

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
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

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-800">
                Khám thực thể
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {examUndo && (
                  <button
                    type="button"
                    onClick={undoExamCopy}
                    className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-50"
                  >
                    Hoàn tác
                  </button>
                )}
                <button
                  type="button"
                  onClick={copyAllOdToOs}
                  className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
                >
                  Chép OD → OS
                </button>
                <button
                  type="button"
                  onClick={setAllExamNormal}
                  className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium text-emerald-800 transition hover:bg-emerald-50"
                >
                  Tất cả bình thường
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
                className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
              >
                + Thêm chẩn đoán
              </button>
            </div>
            {form.diagnoses.length === 0 && (
              <p className="mt-2 text-sm text-slate-500">
                Chưa có chẩn đoán. Cần ít nhất 1 chẩn đoán để hoàn tất khám.
              </p>
            )}
            <ul className="mt-2 space-y-2">
              {form.diagnoses.map((diagnosis, index) => (
                <li
                  key={index}
                  className="grid gap-2 sm:grid-cols-[6rem_1fr_8rem_auto]"
                >
                  <input
                    aria-label={`Mã chẩn đoán ${index + 1}`}
                    placeholder="Mã ICD"
                    value={diagnosis.code}
                    onChange={(event) =>
                      updateDiagnosis(index, { code: event.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                  <input
                    aria-label={`Tên chẩn đoán ${index + 1}`}
                    placeholder="Tên chẩn đoán"
                    value={diagnosis.name}
                    onChange={(event) =>
                      updateDiagnosis(index, { name: event.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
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
                </li>
              ))}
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
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {saving ? 'Đang lưu…' : 'Lưu'}
          </button>
          <button
            type="button"
            onClick={() => void handleComplete()}
            disabled={
              saving || !online || status === 'completed' || status === 'cancelled'
            }
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50"
          >
            Hoàn tất khám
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
            className="rounded-xl border border-teal-300 bg-white px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
          >
            {printingRecord ? 'Đang in…' : 'In bệnh án (A4)'}
          </button>
          <button
            type="button"
            onClick={() => void handlePrintAll()}
            disabled={saving || printingAll || !online}
            className="rounded-xl border border-teal-300 bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            {printingAll ? 'Đang in…' : 'In trọn bộ (A4)'}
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

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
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
            className="rounded-lg border border-teal-300 bg-white px-3 py-1.5 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
          >
            Tải Old Rx từ lần gần nhất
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
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {refractionSaving ? 'Đang lưu…' : 'Lưu khúc xạ'}
          </button>
          <button
            type="button"
            onClick={() => void handlePrintRx()}
            disabled={refractionSaving || printingRx || !online}
            className="rounded-xl border border-teal-300 bg-white px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
          >
            {printingRx ? 'Đang in…' : 'In đơn kính (A4)'}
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
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              {sharing ? 'Đang tạo link…' : 'Tạo link mới / gia hạn'}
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

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">
            Đơn thuốc
          </h2>
          <button
            type="button"
            onClick={() => setRxRows((current) => [...current, newRxRow()])}
            className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
          >
            + Thêm thuốc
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

        <datalist id="medicine-options">
          {medicines.map((medicine) => (
            <option key={medicine.id} value={medicine.name} />
          ))}
        </datalist>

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
                <input
                  aria-label={`Tên thuốc ${index + 1}`}
                  list="medicine-options"
                  placeholder="Tên thuốc"
                  value={row.name}
                  maxLength={150}
                  onChange={(event) =>
                    handleRxNameChange(row.lineId, event.target.value)
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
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
            </li>
          ))}
        </ul>

        <label className="mt-3 block text-sm font-medium text-slate-700">
          Lời dặn chung
          <textarea
            value={generalAdvice}
            rows={3}
            maxLength={1000}
            placeholder="Ví dụ: Uống nhiều nước, không dụi mắt, tái khám nếu đau."
            onChange={(event) => setGeneralAdvice(event.target.value)}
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
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {rxSaving ? 'Đang lưu đơn…' : 'Lưu đơn thuốc'}
          </button>
          <button
            type="button"
            onClick={() => void handlePrintPrescription()}
            disabled={rxSaving || printingPrescription || !online}
            className="rounded-xl border border-teal-300 bg-white px-4 py-2 text-sm font-semibold text-teal-800 transition hover:bg-teal-50 disabled:opacity-50"
          >
            {printingPrescription ? 'Đang in…' : 'In đơn thuốc (A4)'}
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
    </section>
  )
}

/* ------------------------------------------------------------------ */
/* Entry                                                               */
/* ------------------------------------------------------------------ */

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
