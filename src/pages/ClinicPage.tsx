import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import {
  ClinicError,
  createEncounter,
  createPatient,
  findPatientsByPhone,
  getEncounter,
  getPatient,
  getPrescription,
  listMedicines,
  saveEncounter,
  savePrescription,
  type EncounterPatch,
  type EncounterWithId,
  type MedicineWithId,
  type PatientWithId,
} from '../core/repositories'
import {
  ageInMonths,
  isGuardianRequired,
  normalizePhone,
  normalizeSearchName,
  validateEncounterVitals,
  validatePatientDraft,
  type PatientDraft,
  type PatientDraftErrors,
} from '../core/validators'
import type {
  Diagnosis,
  EncounterExam,
  EncounterStatus,
  Eye,
  EyeFindings,
  Gender,
  Guardian,
  IntraocularPressure,
  PrescriptionItem,
  VisualAcuity,
} from '../types/firestore'

const FIELD_CLASS =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-50 disabled:text-slate-400'

const EXAM_FIELDS: Array<{ key: keyof EyeFindings; label: string }> = [
  { key: 'eyelids', label: 'Mi mắt & Lệ bộ' },
  { key: 'conjunctiva', label: 'Kết mạc' },
  { key: 'cornea', label: 'Giác mạc' },
  { key: 'anteriorChamber', label: 'Tiền phòng' },
  { key: 'iris', label: 'Mống mắt' },
  { key: 'pupil', label: 'Đồng tử' },
  { key: 'lens', label: 'Thể thủy tinh' },
  { key: 'vitreous', label: 'Dịch kính' },
  { key: 'fundus', label: 'Đáy mắt' },
]

const EYE_OPTIONS: Array<{ value: Eye; label: string }> = [
  { value: 'OD', label: 'Mắt phải (OD)' },
  { value: 'OS', label: 'Mắt trái (OS)' },
  { value: 'OU', label: 'Hai mắt (OU)' },
]

const IOP_METHODS = ['NCT', 'Goldmann', 'iCare', 'Schiotz', 'Palpation']

let rxKeySeq = 0
function nextRxKey(): string {
  rxKeySeq += 1
  return `rx-${rxKeySeq}-${Date.now()}`
}

function emptyFindings(): EyeFindings {
  return {
    eyelids: '',
    conjunctiva: '',
    cornea: '',
    anteriorChamber: '',
    iris: '',
    pupil: '',
    lens: '',
    vitreous: '',
    fundus: '',
  }
}

function emptyVa(): VisualAcuity {
  return { ucOd: '', ucOs: '', ccOd: '', ccOs: '', phOd: '', phOs: '' }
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
  guardianName: string
  guardianRelation: string
  guardianPhone: string
}

function buildGuardian(form: NewPatientForm): Guardian | null {
  const name = form.guardianName.trim()
  const relation = form.guardianRelation.trim()
  const phone = normalizePhone(form.guardianPhone)
  if (name === '' && relation === '' && phone === '') return null
  return { name, relation, phone }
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
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [fieldErrors, setFieldErrors] = useState<PatientDraftErrors>({})
  const [showNew, setShowNew] = useState(initialPhone === '' && initialName === '')
  const [form, setForm] = useState<NewPatientForm>({
    fullName: initialName,
    dob: '',
    gender: '',
    phone: initialPhone,
    guardianName: '',
    guardianRelation: '',
    guardianPhone: '',
  })

  const guardianRequired =
    form.dob.trim() !== '' && isGuardianRequired(form.dob)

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
            mới. Walk-in lưu được cả khi offline.
          </p>
        </div>
        <Link
          to="/clinic"
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
        >
          ← Hàng đợi
        </Link>
      </div>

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
                </div>
                <button
                  type="button"
                  disabled={creating}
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
            <div className="mt-2 grid gap-3 sm:grid-cols-3">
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
            disabled={creating}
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
  doctorNote: string
  followUpDate: string
}

interface RxRow {
  key: string
  name: string
  activeIngredient: string
  eye: Eye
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
    },
    diagnoses: Array.isArray(encounter.diagnoses)
      ? encounter.diagnoses.map((item) => ({ ...item }))
      : [],
    doctorNote: encounter.doctorNote ?? '',
    followUpDate: encounter.followUpDate ?? '',
  }
}

function rxRowFromItem(item: PrescriptionItem): RxRow {
  return {
    key: nextRxKey(),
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
    key: nextRxKey(),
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

  const [medicines, setMedicines] = useState<MedicineWithId[]>([])
  const [medicinesError, setMedicinesError] = useState<string | null>(null)
  const [rxRows, setRxRows] = useState<RxRow[]>([])
  const [rxSaving, setRxSaving] = useState(false)
  const [rxError, setRxError] = useState<string | null>(null)
  const [rxSavedAt, setRxSavedAt] = useState<string | null>(null)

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
        if (!cancelled) setPatient(foundPatient)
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
    setForm((current) =>
      current ? { ...current, va: { ...current.va, [key]: value } } : current,
    )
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

  function updateRxRow(key: string, patch: Partial<RxRow>) {
    setRxRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )
  }

  function handleRxNameChange(key: string, value: string) {
    const normalized = normalizeSearchName(value)
    const medicine = medicines.find(
      (item) => normalizeSearchName(item.name) === normalized,
    )
    setRxRows((current) =>
      current.map((row) => {
        if (row.key !== key) return row
        return {
          ...row,
          name: value,
          activeIngredient: medicine
            ? medicine.activeIngredient
            : row.activeIngredient,
          unit: row.unit || medicine?.unit || '',
          dosage: row.dosage || medicine?.defaultDosage || '',
          instruction: row.instruction || medicine?.defaultInstruction || '',
        }
      }),
    )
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
      doctorNote: current.doctorNote.trim(),
      followUpDate:
        current.followUpDate.trim() === '' ? null : current.followUpDate,
    }
  }

  function savedLabel(): string {
    if (!online) return 'Đang offline — chờ đồng bộ'
    return `Đã lưu lúc ${formatClockTime(new Date())}`
  }

  async function persist(
    patch: EncounterPatch,
    nextStatus?: EncounterStatus,
  ): Promise<boolean> {
    if (!encounter) return false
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

  async function handleSavePrescription() {
    setRxError(null)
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

      const medicine = medicines.find(
        (item) => normalizeSearchName(item.name) === normalizeSearchName(name),
      )
      items.push({
        medicineId: medicine?.id ?? '',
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
      await savePrescription(encounterId, items)
      setRxSavedAt(
        online
          ? `Đã lưu đơn lúc ${formatClockTime(new Date())}`
          : 'Đang offline — chờ đồng bộ',
      )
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
              Lưu dạng chuỗi: 10/10, 5/10, 20/20, ĐNT 2m, BBT, ST(+), ST(-),
              Không hợp tác…
            </p>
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
                  {[
                    { label: 'Không kính (UC)', od: 'ucOd', os: 'ucOs' },
                    { label: 'Có kính cũ (CC)', od: 'ccOd', os: 'ccOs' },
                    { label: 'Kính lỗ (PH)', od: 'phOd', os: 'phOs' },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-1 pr-2 text-slate-700">{row.label}</td>
                      <td className="py-1 pr-2">
                        <input
                          aria-label={`${row.label} OD`}
                          value={form.va[row.od as keyof VisualAcuity]}
                          maxLength={20}
                          onChange={(event) =>
                            updateVa(
                              row.od as keyof VisualAcuity,
                              event.target.value,
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                        />
                      </td>
                      <td className="py-1">
                        <input
                          aria-label={`${row.label} OS`}
                          value={form.va[row.os as keyof VisualAcuity]}
                          maxLength={20}
                          onChange={(event) =>
                            updateVa(
                              row.os as keyof VisualAcuity,
                              event.target.value,
                            )
                          }
                          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
          </div>

          <div>
            <p className="text-sm font-semibold text-slate-800">
              Khám thực thể
            </p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="py-1 pr-2 font-medium">Bộ phận</th>
                    <th className="py-1 pr-2 font-medium">OD</th>
                    <th className="py-1 font-medium">OS</th>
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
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
                htmlFor="doctor-note"
                className="text-sm font-medium text-slate-700"
              >
                Ghi chú bác sĩ
              </label>
              <textarea
                id="doctor-note"
                value={form.doctorNote}
                rows={3}
                maxLength={2000}
                onChange={(event) =>
                  updateForm('doctorNote', event.target.value)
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
            </div>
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
          {!online && (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              Đang offline — chờ đồng bộ
            </span>
          )}
          {savedAt && (
            <span className="text-xs text-slate-500">{savedAt}</span>
          )}
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {saving ? 'Đang lưu…' : 'Lưu'}
          </button>
          <button
            type="button"
            onClick={() => void handleComplete()}
            disabled={saving || status === 'completed' || status === 'cancelled'}
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50"
          >
            Hoàn tất khám
          </button>
          <button
            type="button"
            onClick={() => void handleCancel()}
            disabled={saving || status === 'cancelled'}
            className="rounded-xl border border-red-200 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:opacity-50"
          >
            Hủy lượt khám
          </button>
        </div>
      </div>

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
          1 document; chỉ bác sĩ có quyền ghi.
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
              key={row.key}
              className="rounded-xl border border-slate-200 p-3"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-500">
                  Thuốc {index + 1}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setRxRows((current) =>
                      current.filter((item) => item.key !== row.key),
                    )
                  }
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
                    handleRxNameChange(row.key, event.target.value)
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <input
                  aria-label={`Hoạt chất ${index + 1}`}
                  placeholder="Hoạt chất"
                  value={row.activeIngredient}
                  maxLength={150}
                  onChange={(event) =>
                    updateRxRow(row.key, {
                      activeIngredient: event.target.value,
                    })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <select
                  aria-label={`Đường dùng ${index + 1}`}
                  value={row.eye}
                  onChange={(event) =>
                    updateRxRow(row.key, { eye: event.target.value as Eye })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  {EYE_OPTIONS.map((option) => (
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
                    updateRxRow(row.key, { dosage: event.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                <input
                  aria-label={`Tần suất ${index + 1}`}
                  placeholder="Tần suất (4 lần/ngày…)"
                  value={row.frequency}
                  maxLength={80}
                  onChange={(event) =>
                    updateRxRow(row.key, { frequency: event.target.value })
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
                      updateRxRow(row.key, {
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
                      updateRxRow(row.key, { quantity: event.target.value })
                    }
                    className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                  />
                  <input
                    aria-label={`Đơn vị ${index + 1}`}
                    placeholder="Đơn vị"
                    value={row.unit}
                    maxLength={30}
                    onChange={(event) =>
                      updateRxRow(row.key, { unit: event.target.value })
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
                    updateRxRow(row.key, { instruction: event.target.value })
                  }
                  className="rounded-lg border border-slate-300 px-2 py-1.5 text-sm sm:col-span-2"
                />
              </div>
            </li>
          ))}
        </ul>

        {rxError && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {rxError}
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {!online && (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
              Đang offline — chờ đồng bộ
            </span>
          )}
          {rxSavedAt && (
            <span className="text-xs text-slate-500">{rxSavedAt}</span>
          )}
          <button
            type="button"
            onClick={() => void handleSavePrescription()}
            disabled={rxSaving}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:bg-slate-300"
          >
            {rxSaving ? 'Đang lưu đơn…' : 'Lưu đơn thuốc'}
          </button>
        </div>
      </div>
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
