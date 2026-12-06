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
  Diagnosis,
  Encounter,
  EncounterExam,
  EyeFindings,
  FinalRefraction,
  IntraocularPressure,
  IsoDate,
  LensType,
  PrescriptionItem,
  ShareTokenHistoryItem,
  ShareTokenPayload,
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

function summarizeEye(findings: EyeFindings | null | undefined): string {
  if (!findings) return ''
  return EXAM_LABELS.map(([key, label]) => {
    const value = (findings[key] ?? '').trim()
    return value === '' ? '' : `${label}: ${value}`
  })
    .filter((line) => line !== '')
    .join('; ')
}

/** Tóm tắt khám thực thể dạng chữ ngắn gọn (không phải toàn bộ 9 bộ phận). */
export function summarizeExam(
  exam: EncounterExam | null | undefined,
): string {
  if (!exam) return ''
  const parts: string[] = []
  const od = summarizeEye(exam.od)
  const os = summarizeEye(exam.os)
  if (od) parts.push(`OD: ${od}`)
  if (os) parts.push(`OS: ${os}`)
  if (exam.otherFindings?.trim()) {
    parts.push(`Khác: ${exam.otherFindings.trim()}`)
  }
  return parts.join(' | ').slice(0, 2000)
}

export interface BuildSharePayloadInput {
  encounter: Encounter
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
      diagnoses: (input.diagnoses ?? encounter.diagnoses ?? []).filter(
        (item) => item.name.trim() !== '',
      ),
      va: input.va ?? encounter.va ?? null,
      iop: input.iop ?? encounter.iop ?? null,
      examSummary: summarizeExam(input.exam ?? encounter.exam),
      finalRx: input.finalRx,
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
