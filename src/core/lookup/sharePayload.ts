/**
 * Dựng `share_tokens.payload` — một nguồn duy nhất cho cả ClinicPage và
 * Dashboard để không lệch trường.
 *
 * Tuyệt đối KHÔNG đưa vào payload:
 * - `patient.phone / address / nationalId / guardian` (0 PII liên hệ).
 * - `internalDoctorNote` (ghi chú nội bộ).
 * Rules `validSharePayload` cũng chặn các khóa này.
 */

import type {
  ContactLensSpec,
  Diagnosis,
  Encounter,
  EncounterExam,
  EyeFindings,
  FinalRefraction,
  IntraocularPressure,
  IsoDate,
  LensType,
  ObjectiveRefraction,
  OldRefraction,
  PrescriptionItem,
  ShareTokenHistoryItem,
  ShareTokenPayload,
  SubjectiveRefraction,
  VisualAcuity,
} from '../../types/firestore'

const MAX_HISTORY = 20
const EXAM_LABELS: Array<[keyof EyeFindings, string]> = [
  ['eyelidLacrimal', 'Mi mắt & Lệ bộ'],
  ['conjunctiva', 'Kết mạc'],
  ['cornea', 'Giác mạc'],
  ['anteriorChamber', 'Tiền phòng'],
  ['irisPupil', 'Mống mắt & Đồng tử'],
  ['lens', 'Thể thủy tinh'],
  ['vitreous', 'Dịch kính'],
  ['fundus', 'Đáy mắt'],
  ['motilityOrbit', 'Vận nhãn & Hốc mắt'],
]

function isNormal(value: string): boolean {
  const normalized = value.trim().toLowerCase()
  return normalized === 'bình thường' || normalized === 'bt'
}

/**
 * Tóm tắt khám thực thể gộp gọn như `examBlock` của bản in:
 * liệt kê bất thường trước, gom các bộ phận bình thường cả 2 mắt thành 1 câu,
 * không gộp bộ phận bỏ trống vào "Bình thường".
 */
export function summarizeExam(
  exam: EncounterExam | null | undefined,
): string {
  if (!exam) return ''
  const rows = EXAM_LABELS.map(([key, label]) => ({
    label,
    od: (exam.od[key] ?? '').trim(),
    os: (exam.os[key] ?? '').trim(),
  }))
  const entered = rows.filter((row) => row.od !== '' || row.os !== '')
  const abnormal = entered.filter(
    (row) => !(isNormal(row.od) && isNormal(row.os)),
  )
  const normalBoth = rows.filter(
    (row) => isNormal(row.od) && isNormal(row.os),
  )

  const parts: string[] = []
  if (abnormal.length > 0) {
    parts.push(
      abnormal
        .map(
          (row) =>
            `${row.label}: OD ${row.od || '—'}; OS ${row.os || '—'}`,
        )
        .join('; '),
    )
  }
  if (normalBoth.length > 0) {
    parts.push(
      `Bình thường cả 2 mắt: ${normalBoth
        .map((row) => row.label)
        .join(', ')}`,
    )
  }
  if (exam.otherFindings?.trim()) {
    parts.push(`Khác: ${exam.otherFindings.trim()}`)
  }
  return parts.join(' | ').slice(0, 2000)
}

export interface BuildSharePayloadInput {
  encounter: Encounter
  oldRx?: OldRefraction | null
  objective?: ObjectiveRefraction | null
  subjective?: SubjectiveRefraction | null
  contactLensSpec?: ContactLensSpec | null
  finalRx: FinalRefraction | null
  lensType?: LensType | null
  lensTypeNote?: string
  instructions?: string
  prescriptionItems?: PrescriptionItem[]
  generalAdvice?: string
  history?: ShareTokenHistoryItem[]
  /** Các trường form đang sửa, chưa lưu — ưu tiên hơn encounter đã lưu. */
  chiefComplaint?: string
  diagnoses?: Diagnosis[]
  treatmentPlan?: string
  va?: VisualAcuity
  iop?: IntraocularPressure
  exam?: EncounterExam
  weightKg?: number | null
  followUpDate?: IsoDate | null
  followUpNote?: string
}

/**
 * Payload chỉ-đọc. `weightKg` chỉ đưa vào khi trẻ < 72 tháng hoặc lượt khám có
 * đơn thuốc, đúng chốt plan-neon-reconcile §6.2.
 */
export function buildSharePayload(
  input: BuildSharePayloadInput,
): ShareTokenPayload {
  const { encounter } = input
  const snapshot = encounter.patientSnapshot
  const prescriptionItems = input.prescriptionItems ?? []
  const includeWeight =
    (encounter.patientAgeMonths ?? 999) < 72 || prescriptionItems.length > 0

  return {
    patient: {
      patientCode: snapshot.patientCode,
      fullName: snapshot.fullName,
      dob: snapshot.dob,
      gender: snapshot.gender,
    },
    encounter: {
      encounterCode: encounter.encounterCode,
      visitDate: encounter.visitDate,
      chiefComplaint: input.chiefComplaint ?? encounter.chiefComplaint,
      // Metadata nội bộ (source/icdVersion) không rò ra Portal.
      diagnoses: (input.diagnoses ?? encounter.diagnoses ?? [])
        .filter((item) => item.name.trim() !== '')
        .map((item) => ({
          code: item.code,
          name: item.name,
          eye: item.eye,
        })),
      va: input.va ?? encounter.va ?? null,
      iop: input.iop ?? encounter.iop ?? null,
      examSummary: summarizeExam(input.exam ?? encounter.exam),
      oldRx: input.oldRx ?? null,
      objective: input.objective ?? null,
      subjective: input.subjective ?? null,
      finalRx: input.finalRx,
      contactLensSpec: input.contactLensSpec ?? null,
      prescriptionItems,
      treatmentPlan: input.treatmentPlan ?? encounter.treatmentPlan ?? '',
      weightKg: includeWeight
        ? (input.weightKg ?? encounter.weightKg ?? null)
        : null,
      followUpDate:
        input.followUpDate !== undefined
          ? input.followUpDate
          : (encounter.followUpDate ?? null),
      followUpNote: input.followUpNote ?? encounter.followUpNote ?? '',
      lensType: input.lensType ?? null,
      lensTypeNote: input.lensTypeNote ?? '',
      prism: input.finalRx?.prism ?? null,
      instructions: input.instructions ?? '',
      generalAdvice: input.generalAdvice ?? '',
    },
    history: (input.history ?? []).slice(0, MAX_HISTORY),
  }
}
