#!/usr/bin/env node
/**
 * seed.ts — print-test-001: 3 ca MẪU GIẢ để in thử A4 bằng printEngine hiện tại.
 *
 * Tuyệt đối KHÔNG dùng dữ liệu bệnh nhân thật, KHÔNG ghi Firestore. Mọi tên/
 * SĐT/CCCD/địa chỉ đều là chuỗi giả có nhãn (TEST).
 *
 * Mỗi ca đủ dữ liệu cho cả 3 loại giấy (bệnh án / đơn kính / đơn thuốc). Chỗ
 * không áp dụng thì để trống đúng luật in (ví dụ đơn thuốc không có lịch sử).
 *
 * QR: tokenId GIẢ 43 ký tự base64url (sha256, không phải token thật), URL lấy
 * từ `buildLookupUrl` của printEngine. Ca 1 TTL 30 ngày, Ca 2 TTL 90 ngày,
 * Ca 3 in ở mode 'portal' (không truyền qrSvg — đúng hành vi portal).
 *
 * Chạy gián tiếp qua `scripts/print-test/render.ts`.
 */

import { createHash } from 'node:crypto'
import {
  DEFAULT_PUBLIC_ORIGIN,
  buildLookupUrl,
  renderQrSvg,
} from '../../src/core/printEngine/index.ts'
import type {
  ClinicInfo,
  ContactLensSpec,
  Diagnosis,
  EncounterExam,
  EyeFindings,
  FinalRefraction,
  IntraocularPressure,
  ObjectiveRefraction,
  OldRefraction,
  PrescriptionItem,
  ShareTokenHistoryItem,
  SubjectiveRefraction,
  VisualAcuity,
} from '../../src/types/firestore.ts'
import type {
  GlassesRxPrintData,
  MedicalRecordPrintData,
  PrescriptionPrintData,
} from '../../src/core/printEngine/index.ts'

/** 5 dòng clinicInfo đã chốt 6/12/2026. */
export const CLINIC_INFO: ClinicInfo = {
  name: 'Phòng khám Mắt Cầu Vồng',
  address:
    'Cụm Bông, Trang Liệt 3, Tổ dân phố Trang Hạ, Đồng Nguyên, Bắc Ninh',
  phone: '0973792103',
  hours: 'T2–T6 18–21h / T7–CN 8–11h & 14–17h',
  doctorTitle: 'BS CK1',
  doctorName: 'Ngô Hữu Thế',
}

export const VISIT_DATE = '2026-12-06'

const TOKEN_CREATED_AT = new Date('2026-12-06T09:00:00+07:00')
const DAY_MS = 24 * 60 * 60 * 1000

/** tokenId GIẢ: sha256 → base64url = 43 ký tự, không lưu Firestore. */
function fakeTokenId(label: string): string {
  return createHash('sha256')
    .update(`print-test-001:fake-token:${label}`)
    .digest('base64url')
}

function expiryAfter(ttlDays: number): Date {
  return new Date(TOKEN_CREATED_AT.getTime() + ttlDays * DAY_MS)
}

/**
 * printEngine đọc `import.meta.env` của Vite; khi chạy bằng tsx/Node biến này
 * không tồn tại. Fallback dùng đúng `DEFAULT_PUBLIC_ORIGIN` của printEngine nên
 * URL sinh ra giống hệt môi trường Vite mặc định.
 */
function lookupUrl(tokenId: string): string {
  try {
    return buildLookupUrl(tokenId)
  } catch {
    return `${DEFAULT_PUBLIC_ORIGIN}/#/lookup?t=${encodeURIComponent(tokenId)}`
  }
}

function eye(sph: number | null, cyl: number | null, axis: number | null) {
  return { sph, cyl, axis }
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

function va(rows: {
  uc: [string, string]
  cc: [string, string]
  ph: [string, string]
  bc: [string, string]
}): VisualAcuity {
  return {
    ucOd: rows.uc[0],
    ucOs: rows.uc[1],
    ccOd: rows.cc[0],
    ccOs: rows.cc[1],
    phOd: rows.ph[0],
    phOs: rows.ph[1],
    bcOd: rows.bc[0],
    bcOs: rows.bc[1],
    bcVaSource: { od: 'manual', os: 'manual' },
  }
}

/* ------------------------------------------------------------------ */
/* Ca 1 — bệnh nhi 56 tháng, viêm kết mạc, đơn thuốc 10 dòng           */
/* ------------------------------------------------------------------ */

const ca1AgeMonths = 56 // dob 2022-03-15 tại visitDate 2026-12-06
const ca1WeightKg = 16.5

const ca1Exam: EncounterExam = {
  od: {
    ...emptyFindings(),
    eyelidLacrimal: 'Bình thường',
    conjunctiva: 'Sung huyết kết mạc',
    cornea: 'Bình thường',
    anteriorChamber: 'Bình thường',
    irisPupil: 'Bình thường',
    lens: 'Đục nhẹ vùng rìa',
    fundus: 'Gai thị hồng, mạch máu bình thường',
  },
  os: {
    ...emptyFindings(),
    eyelidLacrimal: 'Bình thường',
    conjunctiva: 'Sung huyết kết mạc',
    cornea: 'Bình thường',
    anteriorChamber: 'Bình thường',
    irisPupil: 'Bình thường',
    lens: 'Trong',
    fundus: 'Gai thị hồng, mạch máu bình thường',
  },
  otherFindings: '',
}

const ca1Diagnoses: Diagnosis[] = [
  { code: 'H10.9', name: 'Viêm kết mạc', eye: 'OU' },
  { code: 'H25.0', name: 'Đục thể thủy tinh sớm', eye: 'OD' },
]

const ca1Items: PrescriptionItem[] = [
  {
    lineId: 'CA1-L01',
    medicineId: 'MED-NACL',
    name: 'Nước muối sinh lý 0,9%',
    activeIngredient: 'Natriclorid',
    eye: 'OD',
    dosage: '1 giọt',
    frequency: '4 lần/ngày',
    durationDays: 7,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Rửa mắt phải trước khi nhỏ thuốc khác.',
  },
  {
    lineId: 'CA1-L02',
    medicineId: 'MED-TOBRA',
    name: 'Tobramycin 0,3% (TEST)',
    activeIngredient: 'Tobramycin',
    eye: 'OD',
    dosage: '1 giọt',
    frequency: '4 lần/ngày',
    durationDays: 7,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Nhỏ mắt phải, không chạm đầu lọ vào mắt.',
  },
  {
    lineId: 'CA1-L03',
    medicineId: 'MED-DEXA',
    name: 'Dexamethasone 0,1% (TEST)',
    activeIngredient: 'Dexamethasone',
    eye: 'OS',
    dosage: '1 giọt',
    frequency: '3 lần/ngày',
    durationDays: 5,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Nhỏ mắt trái, giảm liều dần theo hướng dẫn.',
  },
  {
    lineId: 'CA1-L04',
    medicineId: 'MED-NACL',
    name: 'Nước muối sinh lý 0,9%',
    activeIngredient: 'Natriclorid',
    eye: 'OS',
    dosage: '1 giọt',
    frequency: '4 lần/ngày',
    durationDays: 7,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Dùng riêng cho mắt trái (dòng trùng medicineId để test).',
  },
  {
    lineId: 'CA1-L05',
    medicineId: 'MED-OFLOX',
    name: 'Ofloxacin 0,3% (TEST)',
    activeIngredient: 'Ofloxacin',
    eye: 'OU',
    dosage: '1 giọt',
    frequency: '3 lần/ngày',
    durationDays: 5,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Nhỏ cả hai mắt, cách thuốc trước 5 phút.',
  },
  {
    lineId: 'CA1-L06',
    medicineId: 'MED-AZI',
    name: 'Azithromycin 250 mg (TEST)',
    activeIngredient: 'Azithromycin',
    eye: 'PO',
    dosage: '1 viên',
    frequency: '1 lần/ngày',
    durationDays: 3,
    quantity: 3,
    unit: 'viên',
    instruction: 'Uống sau ăn, đủ 3 ngày.',
  },
  {
    lineId: 'CA1-L07',
    medicineId: 'MED-PARA',
    name: 'Paracetamol 500 mg (TEST)',
    activeIngredient: 'Paracetamol',
    eye: 'PO',
    dosage: '1/2 viên',
    frequency: 'Khi sốt, cách ≥6 giờ',
    durationDays: 3,
    quantity: 12,
    unit: 'viên',
    instruction: 'Chỉ dùng khi trẻ sốt hoặc đau nhiều.',
  },
  {
    lineId: 'CA1-L08',
    medicineId: 'MED-VITA',
    name: 'Vitamin A 5000 IU (TEST)',
    activeIngredient: 'Retinol',
    eye: 'PO',
    dosage: '1 viên',
    frequency: '1 lần/ngày',
    durationDays: 10,
    quantity: 10,
    unit: 'viên',
    instruction: 'Uống cùng bữa ăn có chất béo.',
  },
  {
    lineId: 'CA1-L09',
    medicineId: 'MED-OLO',
    name: 'Olopatadine 0,1% (TEST)',
    activeIngredient: 'Olopatadine',
    eye: 'OU',
    dosage: '1 giọt',
    frequency: '2 lần/ngày',
    durationDays: 7,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Nhỏ cả hai mắt khi ngứa nhiều.',
  },
  {
    lineId: 'CA1-L10',
    medicineId: null,
    name: 'Kem dưỡng ẩm mí mắt (TEST)',
    activeIngredient: 'Petrolatum',
    eye: 'OTHER',
    dosage: 'Lượng nhỏ',
    frequency: '2 lần/ngày',
    durationDays: 7,
    quantity: 1,
    unit: 'tuýp',
    instruction: 'Bôi ngoài da mí mắt, tránh tiếp xúc trực tiếp với mắt.',
  },
]

const ca1Rx: FinalRefraction = {
  od: eye(1.0, -0.5, 90),
  os: eye(1.25, -0.5, 85),
  addOd: null,
  addOs: null,
  pdFar: 52,
  pdNear: null,
  vaOd: '10/10',
  vaOs: '10/10',
  prism: null,
}

const ca1MedicalBase: Omit<
  MedicalRecordPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patient: {
    fullName: 'Nguyễn Thị Ca Một (TEST)',
    patientCode: 'TEST-CA1',
    dob: '2022-03-15',
    gender: 'F',
    phone: '0900000001',
    secondaryPhone: null,
    nationalId: null,
    address: 'Xóm Test, Xã Giả Lập, Bắc Ninh',
    guardian: {
      name: 'Trần Thị Giám Hộ (TEST)',
      relation: 'Mẹ',
      phone: '0900000031',
      nationalId: '001199000031',
    },
    allergies: 'Sulfonamide',
  },
  encounterCode: 'TEST-CA1-2606',
  visitDate: VISIT_DATE,
  chiefComplaint: 'Đỏ mắt, chảy ghèn 3 ngày (dữ liệu mẫu).',
  hpi: 'Trẻ được mẹ đưa đến khám vì đỏ mắt phải nhiều hơn mắt trái, có ghèn vàng buổi sáng.',
  history: 'Không có bệnh lý mạn tính; chưa từng phẫu thuật mắt.',
  va: va({
    uc: ['4/10', '5/10'],
    cc: ['8/10', '9/10'],
    ph: ['9/10', '10/10'],
    bc: ['10/10', '10/10'],
  }),
  iop: {
    od: 24,
    os: 24,
    method: 'Goldmann',
  } satisfies IntraocularPressure,
  exam: ca1Exam,
  examShowEmpty: false,
  diagnoses: ca1Diagnoses,
  treatmentPlan:
    'Rửa mắt bằng nước muối sinh lý, nhỏ thuốc đúng liều. Không dụi mắt, không tự mua thuốc có corticoid. Tái khám nếu đỏ tăng, đau nhức hoặc nhìn mờ.',
  internalDoctorNote:
    'GHI-CHU-NOI-BO-CA1-KHONG-DUOC-IN (ghi chú nội bộ kiểm chứng).',
  weightKg: ca1WeightKg,
  patientAgeMonths: ca1AgeMonths,
  followUpDate: '2026-12-13',
  followUpNote: 'Tái khám kiểm tra kết mạc và nhãn áp sau 1 tuần.',
  prescription: {
    items: ca1Items,
    generalAdvice:
      'Vệ sinh tay trước và sau khi nhỏ thuốc; dùng khăn riêng cho trẻ; nghỉ học 2 ngày đầu nếu còn ghèn nhiều.',
  },
  oldRx: null,
  objective: null,
  subjective: null,
  contactLensSpec: null,
  rxHistory: [],
  glassesRx: {
    finalRx: ca1Rx,
    lensType: 'SV_Glasses',
    lensTypeNote: 'Tròng đơn tròng chống tia UV (TEST)',
    instructions: 'Đeo khi học và khi xem màn hình; vệ sinh kính bằng khăn mềm.',
  },
}

const ca1PrescriptionBase: Omit<
  PrescriptionPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patient: ca1MedicalBase.patient,
  encounterCode: ca1MedicalBase.encounterCode,
  visitDate: VISIT_DATE,
  weightKg: ca1WeightKg,
  patientAgeMonths: ca1AgeMonths,
  diagnoses: ca1Diagnoses,
  items: ca1Items,
  generalAdvice: ca1MedicalBase.prescription?.generalAdvice ?? '',
  followUpDate: '2026-12-13',
  followUpNote: 'Tái khám sau 1 tuần hoặc sớm hơn nếu đau tăng.',
  internalDoctorNote:
    'GHI-CHU-NOI-BO-CA1-KHONG-DUOC-IN (ghi chú nội bộ kiểm chứng).',
}

const ca1GlassesBase: Omit<
  GlassesRxPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patientName: 'Nguyễn Thị Ca Một (TEST)',
  patientCode: 'TEST-CA1',
  dob: '2022-03-15',
  gender: 'F',
  phone: '0900000001',
  secondaryPhone: null,
  nationalId: null,
  address: 'Xóm Test, Xã Giả Lập, Bắc Ninh',
  guardian: {
    name: 'Trần Thị Giám Hộ (TEST)',
    relation: 'Mẹ',
    phone: '0900000031',
    nationalId: '001199000031',
  },
  encounterCode: 'TEST-CA1-2606',
  patientAgeMonths: ca1AgeMonths,
  visitDate: VISIT_DATE,
  finalRx: ca1Rx,
  lensType: 'SV_Glasses',
  lensTypeNote: 'Tròng đơn tròng chống tia UV (TEST)',
  instructions: 'Đeo khi học và khi xem màn hình; vệ sinh kính bằng khăn mềm.',
  oldRx: null,
  contactLensSpec: null,
  va: ca1MedicalBase.va,
  followUpDate: '2026-12-13',
  followUpNote: 'Tái khám kiểm tra thị lực sau 1 tuần.',
  history: [],
  internalDoctorNote:
    'GHI-CHU-NOI-BO-CA1-KHONG-DUOC-IN (ghi chú nội bộ kiểm chứng).',
}

/* ------------------------------------------------------------------ */
/* Ca 2 — người lớn, đơn kính đa tròng + lăng kính, 3 lần khám trước   */
/* ------------------------------------------------------------------ */

const ca2OldRx: OldRefraction = {
  od: eye(-1.5, -1.0, 90),
  os: eye(-1.75, -1.25, 85),
  addOd: 1.75,
  addOs: 1.75,
  pd: 63,
  pdNear: 59,
  prism: {
    od: { power: 0.5, base: 'BO' },
    os: { power: 0.5, base: 'BI' },
  },
  vaOd: '8/10',
  vaOs: '8/10',
  note: 'Kính cũ đeo 3 năm, gọng trầy, đã lệch tâm (TEST).',
}

const ca2Objective: ObjectiveRefraction = {
  method: 'autorefractor',
  od: eye(-1.75, -1.25, 90),
  os: eye(-2.0, -1.5, 85),
}

const ca2Subjective: SubjectiveRefraction = {
  od: eye(-1.75, -1.25, 90),
  os: eye(-2.0, -1.5, 85),
  vaOd: '10/10',
  vaOs: '10/10',
  trialNote: 'Hạ 0.25D cầu để dễ thích nghi, bệnh nhân chấp nhận (TEST).',
}

const ca2FinalRx: FinalRefraction = {
  od: eye(-1.75, -1.25, 90),
  os: eye(-2.0, -1.5, 85),
  addOd: 2.0,
  addOs: 2.0,
  pdFar: 64,
  pdNear: 60,
  vaOd: '10/10',
  vaOs: '10/10',
  prism: {
    od: { power: 1.5, base: 'BO' },
    os: { power: 1.0, base: 'BI' },
  },
}

const ca2History: ShareTokenHistoryItem[] = [
  {
    visitDate: '2026-06-15',
    diagnoses: ['Rối loạn điều tiết (TEST)'],
    finalRx: {
      od: eye(-1.5, -1.0, 90),
      os: eye(-1.75, -1.25, 85),
      addOd: 1.75,
      addOs: 1.75,
      pdFar: 63,
      pdNear: 59,
      vaOd: '10/10',
      vaOs: '10/10',
      prism: null,
    },
    lensType: 'Progressive',
  },
  {
    visitDate: '2025-12-10',
    diagnoses: ['Cận thị (TEST)', 'Loạn thị (TEST)'],
    finalRx: {
      od: eye(-1.25, -0.75, 90),
      os: eye(-1.5, -1.0, 85),
      addOd: null,
      addOs: null,
      pdFar: 63,
      pdNear: null,
      vaOd: '10/10',
      vaOs: '10/10',
      prism: null,
    },
    lensType: 'SV_Glasses',
  },
  {
    visitDate: '2025-03-20',
    diagnoses: ['Cận thị (TEST)'],
    finalRx: {
      od: eye(-1.0, -0.5, 90),
      os: eye(-1.25, -0.75, 85),
      addOd: null,
      addOs: null,
      pdFar: 62.5,
      pdNear: null,
      vaOd: '10/10',
      vaOs: '10/10',
      prism: null,
    },
    lensType: 'SV_Glasses',
  },
]

const ca2Diagnoses: Diagnosis[] = [
  { code: 'H52.4', name: 'Lão thị', eye: 'OU' },
  { code: 'H52.2', name: 'Loạn thị', eye: 'OU' },
  { code: 'H50.9', name: 'Lác ẩn nhẹ', eye: 'OS' },
]

const ca2Items: PrescriptionItem[] = [
  {
    lineId: 'CA2-L01',
    medicineId: 'MED-ARTI',
    name: 'Nước mắt nhân tạo 0,3% (TEST)',
    activeIngredient: 'Hypromellose',
    eye: 'OU',
    dosage: '1 giọt',
    frequency: '4 lần/ngày',
    durationDays: 30,
    quantity: 2,
    unit: 'lọ',
    instruction: 'Nhỏ khi khô mắt, cách thuốc khác 5 phút.',
  },
  {
    lineId: 'CA2-L02',
    medicineId: 'MED-LUTEIN',
    name: 'Lutein 20 mg (TEST)',
    activeIngredient: 'Lutein',
    eye: 'PO',
    dosage: '1 viên',
    frequency: '1 lần/ngày',
    durationDays: 30,
    quantity: 30,
    unit: 'viên',
    instruction: 'Uống sau bữa ăn sáng.',
  },
]

const ca2MedicalBase: Omit<
  MedicalRecordPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patient: {
    fullName: 'Nguyễn Văn Ca Hai (TEST)',
    patientCode: 'TEST-CA2',
    dob: '1980-07-20',
    gender: 'M',
    phone: '0900000002',
    secondaryPhone: '0900000021',
    nationalId: '001199000002',
    address: 'Số 2 Đường Giả Lập, Bắc Ninh',
    guardian: null,
    allergies: 'Không ghi nhận dị ứng thuốc',
  },
  encounterCode: 'TEST-CA2-2606',
  visitDate: VISIT_DATE,
  chiefComplaint: 'Nhìn mờ khi đọc sách, mỏi mắt cuối ngày (dữ liệu mẫu).',
  hpi: 'Tình trạng tăng dần 6 tháng, nặng hơn khi làm việc máy tính.',
  history: 'Đeo kính cận 3 năm; không bệnh lý toàn thân.',
  va: va({
    uc: ['2/10', '2/10'],
    cc: ['8/10', '8/10'],
    ph: ['9/10', '9/10'],
    bc: ['10/10', '10/10'],
  }),
  iop: { od: 18, os: 17, method: 'Không tiếp xúc' },
  exam: {
    od: {
      eyelidLacrimal: 'Bình thường',
      conjunctiva: 'Bình thường',
      cornea: 'Bình thường',
      anteriorChamber: 'Bình thường',
      irisPupil: 'Bình thường',
      lens: 'Bình thường',
      vitreous: 'Bình thường',
      fundus: 'Bình thường',
      motilityOrbit: 'Bình thường',
    },
    os: {
      eyelidLacrimal: 'Bình thường',
      conjunctiva: 'Bình thường',
      cornea: 'Bình thường',
      anteriorChamber: 'Bình thường',
      irisPupil: 'Bình thường',
      lens: 'Bình thường',
      vitreous: 'Bình thường',
      fundus: 'Bình thường',
      motilityOrbit: 'Bình thường',
    },
    otherFindings: '',
  },
  examShowEmpty: false,
  diagnoses: ca2Diagnoses,
  treatmentPlan:
    'Đeo kính đa tròng đúng độ, nghỉ mắt 20 giây mỗi 20 phút. Tái khám sau 6 tháng hoặc khi thấy mỏi mắt nhiều.',
  internalDoctorNote: 'GHI-CHU-NOI-BO-CA2-KHONG-DUOC-IN.',
  weightKg: null,
  patientAgeMonths: null,
  followUpDate: '2027-06-10',
  followUpNote: 'Tái khám kiểm tra độ kính và lăng kính.',
  prescription: {
    items: ca2Items,
    generalAdvice: 'Nhỏ nước mắt nhân tạo khi làm việc máy tính; tránh thức khuya.',
  },
  oldRx: ca2OldRx,
  objective: ca2Objective,
  subjective: ca2Subjective,
  contactLensSpec: null,
  rxHistory: ca2History,
  glassesRx: {
    finalRx: ca2FinalRx,
    lensType: 'Progressive',
    lensTypeNote: 'Essilor Varilux Comfort 3.0 (TEST)',
    instructions:
      'Đeo thường xuyên; 1 tuần đầu đi lại chậm, không nhìn xuống cầu thang qua vùng gần.',
  },
}

const ca2PrescriptionBase: Omit<
  PrescriptionPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patient: ca2MedicalBase.patient,
  encounterCode: ca2MedicalBase.encounterCode,
  visitDate: VISIT_DATE,
  weightKg: null,
  patientAgeMonths: null,
  diagnoses: ca2Diagnoses,
  items: ca2Items,
  generalAdvice: ca2MedicalBase.prescription?.generalAdvice ?? '',
  followUpDate: '2027-06-10',
  followUpNote: 'Tái khám sau 6 tháng.',
  internalDoctorNote: 'GHI-CHU-NOI-BO-CA2-KHONG-DUOC-IN.',
}

const ca2GlassesBase: Omit<
  GlassesRxPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patientName: 'Nguyễn Văn Ca Hai (TEST)',
  patientCode: 'TEST-CA2',
  dob: '1980-07-20',
  gender: 'M',
  phone: '0900000002',
  secondaryPhone: '0900000021',
  nationalId: '001199000002',
  address: 'Số 2 Đường Giả Lập, Bắc Ninh',
  guardian: null,
  encounterCode: 'TEST-CA2-2606',
  patientAgeMonths: null,
  visitDate: VISIT_DATE,
  finalRx: ca2FinalRx,
  lensType: 'Progressive',
  lensTypeNote: 'Essilor Varilux Comfort 3.0 (TEST)',
  instructions:
    'Đeo thường xuyên; 1 tuần đầu đi lại chậm, không nhìn xuống cầu thang qua vùng gần.',
  oldRx: ca2OldRx,
  contactLensSpec: null,
  va: ca2MedicalBase.va,
  followUpDate: '2027-06-10',
  followUpNote: 'Tái khám kiểm tra độ kính sau 6 tháng.',
  history: ca2History,
  internalDoctorNote: 'GHI-CHU-NOI-BO-CA2-KHONG-DUOC-IN.',
}

/* ------------------------------------------------------------------ */
/* Ca 3 — Ortho-K, in ở mode 'portal' (PII phải bị ẩn)                 */
/* ------------------------------------------------------------------ */

const ca3ContactLens: ContactLensSpec = {
  bcOd: 8.6,
  bcOs: 8.7,
  diaOd: 10.6,
  diaOs: 10.6,
  brand: 'Paragon CRT (TEST)',
  wearSchedule: 'Đeo ban đêm 7–8 giờ, tháo khi thức dậy; ngủ đủ giấc.',
}

const ca3FinalRx: FinalRefraction = {
  od: eye(-3.0, -0.75, 180),
  os: eye(-3.25, -1.0, 175),
  addOd: null,
  addOs: null,
  pdFar: 63,
  pdNear: null,
  vaOd: '10/10',
  vaOs: '10/10',
  prism: null,
}

const ca3OldRx: OldRefraction = {
  od: eye(-3.5, -1.0, 180),
  os: eye(-3.75, -1.0, 175),
  addOd: null,
  addOs: null,
  pd: 63,
  pdNear: null,
  prism: null,
  vaOd: '8/10',
  vaOs: '8/10',
  note: 'Kính gọng cũ dùng ban ngày (TEST).',
}

const ca3Objective: ObjectiveRefraction = {
  method: 'autorefractor',
  od: eye(-3.25, -1.0, 180),
  os: eye(-3.5, -1.0, 175),
}

const ca3Diagnoses: Diagnosis[] = [
  { code: 'H52.1', name: 'Cận thị', eye: 'OU' },
  { code: 'H52.2', name: 'Loạn thị', eye: 'OU' },
]

const ca3Items: PrescriptionItem[] = [
  {
    lineId: 'CA3-L01',
    medicineId: 'MED-ARTI',
    name: 'Nước mắt nhân tạo 0,3% (TEST)',
    activeIngredient: 'Hypromellose',
    eye: 'OU',
    dosage: '1 giọt',
    frequency: '2 lần/ngày',
    durationDays: 30,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Nhỏ trước khi tháo kính áp tròng buổi sáng.',
  },
]

const ca3MedicalBase: Omit<
  MedicalRecordPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patient: {
    fullName: 'Nguyễn Văn Ca Ba (TEST)',
    patientCode: 'TEST-CA3',
    dob: '2008-11-02',
    gender: 'M',
    phone: '0900000003',
    secondaryPhone: '0900000031',
    nationalId: '001199000003',
    address: 'Xóm Test, Xã Giả Lập, Bắc Ninh',
    guardian: {
      name: 'Người Giám Hộ Giả (TEST)',
      relation: 'Bố',
      phone: '0900000032',
      nationalId: '001199000032',
    },
    allergies: 'Không ghi nhận dị ứng thuốc',
  },
  encounterCode: 'TEST-CA3-2606',
  visitDate: VISIT_DATE,
  chiefComplaint: 'Tái khám Ortho-K định kỳ (dữ liệu mẫu).',
  hpi: 'Đeo kính Ortho-K ban đêm 8 tháng, thị lực ban ngày ổn định.',
  history: 'Cận thị tiến triển, đã ngừng kính gọng ban ngày.',
  va: va({
    uc: ['3/10', '3/10'],
    cc: ['9/10', '9/10'],
    ph: ['10/10', '10/10'],
    bc: ['10/10', '10/10'],
  }),
  iop: { od: 16, os: 15, method: 'Không tiếp xúc' },
  exam: {
    od: {
      eyelidLacrimal: 'Bình thường',
      conjunctiva: 'Bình thường',
      cornea: 'Bình thường',
      anteriorChamber: 'Bình thường',
      irisPupil: 'Bình thường',
      lens: 'Bình thường',
      vitreous: 'Bình thường',
      fundus: 'Bình thường',
      motilityOrbit: 'Bình thường',
    },
    os: {
      eyelidLacrimal: 'Bình thường',
      conjunctiva: 'Bình thường',
      cornea: 'Bình thường',
      anteriorChamber: 'Bình thường',
      irisPupil: 'Bình thường',
      lens: 'Bình thường',
      vitreous: 'Bình thường',
      fundus: 'Bình thường',
      motilityOrbit: 'Bình thường',
    },
    otherFindings: 'Giác mạc trong, không tổn thương (TEST).',
  },
  examShowEmpty: false,
  diagnoses: ca3Diagnoses,
  treatmentPlan:
    'Tiếp tục đeo kính Ortho-K ban đêm, vệ sinh tay và dung dịch đúng quy trình. Tái khám 3 tháng/lần.',
  internalDoctorNote: 'GHI-CHU-NOI-BO-CA3-KHONG-DUOC-IN (PII test).',
  weightKg: null,
  patientAgeMonths: null,
  followUpDate: '2027-03-06',
  followUpNote: 'Tái khám kiểm tra giác mạc và độ ổn định.',
  prescription: {
    items: ca3Items,
    generalAdvice: 'Không ngủ trưa khi còn đeo kính; thay hộp đựng dung dịch mỗi tháng.',
  },
  oldRx: ca3OldRx,
  objective: ca3Objective,
  subjective: null,
  contactLensSpec: ca3ContactLens,
  rxHistory: [],
  glassesRx: null,
}

const ca3PrescriptionBase: Omit<
  PrescriptionPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patient: ca3MedicalBase.patient,
  encounterCode: ca3MedicalBase.encounterCode,
  visitDate: VISIT_DATE,
  weightKg: null,
  patientAgeMonths: null,
  diagnoses: ca3Diagnoses,
  items: ca3Items,
  generalAdvice: ca3MedicalBase.prescription?.generalAdvice ?? '',
  followUpDate: '2027-03-06',
  followUpNote: 'Tái khám sau 3 tháng.',
  internalDoctorNote: 'GHI-CHU-NOI-BO-CA3-KHONG-DUOC-IN (PII test).',
}

const ca3GlassesBase: Omit<
  GlassesRxPrintData,
  'mode' | 'clinicInfo' | 'tokenId' | 'expiresAt' | 'tokenTtlDays' | 'tokenCreatedAt' | 'qrSvg'
> = {
  patientName: 'Nguyễn Văn Ca Ba (TEST)',
  patientCode: 'TEST-CA3',
  dob: '2008-11-02',
  gender: 'M',
  phone: '0900000003',
  secondaryPhone: '0900000031',
  nationalId: '001199000003',
  address: 'Xóm Test, Xã Giả Lập, Bắc Ninh',
  guardian: {
    name: 'Người Giám Hộ Giả (TEST)',
    relation: 'Bố',
    phone: '0900000032',
    nationalId: '001199000032',
  },
  encounterCode: 'TEST-CA3-2606',
  patientAgeMonths: null,
  visitDate: VISIT_DATE,
  finalRx: ca3FinalRx,
  lensType: 'Ortho_K',
  lensTypeNote: 'Paragon CRT (TEST)',
  instructions:
    'Đeo ban đêm 7–8 giờ; rửa tay và vệ sinh kính bằng dung dịch chuyên dụng mỗi sáng.',
  oldRx: ca3OldRx,
  contactLensSpec: ca3ContactLens,
  va: ca3MedicalBase.va,
  followUpDate: '2027-03-06',
  followUpNote: 'Tái khám kiểm tra giác mạc sau 3 tháng.',
  history: [],
  internalDoctorNote: 'GHI-CHU-NOI-BO-CA3-KHONG-DUOC-IN (PII test).',
}

/* ------------------------------------------------------------------ */

export interface PrintTestCase {
  key: 'ca1' | 'ca2' | 'ca3'
  label: string
  tokenId: string
  tokenTtlDays: 30 | 90
  tokenCreatedAt: Date
  expiresAt: Date
  medical: MedicalRecordPrintData
  prescription: PrescriptionPrintData
  glasses: GlassesRxPrintData
}

const ca1TokenId = fakeTokenId('ca1')
const ca2TokenId = fakeTokenId('ca2')
const ca3TokenId = fakeTokenId('ca3')

const ca1ExpiresAt = expiryAfter(30)
const ca2ExpiresAt = expiryAfter(90)
const ca3ExpiresAt = expiryAfter(30)

const ca1QrSvg = await renderQrSvg(lookupUrl(ca1TokenId))
const ca2QrSvg = await renderQrSvg(lookupUrl(ca2TokenId))

export const ca1: PrintTestCase = {
  key: 'ca1',
  label: 'Bệnh nhi 56 tháng — viêm kết mạc — đơn thuốc 10 dòng',
  tokenId: ca1TokenId,
  tokenTtlDays: 30,
  tokenCreatedAt: TOKEN_CREATED_AT,
  expiresAt: ca1ExpiresAt,
  medical: {
    ...ca1MedicalBase,
    mode: 'clinic',
    clinicInfo: CLINIC_INFO,
    tokenId: ca1TokenId,
    expiresAt: ca1ExpiresAt,
    tokenTtlDays: 30,
    tokenCreatedAt: TOKEN_CREATED_AT,
    qrSvg: ca1QrSvg,
  },
  prescription: {
    ...ca1PrescriptionBase,
    mode: 'clinic',
    clinicInfo: CLINIC_INFO,
    tokenId: ca1TokenId,
    expiresAt: ca1ExpiresAt,
    tokenTtlDays: 30,
    tokenCreatedAt: TOKEN_CREATED_AT,
    qrSvg: ca1QrSvg,
  },
  glasses: {
    ...ca1GlassesBase,
    mode: 'clinic',
    clinicInfo: CLINIC_INFO,
    tokenId: ca1TokenId,
    expiresAt: ca1ExpiresAt,
    tokenTtlDays: 30,
    tokenCreatedAt: TOKEN_CREATED_AT,
    qrSvg: ca1QrSvg,
  },
}

export const ca2: PrintTestCase = {
  key: 'ca2',
  label: 'Người lớn — đơn đa tròng + lăng kính — 3 lần khám trước',
  tokenId: ca2TokenId,
  tokenTtlDays: 90,
  tokenCreatedAt: TOKEN_CREATED_AT,
  expiresAt: ca2ExpiresAt,
  medical: {
    ...ca2MedicalBase,
    mode: 'clinic',
    clinicInfo: CLINIC_INFO,
    tokenId: ca2TokenId,
    expiresAt: ca2ExpiresAt,
    tokenTtlDays: 90,
    tokenCreatedAt: TOKEN_CREATED_AT,
    qrSvg: ca2QrSvg,
  },
  prescription: {
    ...ca2PrescriptionBase,
    mode: 'clinic',
    clinicInfo: CLINIC_INFO,
    tokenId: ca2TokenId,
    expiresAt: ca2ExpiresAt,
    tokenTtlDays: 90,
    tokenCreatedAt: TOKEN_CREATED_AT,
    qrSvg: ca2QrSvg,
  },
  glasses: {
    ...ca2GlassesBase,
    mode: 'clinic',
    clinicInfo: CLINIC_INFO,
    tokenId: ca2TokenId,
    expiresAt: ca2ExpiresAt,
    tokenTtlDays: 90,
    tokenCreatedAt: TOKEN_CREATED_AT,
    qrSvg: ca2QrSvg,
  },
}

/** Ca 3: portal — KHÔNG truyền qrSvg, printEngine tự ẩn QR + PII. */
export const ca3: PrintTestCase = {
  key: 'ca3',
  label: 'Ortho-K — in portal (PII phải ẩn)',
  tokenId: ca3TokenId,
  tokenTtlDays: 30,
  tokenCreatedAt: TOKEN_CREATED_AT,
  expiresAt: ca3ExpiresAt,
  medical: {
    ...ca3MedicalBase,
    mode: 'portal',
    clinicInfo: CLINIC_INFO,
    tokenId: ca3TokenId,
    expiresAt: ca3ExpiresAt,
    tokenTtlDays: 30,
    tokenCreatedAt: TOKEN_CREATED_AT,
  },
  prescription: {
    ...ca3PrescriptionBase,
    mode: 'portal',
    clinicInfo: CLINIC_INFO,
    tokenId: ca3TokenId,
    expiresAt: ca3ExpiresAt,
    tokenTtlDays: 30,
    tokenCreatedAt: TOKEN_CREATED_AT,
  },
  glasses: {
    ...ca3GlassesBase,
    mode: 'portal',
    clinicInfo: CLINIC_INFO,
    tokenId: ca3TokenId,
    expiresAt: ca3ExpiresAt,
    tokenTtlDays: 30,
    tokenCreatedAt: TOKEN_CREATED_AT,
  },
}

export const printTestCases: PrintTestCase[] = [ca1, ca2, ca3]
