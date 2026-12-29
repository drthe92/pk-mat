/**
 * Repository Tiếp nhận + Khám lâm sàng — toàn bộ Firestore của module nằm ở đây.
 * UI không gọi thẳng SDK.
 *
 * Quyết định đã chốt:
 * - Single-operator, Spark thuần, ONLINE-ONLY (user chốt 6/12/2026).
 *   Mất mạng là dừng thao tác; không còn cache/ghi offline.
 * - Tiếp nhận dùng `setDoc` + ID ngẫu nhiên + `queueOrder = Date.now()`.
 * - `saveEncounter` kiểm tra `version` mềm; lệch version báo
 *   "Hồ sơ vừa được sửa, tải bản mới".
 * - Đơn thuốc ghi atomic vào 1 doc `prescriptions/{encounterId}`; chỉ tài khoản
 *   có claim `staff:true` + role `owner|doctor` mới được ghi.
 */

import type { Unsubscribe } from 'firebase/firestore'
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { getFirebaseClient } from '../firebaseClient'
import { clinicDate, normalizePhone } from '../validators/booking'
import {
  ageInMonths,
  isGuardianRequired,
  validatePatientDraft,
  validatePrescriptionWeight,
  type PatientDraft,
  type PatientDraftErrors,
} from '../validators/clinical'
import type {
  Appointment,
  AppointmentStatus,
  Diagnosis,
  Encounter,
  EncounterExam,
  EncounterStatus,
  EyeFindings,
  Gender,
  Guardian,
  IntraocularPressure,
  IsoDate,
  Medicine,
  Patient,
  Prescription,
  PrescriptionItem,
  VisualAcuity,
  WithId,
} from '../../types/firestore'
import type { AppointmentWithId } from './booking'

export type PatientWithId = WithId<Patient>
export type EncounterWithId = WithId<Encounter>
export type MedicineWithId = WithId<Medicine>

export const VERSION_CONFLICT_MESSAGE = 'Hồ sơ vừa được sửa, tải bản mới'

export type ClinicErrorCode =
  | 'invalid_input'
  | 'not_found'
  | 'version_conflict'
  | 'not_authenticated'
  | 'not_doctor'
  | 'permission_denied'
  | 'offline'
  | 'unknown'

export class ClinicError extends Error {
  readonly code: ClinicErrorCode
  readonly fieldErrors?: PatientDraftErrors

  constructor(
    code: ClinicErrorCode,
    message: string,
    fieldErrors?: PatientDraftErrors,
  ) {
    super(message)
    this.name = 'ClinicError'
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

interface StaffClaims {
  staff?: unknown
  role?: unknown
}

function hasStaffClaim(claims: StaffClaims): boolean {
  return claims.staff === true
}

function hasDoctorClaim(claims: StaffClaims): boolean {
  return (
    hasStaffClaim(claims) &&
    (claims.role === 'owner' || claims.role === 'doctor')
  )
}

export function isDoctorClaims(claims: StaffClaims): boolean {
  return hasDoctorClaim(claims)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isPermissionDenied(error: unknown): boolean {
  return (
    isRecord(error) && (error as { code?: unknown }).code === 'permission-denied'
  )
}

function isOfflineError(error: unknown): boolean {
  if (!isRecord(error)) return false
  const code = (error as { code?: unknown }).code
  return code === 'unavailable' || code === 'deadline-exceeded'
}

function mapFirestoreError(error: unknown): ClinicError {
  if (error instanceof ClinicError) return error
  if (isOfflineError(error)) {
    return new ClinicError(
      'offline',
      'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
    )
  }
  if (isPermissionDenied(error)) {
    return new ClinicError(
      'permission_denied',
      'Bị từ chối quyền truy cập. Kiểm tra tài khoản staff rồi thử lại.',
    )
  }
  return new ClinicError('unknown', 'Không thực hiện được. Vui lòng thử lại.')
}

function currentUser() {
  const { auth } = getFirebaseClient()
  const user = auth.currentUser
  if (!user) {
    throw new ClinicError(
      'not_authenticated',
      'Cần đăng nhập tài khoản staff để thao tác.',
    )
  }
  return user
}

async function requireDoctor() {
  const user = currentUser()
  const token = await user.getIdTokenResult()
  if (!hasDoctorClaim(token.claims as StaffClaims)) {
    throw new ClinicError(
      'not_doctor',
      'Chỉ bác sĩ mới được kê đơn thuốc. Tài khoản staff không có quyền ghi đơn.',
    )
  }
  return user
}

function compactDate(date: IsoDate): string {
  return date.replace(/-/g, '').slice(2)
}

function randomSuffix(length: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let result = ''
  for (let index = 0; index < length; index += 1) {
    result += alphabet[Math.floor(Math.random() * alphabet.length)]
  }
  return result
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

function emptyExam(): EncounterExam {
  return { od: emptyFindings(), os: emptyFindings(), otherFindings: '' }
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
/* Bệnh nhân                                                           */
/* ------------------------------------------------------------------ */

/**
 * Tìm toàn bộ hồ sơ dùng chung một SĐT (gia đình). Không bao giờ chỉ trả 1
 * người rồi làm gãy modal như hệ cũ.
 */
export async function findPatientsByPhone(
  rawPhone: string,
): Promise<PatientWithId[]> {
  const phone = normalizePhone(rawPhone)
  if (!/^0\d{9}$/.test(phone)) {
    throw new ClinicError('invalid_input', 'Số điện thoại cần đúng 10 số và bắt đầu bằng 0.')
  }

  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'patients'),
        where('phone', '==', phone),
        orderBy('fullNameNormalized', 'asc'),
      ),
    )
    return snapshot.docs.map(
      (item) => ({ ...(item.data() as Patient), id: item.id }),
    )
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

export async function getPatient(
  patientId: string,
): Promise<PatientWithId | null> {
  const { db } = getFirebaseClient()
  const snapshot = await getDoc(doc(db, 'patients', patientId))
  if (!snapshot.exists()) return null
  return { ...(snapshot.data() as Patient), id: snapshot.id }
}

/**
 * Ngày khám gần nhất của 1 bệnh nhân — query hẹp `limit(1)`, không đọc toàn
 * bảng `encounters`. Dùng cho danh sách trùng SĐT ở màn tiếp nhận.
 */
export async function getLatestVisitDate(
  patientId: string,
): Promise<IsoDate | null> {
  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'encounters'),
        where('patientId', '==', patientId),
        orderBy('visitDate', 'desc'),
        limit(1),
      ),
    )
    const first = snapshot.docs[0]
    if (!first) return null
    const data = first.data() as Encounter
    return data.visitDate ?? null
  } catch (error) {
    throw mapFirestoreError(error)
  }
}export interface NewPatientInput extends PatientDraft {
  secondaryPhone?: string | null
  nationalId?: string | null
  address?: string | null
  allergies?: string
  medicalHistory?: string | null
}

function toDraft(input: NewPatientInput): PatientDraft {
  return {
    fullName: input.fullName,
    dob: input.dob,
    gender: input.gender,
    phone: normalizePhone(input.phone),
    guardian: input.guardian ?? null,
  }
}

/** Tạo bệnh nhân mới bằng ID ngẫu nhiên (setDoc, không transaction). */
export async function createPatient(
  input: NewPatientInput,
): Promise<PatientWithId> {
  const draft = toDraft(input)
  const fieldErrors = validatePatientDraft(draft)
  if (Object.keys(fieldErrors).length > 0) {
    throw new ClinicError(
      'invalid_input',
      Object.values(fieldErrors)[0] ?? 'Thông tin bệnh nhân chưa hợp lệ.',
      fieldErrors,
    )
  }

  const user = currentUser()
  const { db } = getFirebaseClient()
  const today = clinicDate()
  const patientRef = doc(collection(db, 'patients'))

  const secondaryPhoneRaw = (input.secondaryPhone ?? '').trim()
  const secondaryPhone = secondaryPhoneRaw
    ? normalizePhone(secondaryPhoneRaw)
    : null
  if (secondaryPhone && !/^0[0-9]{9}$/.test(secondaryPhone)) {
    throw new ClinicError(
      'invalid_input',
      'SĐT phụ không hợp lệ (10 số, bắt đầu bằng 0).',
    )
  }
  const nationalId = (input.nationalId ?? '').trim()
  if (nationalId && !/^([0-9]{9}|[0-9]{12})$/.test(nationalId)) {
    throw new ClinicError(
      'invalid_input',
      'CCCD/Định danh phải là 9 hoặc 12 chữ số.',
    )
  }

  const data = {
    patientCode: `CV-${compactDate(today)}-${randomSuffix(4)}`,
    legacyPatientId: null,
    fullName: draft.fullName.trim(),
    fullNameNormalized: normalizeNameForSearch(draft.fullName),
    dob: draft.dob,
    gender: draft.gender as Gender,
    phone: normalizePhone(draft.phone),
    secondaryPhone,
    nationalId: nationalId || null,
    address: input.address?.trim() || null,
    guardian: draft.guardian ?? null,
    guardianRequired: isGuardianRequired(draft.dob),
    allergies: input.allergies?.trim() ?? '',
    medicalHistory: input.medicalHistory?.trim() || null,
    legacyChiefComplaint: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: user.uid,
  }

  try {
    await setDoc(patientRef, data)
  } catch (error) {
    throw mapFirestoreError(error)
  }

  return {
    ...(data as unknown as Patient),
    id: patientRef.id,
  }
}

/* ------------------------------------------------------------------ */
/* Hành chính bệnh nhân (Khối A)                                       */
/* ------------------------------------------------------------------ */

export interface PatientAdminInput {
  allergies?: string
  medicalHistory?: string | null
  nationalId?: string | null
  secondaryPhone?: string | null
  address?: string | null
  guardian?: Guardian | null
}

/** Sửa hành chính BN: dị ứng, tiền sử, CCCD, SĐT phụ, địa chỉ, giám hộ. */
export async function updatePatientAdmin(
  patientId: string,
  input: PatientAdminInput,
): Promise<PatientWithId> {
  currentUser()
  const { db } = getFirebaseClient()
  const patientRef = doc(db, 'patients', patientId)

  const secondaryPhoneRaw = (input.secondaryPhone ?? '').trim()
  const secondaryPhone = secondaryPhoneRaw
    ? normalizePhone(secondaryPhoneRaw)
    : null
  if (secondaryPhone && !/^0[0-9]{9}$/.test(secondaryPhone)) {
    throw new ClinicError(
      'invalid_input',
      'SĐT phụ không hợp lệ (10 số, bắt đầu bằng 0).',
    )
  }
  const nationalId = (input.nationalId ?? '').trim()
  if (nationalId && !/^([0-9]{9}|[0-9]{12})$/.test(nationalId)) {
    throw new ClinicError(
      'invalid_input',
      'CCCD/Định danh phải là 9 hoặc 12 chữ số.',
    )
  }

  const patch = {
    allergies: (input.allergies ?? '').trim(),
    medicalHistory: (input.medicalHistory ?? '').trim() || null,
    nationalId: nationalId || null,
    secondaryPhone,
    address: (input.address ?? '').trim() || null,
    ...(input.guardian !== undefined ? { guardian: input.guardian } : {}),
    updatedAt: serverTimestamp(),
  }

  try {
    const snapshot = await getDoc(patientRef)
    if (!snapshot.exists()) {
      throw new ClinicError('not_found', 'Không tìm thấy hồ sơ bệnh nhân.')
    }
    await updateDoc(patientRef, patch)
    return {
      ...(snapshot.data() as Patient),
      ...patch,
      id: patientId,
    } as unknown as PatientWithId
  } catch (error) {
    if (error instanceof ClinicError) throw error
    throw mapFirestoreError(error)
  }
}

/* ------------------------------------------------------------------ */
/* Lượt khám + hàng đợi                                                */
/* ------------------------------------------------------------------ */

export interface CreateEncounterInput {
  patient: PatientWithId
  /** Lịch hẹn đã đặt (nếu tiếp nhận từ lịch); null nếu walk-in. */
  appointmentId?: string | null
}

/**
 * Tạo lượt khám `in_progress` ngay khi tiếp nhận. Dùng ID ngẫu nhiên +
 * `queueOrder = Date.now()`. Nếu có `appointmentId`, cập nhật lịch hẹn sang
 * `checked_in` và gắn chéo ID.
 */
export async function createEncounter(
  input: CreateEncounterInput,
): Promise<EncounterWithId> {
  const user = currentUser()
  const { db } = getFirebaseClient()
  const visitDate = clinicDate()
  const encounterRef = doc(collection(db, 'encounters'))
  const queueOrder = Date.now()
  const appointmentId = input.appointmentId ?? null

  const data = {
    encounterCode: `ENC-${compactDate(visitDate)}-${String(queueOrder).slice(-6)}`,
    legacyEncounterId: null,
    patientId: input.patient.id,
    patientSnapshot: {
      fullName: input.patient.fullName,
      dob: input.patient.dob,
      phone: input.patient.phone,
      gender: input.patient.gender,
      patientCode: input.patient.patientCode,
    },
    appointmentId,
    visitDate,
    queueOrder,
    version: 1,
    status: 'in_progress' as EncounterStatus,
    chiefComplaint: '',
    hpi: '',
    history: '',
    va: emptyVa(),
    iop: { od: null, os: null, method: 'NCT' } satisfies IntraocularPressure,
    exam: emptyExam(),
    diagnoses: [] as Diagnosis[],
    treatmentPlan: '',
    internalDoctorNote: '',
    weightKg: null,
    patientAgeMonths: ageInMonths(input.patient.dob) ?? 0,
    followUpDate: null,
    hasRefraction: false,
    hasPrescription: false,
    createdBy: user.uid,
    updatedBy: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    completedAt: null,
  }

  try {
    if (appointmentId) {
      const batch = writeBatch(db)
      batch.set(encounterRef, data)
      batch.update(doc(db, 'appointments', appointmentId), {
        status: 'checked_in' satisfies AppointmentStatus,
        patientId: input.patient.id,
        encounterId: encounterRef.id,
        updatedAt: serverTimestamp(),
      })
      await batch.commit()
    } else {
      await setDoc(encounterRef, data)
    }
  } catch (error) {
    throw mapFirestoreError(error)
  }

  return {
    ...(data as unknown as Encounter),
    id: encounterRef.id,
  }
}

export async function getEncounter(
  encounterId: string,
): Promise<EncounterWithId | null> {
  const { db } = getFirebaseClient()
  const snapshot = await getDoc(doc(db, 'encounters', encounterId))
  if (!snapshot.exists()) return null
  return { ...(snapshot.data() as Encounter), id: snapshot.id }
}

export interface QueueSnapshot {
  encounters: EncounterWithId[]
}

export interface QueueSubscriptionOptions {
  onData: (snapshot: QueueSnapshot) => void
  onError?: (error: ClinicError) => void
  /** Mặc định hôm nay theo Asia/Ho_Chi_Minh. */
  date?: IsoDate
}

/**
 * Hàng đợi hôm nay realtime: encounters visitDate == hôm nay,
 * status == in_progress, orderBy queueOrder.
 */
export function getTodayQueue(
  options: QueueSubscriptionOptions,
): Unsubscribe {
  const { db } = getFirebaseClient()
  const date = options.date ?? clinicDate()
  const queueQuery = query(
    collection(db, 'encounters'),
    where('visitDate', '==', date),
    where('status', '==', 'in_progress'),
    orderBy('queueOrder', 'asc'),
  )

  return onSnapshot(
    queueQuery,
    (snapshot) => {
      options.onData({
        encounters: snapshot.docs.map(
          (item) => ({ ...(item.data() as Encounter), id: item.id }),
        ),
      })
    },
    (error) => {
      options.onError?.(mapFirestoreError(error))
    },
  )
}

/* ------------------------------------------------------------------ */
/* Lưu khám lâm sàng (optimistic locking mềm)                          */
/* ------------------------------------------------------------------ */

export interface EncounterPatch {
  chiefComplaint?: string
  hpi?: string
  history?: string
  va?: VisualAcuity
  iop?: IntraocularPressure
  exam?: EncounterExam
  diagnoses?: Diagnosis[]
  treatmentPlan?: string
  internalDoctorNote?: string
  weightKg?: number | null
  followUpDate?: IsoDate | null
  followUpNote?: string
  status?: EncounterStatus
  hasRefraction?: boolean
  hasPrescription?: boolean
}

/**
 * Cập nhật từng phần encounter. Chỉ ghi khi `version` server == baseVersion;
 * tăng version +1 và ghi updatedBy (single-operator, xung đột thật hiếm).
 */
export async function saveEncounter(
  encounterId: string,
  patch: EncounterPatch,
  baseVersion: number,
): Promise<EncounterWithId> {
  const user = currentUser()
  const { db } = getFirebaseClient()
  const encounterRef = doc(db, 'encounters', encounterId)

  try {
    const snapshot = await getDoc(encounterRef)
    if (!snapshot.exists()) {
      throw new ClinicError('not_found', 'Không tìm thấy lượt khám.')
    }
    const current = snapshot.data() as Encounter
    if (current.status === 'cancelled') {
      throw new ClinicError(
        'invalid_input',
        'Lượt khám đã hủy, không thể sửa hoặc mở lại.',
      )
    }
    const serverVersion =
      typeof current.version === 'number' ? current.version : 1
    if (serverVersion !== baseVersion) {
      throw new ClinicError('version_conflict', VERSION_CONFLICT_MESSAGE)
    }

    const nextVersion = baseVersion + 1
    const update: Record<string, unknown> = {
      ...patch,
      version: nextVersion,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    }
    if (patch.status === 'completed') {
      update.completedAt = serverTimestamp()
    }
    if (patch.status === 'cancelled') {
      update.cancelledAt = serverTimestamp()
    }

    await updateDoc(encounterRef, update)

    return {
      ...current,
      ...patch,
      version: nextVersion,
      updatedBy: user.uid,
      id: encounterId,
    }
  } catch (error) {
    if (error instanceof ClinicError) throw error
    throw mapFirestoreError(error)
  }
}

/* ------------------------------------------------------------------ */
/* Đơn thuốc + danh mục thuốc                                          */
/* ------------------------------------------------------------------ */

/**
 * Ghi atomic toàn bộ mảng `items` vào 1 doc `prescriptions/{encounterId}` cùng
 * cờ `hasPrescription` trên `encounters/{encounterId}` qua writeBatch.
 * Chỉ bác sĩ (claim staff:true + role owner|doctor) được ghi.
 */
export async function savePrescription(
  encounterId: string,
  items: PrescriptionItem[],
  generalAdvice = '',
): Promise<void> {
  const user = await requireDoctor()
  if (items.length > 30) {
    throw new ClinicError('invalid_input', 'Mỗi đơn thuốc tối đa 30 dòng thuốc.')
  }
  const { db } = getFirebaseClient()
  const encounterRef = doc(db, 'encounters', encounterId)
  const prescriptionRef = doc(db, 'prescriptions', encounterId)

  try {
    const encounterSnapshot = await getDoc(encounterRef)
    if (!encounterSnapshot.exists()) {
      throw new ClinicError('not_found', 'Không tìm thấy lượt khám để kê đơn.')
    }
    const encounter = encounterSnapshot.data() as Encounter
    if (encounter.status === 'cancelled') {
      throw new ClinicError(
        'invalid_input',
        'Lượt khám đã hủy, không thể kê hoặc sửa đơn thuốc.',
      )
    }
    const weightError = validatePrescriptionWeight(
      encounter.patientSnapshot.dob,
      encounter.weightKg ?? null,
    )
    if (weightError) {
      throw new ClinicError('invalid_input', weightError)
    }
    const existing = await getDoc(prescriptionRef)

    const payload = {
      encounterId,
      patientId: encounter.patientId,
      visitDate: encounter.visitDate,
      doctorUid: user.uid,
      doctorName: user.displayName || user.email || 'Bác sĩ',
      items,
      generalAdvice: generalAdvice.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    }

    const batch = writeBatch(db)
    if (existing.exists()) {
      batch.update(prescriptionRef, payload)
    } else {
      batch.set(prescriptionRef, {
        ...payload,
        createdAt: serverTimestamp(),
      })
    }
    // Cập nhật cờ hiển thị trong cùng batch; không đụng version để saveEncounter không lệch.
    batch.update(encounterRef, {
      hasPrescription: items.length > 0,
      updatedAt: serverTimestamp(),
      updatedBy: user.uid,
    })
    await batch.commit()
  } catch (error) {
    if (error instanceof ClinicError) throw error
    throw mapFirestoreError(error)
  }
}

/** Đọc đơn thuốc đã lưu (nếu có) để sửa tiếp. */
export async function getPrescription(
  encounterId: string,
): Promise<Prescription | null> {
  const { db } = getFirebaseClient()
  const snapshot = await getDoc(doc(db, 'prescriptions', encounterId))
  if (!snapshot.exists()) return null
  return snapshot.data() as Prescription
}

/** Danh mục thuốc đang dùng; rỗng thì UI cho nhập tên thuốc tự do. */
export async function listMedicines(): Promise<MedicineWithId[]> {  const { db } = getFirebaseClient()
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'medicines'),
        where('active', '==', true),
        orderBy('nameNormalized', 'asc'),
      ),
    )
    return snapshot.docs.map(
      (item) => ({ ...(item.data() as Medicine), id: item.id }),
    )
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/* ------------------------------------------------------------------ */
/* Lịch hẹn hôm nay (Dashboard)                                        */
/* ------------------------------------------------------------------ */

export async function listTodayAppointments(): Promise<AppointmentWithId[]> {
  const { db } = getFirebaseClient()
  const today = clinicDate()
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'appointments'),
        where('scheduledDate', '==', today),
        orderBy('scheduledSlot', 'asc'),
      ),
    )
    return snapshot.docs.map(
      (item) => ({ ...(item.data() as Appointment), id: item.id }),
    )
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/**
 * Lượt khám đã hoàn tất trong ngày — Dashboard dùng cho nút nhanh copy link QR.
 * Hai điều kiện equality nên chỉ cần single-field index; sắp xếp tại client.
 */
export async function listTodayCompletedEncounters(): Promise<
  EncounterWithId[]
> {
  const { db } = getFirebaseClient()
  const today = clinicDate()
  try {
    const snapshot = await getDocs(
      query(
        collection(db, 'encounters'),
        where('visitDate', '==', today),
        where('status', '==', 'completed'),
      ),
    )
    return snapshot.docs
      .map((item) => ({ ...(item.data() as Encounter), id: item.id }))
      .sort((a, b) => {
        const aAt = a.completedAt?.toMillis() ?? a.queueOrder
        const bAt = b.completedAt?.toMillis() ?? b.queueOrder
        return bAt - aAt
      })
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/** Đánh dấu khách không đến; KHÔNG hoàn lại counter slot đã qua. */
export async function markAppointmentNoShow(
  appointmentId: string,
): Promise<void> {
  const { db } = getFirebaseClient()
  try {
    await updateDoc(doc(db, 'appointments', appointmentId), {
      status: 'no_show' satisfies AppointmentStatus,
      updatedAt: serverTimestamp(),
    })
  } catch (error) {
    throw mapFirestoreError(error)
  }
}

/* ------------------------------------------------------------------ */
/* Helpers dùng chung                                                  */
/* ------------------------------------------------------------------ */

/** Tên không dấu, chữ thường để lưu `fullNameNormalized` / tìm prefix. */
export function normalizeNameForSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
}
