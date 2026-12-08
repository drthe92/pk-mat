/**
 * Kiểu dữ liệu Firestore cho Phase 1 — theo schema §3 (Phần A) và các sửa đổi
 * đã chốt ở Phần B của docs/design-neon-2026-12-06.md.
 *
 * Quy ước:
 * - Ngày thuần (DOB, ngày hẹn, ngày khám) là chuỗi ISO "YYYY-MM-DD".
 * - Giờ slot là chuỗi "HH:mm".
 * - Mốc thời gian hệ thống là Firestore Timestamp.
 * - Thị lực (VA) luôn là string, không bao giờ parse thành số/Date.
 * - Document ID không nằm trong interface; dùng WithId<T> khi cần.
 *
 * TODO: các DTO ghi (serverTimestamp, FieldValue) sẽ được tách riêng khi viết
 * repositories; Phase 1 scaffold chỉ khai báo dữ liệu đọc/ghi đã lưu.
 */

import type { Timestamp } from 'firebase/firestore'

export type IsoDate = string
export type IsoTime = string
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6
export type Eye = 'OD' | 'OS' | 'OU'
export type Gender = 'M' | 'F' | 'O'

export type WithId<T> = T & { id: string }

/* ------------------------------------------------------------------ */
/* Nhân sự / cấu hình phòng khám                                       */
/* ------------------------------------------------------------------ */

/** Bản ghi đối chiếu Custom Claim `staff: true` (nguồn quyền là claim). */
export interface StaffUser {
  email: string
  displayName: string
  role: 'owner' | 'staff'
  active: boolean
  createdAt: Timestamp
  updatedAt: Timestamp
}

export interface DayHours {
  start: IsoTime
  end: IsoTime
}

export interface ClinicInfo {
  name: string
  address: string
  phone: string
  /** Giờ mở cửa, ví dụ "T2–T6 18–21h / T7–CN 8–11h & 14–17h". */
  hours?: string
  doctorTitle?: string
  doctorName: string
}

/** Document `clinic_config/schedule`. */
export interface ClinicSchedule {
  slotDurationMin: number
  maxPatientsPerSlot: number
  maxAdvanceDays: number
  timezone: 'Asia/Ho_Chi_Minh'
  weeklyHours: Record<Weekday, DayHours[]>
  /**
   * Bung sẵn từ `weeklyHours` cho Rules: key "1".."7" (1 = T2 … 7 = CN).
   * Rules đọc trường này để chặn slot ngoài giờ mở cửa.
   */
  allowedSlotsByWeekday?: Record<string, IsoTime[]>
  clinicInfo: ClinicInfo
  updatedAt: Timestamp
  updatedBy: string
}

/** Document `schedule_overrides/{YYYY-MM-DD}`. Doc ID chính là ngày ISO. */
export interface ScheduleOverride {
  isClosed: boolean
  closedSlots: IsoTime[]
  customSlots: DayHours[] | null
  /** Mảng phẳng slot mở thêm trong ngày, Rules đọc trực tiếp. */
  customSlotTimes?: IsoTime[]
  maxPatientsPerSlot: number | null
  /** Chỉ để hiển thị; logic không được đọc trường này. */
  reason: string | null
  updatedAt: Timestamp
  updatedBy: string
}

/* ------------------------------------------------------------------ */
/* Đặt lịch                                                            */
/* ------------------------------------------------------------------ */

export type AppointmentStatus =
  | 'booked'
  | 'checked_in'
  | 'completed'
  | 'cancelled'
  | 'no_show'

/**
 * Document `appointments/{appointmentId}` (Firestore auto-ID).
 * Khách đặt online chưa xác thực nên patientId/encounterId để null;
 * liên kết hồ sơ diễn ra ở bước tiếp nhận.
 */
export interface Appointment {
  guestName: string
  guestPhone: string
  guestDob: IsoDate | null
  scheduledDate: IsoDate
  scheduledSlot: IsoTime
  /** Dùng cho Rules: phải > request.time và <= request.time + 7 ngày. */
  slotStartAt: Timestamp
  notes: string
  status: AppointmentStatus
  /** Anonymous UID hoặc staff UID. */
  bookedByUid: string
  patientId: string | null
  encounterId: string | null
  /**
   * Cờ kiểm toán dữ liệu migrate (chỉ nội bộ; KHÔNG vào share token/payload,
   * KHÔNG in lên giấy, KHÔNG hiện trên Portal). Ví dụ:
   * `appointment_matched_by_name_phone`.
   */
  dataQualityFlags?: string[]
  /** Chỉ có khi status = cancelled. */
  cancelledAt?: Timestamp | null
  cancelledBy?: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
}

/**
 * Document `slot_counters/{YYYY-MM-DD_HHmm}` (Phần B).
 * Chỉ chứa số đếm, không chứa PII.
 */
export interface SlotCounter {
  date: IsoDate
  slotTime: IsoTime
  count: number
  /** Appointment vừa tạo trong cùng transaction — Rules dùng để liên kết. */
  lastApptId: string | null
  updatedAt: Timestamp
}

/* ------------------------------------------------------------------ */
/* Bệnh nhân                                                           */
/* ------------------------------------------------------------------ */

export interface Guardian {
  name: string
  relation: string
  phone: string
  /** CCCD 9 hoặc 12 chữ số; tùy chọn. */
  nationalId?: string | null
}

/** Document `patients/{patientId}` (Firestore auto-ID). */
export interface Patient {
  /** Mã hiển thị thân thiện, ví dụ CV-260125. */
  patientCode: string
  /** Khóa đối chiếu hệ cũ, ví dụ NGUYENVANA-19800101. */
  legacyPatientId: string | null
  fullName: string
  /** Tên không dấu, chữ thường — hỗ trợ tìm kiếm prefix. */
  fullNameNormalized: string
  dob: IsoDate
  gender: Gender
  phone: string
  secondaryPhone: string | null
  nationalId: string | null
  address: string | null
  /** Bắt buộc khác null khi trẻ < 72 tháng tuổi. */
  guardian: Guardian | null
  /**
   * Cờ do validator tính từ dob (< 72 tháng). Rules không tự tính được tháng
   * từ chuỗi ISO; Phase 1 dùng cờ này + guardian để chặn lưu thiếu.
   * TODO: kiểm tra lại quy tắc tháng chính xác trong validators.
   */
  guardianRequired: boolean
  allergies: string
  medicalHistory: string | null
  legacyChiefComplaint: string | null
  createdAt: Timestamp
  updatedAt: Timestamp
  createdBy: string
}

export interface PatientSnapshot {
  fullName: string
  dob: IsoDate
  phone: string
  gender: Gender
  patientCode: string
}

/* ------------------------------------------------------------------ */
/* Lượt khám                                                           */
/* ------------------------------------------------------------------ */

export type EncounterStatus = 'in_progress' | 'completed' | 'cancelled'

export type BcVaSource = 'finalRx' | 'manual'

/**
 * Thị lực — luôn string; không parse thành số/ngày.
 * `bcOd/bcOs` là BCVA (thị lực tốt nhất); `bcVaSource` ghi nguồn từng mắt.
 * refraction-002b: khi lưu khúc xạ, BCVA tự đồng bộ từ `finalRx.vaOd/vaOs`
 * nếu ô đang trống hoặc nguồn là `finalRx`; nguồn `manual` không bị ghi đè.
 */
export interface VisualAcuity {
  ucOd: string
  ucOs: string
  ccOd: string
  ccOs: string
  phOd: string
  phOs: string
  bcOd: string
  bcOs: string
  bcVaSource: { od: BcVaSource; os: BcVaSource }
}

export interface IntraocularPressure {
  od: number | null
  os: number | null
  method: string
}

/** 9 bộ phận, đúng chuẩn plan-neon-gap (iris + pupil gộp thành irisPupil). */
export interface EyeFindings {
  eyelidLacrimal: string
  conjunctiva: string
  cornea: string
  anteriorChamber: string
  irisPupil: string
  lens: string
  vitreous: string
  fundus: string
  motilityOrbit: string
}

export interface EncounterExam {
  od: EyeFindings
  os: EyeFindings
  otherFindings: string
}

export type DiagnosisSource = 'icd10' | 'free-text'

export interface Diagnosis {
  code: string
  name: string
  eye: Eye
  /** Nguồn mã: chọn từ danh mục ICD-10 hay bác sĩ gõ tay. */
  source?: DiagnosisSource
  /** Phiên bản danh mục (vd "TT06-2026"); chỉ có khi source = 'icd10'. */
  icdVersion?: string
}

/** Document `encounters/{encounterId}`. */
export interface Encounter {
  encounterCode: string
  legacyEncounterId: string | null
  patientId: string
  patientSnapshot: PatientSnapshot
  appointmentId: string | null
  visitDate: IsoDate
  /** Thứ tự hàng đợi; dùng Date.now() khi tiếp nhận (không transaction, vẫn online-only). */
  queueOrder: number
  /** Optimistic locking mềm phía client. */
  version: number
  status: EncounterStatus
  chiefComplaint: string
  hpi: string
  history: string
  va: VisualAcuity
  iop: IntraocularPressure
  exam: EncounterExam
  diagnoses: Diagnosis[]
  /** Kế hoạch điều trị — in/hiện được trên Cổng tra cứu. */
  treatmentPlan: string
  /** Ghi chú riêng của bác sĩ — KHÔNG in, KHÔNG vào share token payload. */
  internalDoctorNote: string
  /** Cân nặng kg; bắt buộc khi kê đơn cho trẻ < 72 tháng, tùy chọn người lớn. */
  weightKg: number | null
  /** Số tháng tuổi tại ngày khám — Rules dùng để chặn đơn thiếu cân nặng. */
  patientAgeMonths: number
  followUpDate: IsoDate | null
  /** Ghi chú hẹn tái khám (tùy chọn) — hiện trên Portal, không phải ghi chú nội bộ. */
  followUpNote?: string
  hasRefraction: boolean
  hasPrescription: boolean
  createdBy: string
  updatedBy: string
  createdAt: Timestamp
  updatedAt: Timestamp
  completedAt: Timestamp | null
  /**
   * Cờ kiểm toán dữ liệu migrate (chỉ nội bộ; KHÔNG vào share token/payload,
   * KHÔNG in lên giấy, KHÔNG hiện trên Portal).
   */
  dataQualityFlags?: string[]
  /** Giá trị VA gốc khi Sheets tự đổi ô thành Date (chỉ nội bộ). */
  legacyRawVa?: Record<string, string>
}

/* ------------------------------------------------------------------ */
/* Khúc xạ                                                             */
/* ------------------------------------------------------------------ */

export interface RefractionEye {
  sph: number | null
  cyl: number | null
  axis: number | null
}

export interface OldRefraction {
  od: RefractionEye
  os: RefractionEye
  addOd: number | null
  addOs: number | null
  /** PD xa (mm). */
  pd: number | null
  /** PD gần (mm); luôn ≤ pd. */
  pdNear?: number | null
  /** Lăng kính kính cũ (tùy chọn, cùng kiểu Final Rx). */
  prism?: PrismPair | null
  /** Thị lực với kính cũ; chuỗi VA hoặc null. */
  vaOd?: string | null
  vaOs?: string | null
  /** Ghi chú kính cũ do bác sĩ nhập tay (≤ 500 ký tự). */
  note?: string
}

export interface ObjectiveRefraction {
  method: 'retinoscopy' | 'autorefractor' | 'cycloplegic' | 'other'
  /** Tên thuốc liệt điều tiết khi method = 'cycloplegic'. */
  cycloplegicAgent?: string | null
  od: RefractionEye
  os: RefractionEye
}

/** Tầng Subjective (thử kính chủ quan) — quyết định user 6/12/2026. */
export interface SubjectiveRefraction {
  od: RefractionEye
  os: RefractionEye
  vaOd: string
  vaOs: string
  /** Ghi chú thử kính, ví dụ "Hạ 0.50D để dễ thích nghi". */
  trialNote: string
}

export interface ContactLensSpec {
  bcOd: number | null
  bcOs: number | null
  diaOd: number | null
  diaOs: number | null
  brand: string
  wearSchedule: string
}

export type PrismBase = 'BI' | 'BO' | 'BU' | 'BD'

/** Lăng kính: công suất Δ và gốc; KHÔNG cộng dồn vào SPH/CYL. */
export interface PrismSpec {
  power: number
  base: PrismBase
}

export interface PrismPair {
  od: PrismSpec | null
  os: PrismSpec | null
}

export interface FinalRefraction {
  od: RefractionEye
  os: RefractionEye
  addOd: number | null
  addOs: number | null
  pdFar: number | null
  pdNear: number | null
  vaOd: string
  vaOs: string
  /** Tùy chọn; bỏ trống cả hai mắt = null. Chỉ dùng cho nhóm kính gọng. */
  prism?: PrismPair | null
}

/** 8 giá trị chuẩn — plan-neon-gap §7(f2). */
export type LensType =
  | 'SV_Glasses'
  | 'Bifocal'
  | 'Progressive'
  | 'Myopia_Control'
  | 'SV_Contact'
  | 'Progressive_Contact'
  | 'Ortho_K'
  | 'Other'

/** Document `refractions/{refractionId}` — mỗi dòng nguồn migrate là một doc. */
export interface Refraction {
  encounterId: string
  patientId: string
  visitDate: IsoDate
  /**
   * Tầng khúc xạ mà document này đại diện (migrate-002). App mới lưu 1 doc
   * gộp 3 tầng nên trường này là tùy chọn; doc migrate cũ có thể chỉ có 1 tầng.
   */
  recordType?: 'old' | 'objective' | 'final'
  /** Optimistic locking mềm: khởi tạo 1, +1 mỗi lần lưu. */
  version: number
  oldRx: OldRefraction
  /** Cho phép lưu Final Rx khi chưa đo khúc xạ khách quan (§1.3). */
  objective: ObjectiveRefraction | null
  /** Tầng thử kính chủ quan; tùy chọn để tương thích doc migrate cũ. */
  subjective?: SubjectiveRefraction | null
  finalRx: FinalRefraction
  /** null ở doc migrate cũ chưa có Lens_Type — không tự suy đoán SV_Glasses. */
  lensType: LensType | null
  /** Tên dòng tròng cụ thể (Myopia_Control/Other). */
  lensTypeNote?: string
  /** Chỉ dùng cho nhóm kính áp tròng / Ortho-K. */
  contactLensSpec?: ContactLensSpec | null
  instructions: string
  optometristUid: string
  createdAt: Timestamp
  updatedAt: Timestamp
  updatedBy: string
  /**
   * Cờ kiểm toán dữ liệu migrate (chỉ nội bộ; KHÔNG vào share token/payload,
   * KHÔNG in lên giấy, KHÔNG hiện trên Portal).
   */
  dataQualityFlags?: string[]
  /** Giá trị VA gốc khi Sheets tự đổi ô thành Date (chỉ nội bộ). */
  legacyRawVa?: Record<string, string>
}

/* ------------------------------------------------------------------ */
/* Đơn thuốc / danh mục thuốc                                          */
/* ------------------------------------------------------------------ */

export type PrescriptionRoute = 'OD' | 'OS' | 'OU' | 'PO' | 'OTHER'

export interface PrescriptionItem {
  /** Khóa dòng do client sinh — React key, không gộp trùng medicineId. */
  lineId: string
  medicineId: string | null
  name: string
  activeIngredient: string
  eye: PrescriptionRoute
  dosage: string
  frequency: string
  durationDays: number
  quantity: number
  unit: string
  instruction: string
}

/** Document `prescriptions/{encounterId}` — items lưu nguyên mảng, ghi atomic. */
export interface Prescription {
  encounterId: string
  patientId: string
  visitDate: IsoDate
  doctorUid: string
  doctorName: string
  items: PrescriptionItem[]
  generalAdvice: string
  createdAt: Timestamp
  updatedAt: Timestamp
  updatedBy: string
}

/** Document `medicines/{medicineId}`. */
export interface Medicine {
  name: string
  nameNormalized: string
  activeIngredient: string
  unit: string
  defaultDosage: string
  defaultFrequency: string
  defaultInstruction: string
  defaultEye?: PrescriptionRoute | null
  /** Số ngày mặc định; null = dùng theo nhu cầu (không điền). */
  defaultDurationDays?: number | null
  /** Số lượng mặc định; null = dùng theo nhu cầu (không điền). */
  defaultQuantity?: number | null
  /** Dòng migrate cần bác sĩ rà lại trên app. */
  needsReview?: boolean
  /** Chuỗi Default_Usage gốc từ Sheet — chỉ nội bộ, không in/Portal. */
  legacyRawUsage?: string
  /** Medicine_ID gốc từ Sheet (để đối chiếu trùng mã). */
  legacyMedicineId?: string | null
  /** Từ khóa tìm kiếm không dấu (tên thương mại, viết tắt…). */
  searchKeywords?: string[]
  active: boolean
  updatedAt: Timestamp
  updatedBy?: string
}

/* ------------------------------------------------------------------ */
/* Token tra cứu                                                       */
/* ------------------------------------------------------------------ */

export interface ShareTokenPatient {
  patientCode: string
  fullName: string
  dob: IsoDate
  gender: Gender
}

export interface ShareTokenHistoryItem {
  visitDate: IsoDate
  diagnoses: string[]
  finalRx: FinalRefraction | null
  lensType?: LensType | null
}

/** Snapshot chỉ-đọc để bệnh nhân xem qua QR, không cần đăng nhập. */
export interface ShareTokenPayload {
  patient: ShareTokenPatient
  encounter: {
    encounterCode: string
    visitDate: IsoDate
    chiefComplaint: string
    diagnoses: Diagnosis[]
    /** Thị lực lâm sàng (BCVA) — Portal đọc `va.bcOd/bcOs`. */
    va?: VisualAcuity | null
    iop?: IntraocularPressure | null
    /** Tóm tắt khám thực thể dạng chữ; không phải toàn bộ 9 bộ phận. */
    examSummary?: string
    oldRx?: OldRefraction | null
    objective?: ObjectiveRefraction | null
    subjective?: SubjectiveRefraction | null
    finalRx: FinalRefraction | null
    /** Thông số Áp tròng / Ortho-K — in trên Đơn kính, Bệnh án và Portal. */
    contactLensSpec?: ContactLensSpec | null
    prescriptionItems: PrescriptionItem[]
    /** Hướng xử trí — hiện ở thẻ Chẩn đoán/Hướng xử trí/Hẹn tái khám. */
    treatmentPlan: string
    /** Chỉ có khi < 72 tháng hoặc lượt khám có đơn thuốc. */
    weightKg?: number | null
    followUpDate?: IsoDate | null
    followUpNote?: string
    lensType?: LensType | null
    lensTypeNote?: string
    prism?: PrismPair | null
    instructions?: string
    generalAdvice?: string
  }
  /** Tối đa 20 lần khám gần nhất (quyết định QR xem kèm lịch sử tóm tắt). */
  history: ShareTokenHistoryItem[]
}

/** Document `share_tokens/{tokenId}`; tokenId >= 32 ký tự base64url (256-bit). */
export interface ShareToken {
  patientId: string
  encounterId: string
  expiresAt: Timestamp
  revoked: boolean
  createdAt: Timestamp
  createdBy: string
  payload: ShareTokenPayload
  /** Truy vết tạo/gia hạn/thu hồi (7 | 30 | 90 ngày). */
  ttlDays?: 7 | 30 | 90
  updatedAt?: Timestamp
  updatedBy?: string
  extendedAt?: Timestamp | null
  extendedBy?: string | null
  revokedAt?: Timestamp | null
  revokedBy?: string | null
}
