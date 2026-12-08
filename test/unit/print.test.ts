import { describe, expect, it } from 'vitest'
import {
  ageMonthsAt,
  buildGlassesRxHtml,
  buildLookupUrl,
  buildMedicalRecordHtml,
  buildPrescriptionHtml,
  buildSectionsHtml,
  deriveTokenTtlDays,
  formatPrintDate,
  formatTokenExpiryCountdown,
  formatTokenExpiryText,
  formatVietnamDate,
  formatWeightKg,
  normalizeTokenTtlDays,
  remainingTokenDays,
  type GlassesRxPrintData,
  type MedicalRecordPrintData,
  type PrescriptionPrintData,
  type PrintPatient,
} from '../../src/core/printEngine'
import type {
  ClinicInfo,
  EncounterExam,
  EyeFindings,
  FinalRefraction,
  ObjectiveRefraction,
  OldRefraction,
  PrescriptionItem,
} from '../../src/types/firestore'

const CLINIC_INFO: ClinicInfo = {
  name: 'Phòng khám Mắt Cầu Vồng',
  address: 'Cụm Bông, Trang Liệt 3, Tổ dân phố Trang Hạ, Đồng Nguyên, Bắc Ninh',
  phone: '0973792103',
  hours: 'T2–T6 18–21h / T7–CN 8–11h & 14–17h',
  doctorTitle: 'BS CK1',
  doctorName: 'Ngô Hữu Thế',
}

const INTERNAL_NOTE = 'GHI CHÚ NỘI BỘ KHÔNG ĐƯỢC IN'

const PATIENT: PrintPatient = {
  fullName: 'Nguyễn Văn A',
  patientCode: 'CV-260601',
  dob: '2018-03-10',
  gender: 'M',
  phone: '0912345678',
  secondaryPhone: '0987654321',
  nationalId: '123456789012',
  address: 'Số 1 phố Mẫu, Bắc Ninh',
  guardian: {
    name: 'Trần Thị B',
    relation: 'Mẹ',
    phone: '0905111222',
    nationalId: '999888777666',
  },
  allergies: 'Dị ứng penicillin',
}

const FINAL_RX: FinalRefraction = {
  od: { sph: -2.25, cyl: -0.5, axis: 180 },
  os: { sph: -1.75, cyl: -0.25, axis: 175 },
  addOd: null,
  addOs: null,
  pdFar: 62,
  pdNear: null,
  vaOd: '10/10',
  vaOs: '9/10',
  prism: { od: { power: 2, base: 'BI' }, os: null },
}

const PRESCRIPTION_ITEMS: PrescriptionItem[] = [
  {
    lineId: 'line-1',
    medicineId: null,
    name: 'Nước muối sinh lý',
    activeIngredient: 'Natriclorid 0,9%',
    eye: 'OU',
    dosage: '1 giọt',
    frequency: '4 lần/ngày',
    durationDays: 7,
    quantity: 1,
    unit: 'lọ',
    instruction: 'Nhỏ đều hai mắt',
  },
  {
    lineId: 'line-2',
    medicineId: null,
    name: 'Vitamin A',
    activeIngredient: 'Retinol',
    eye: 'PO',
    dosage: '1 viên',
    frequency: '1 lần/ngày',
    durationDays: 10,
    quantity: 10,
    unit: 'viên',
    instruction: 'Uống sau ăn',
  },
]

function findings(overrides: Partial<EyeFindings> = {}): EyeFindings {
  return {
    eyelidLacrimal: 'Bình thường',
    conjunctiva: 'Bình thường',
    cornea: 'Bình thường',
    anteriorChamber: 'Bình thường',
    irisPupil: 'Bình thường',
    lens: 'Bình thường',
    vitreous: 'Bình thường',
    fundus: 'Bình thường',
    motilityOrbit: 'Bình thường',
    ...overrides,
  }
}

function exam(overrides: {
  od?: Partial<EyeFindings>
  os?: Partial<EyeFindings>
  otherFindings?: string
} = {}): EncounterExam {
  return {
    od: findings(overrides.od),
    os: findings(overrides.os),
    otherFindings: overrides.otherFindings ?? '',
  }
}

function glassesData(
  mode: 'clinic' | 'portal',
  overrides: Partial<GlassesRxPrintData> = {},
): GlassesRxPrintData {
  return {
    mode,
    clinicInfo: CLINIC_INFO,
    patientName: PATIENT.fullName,
    patientCode: PATIENT.patientCode,
    dob: PATIENT.dob,
    gender: PATIENT.gender,
    phone: PATIENT.phone,
    secondaryPhone: PATIENT.secondaryPhone,
    nationalId: PATIENT.nationalId,
    address: PATIENT.address,
    guardian: PATIENT.guardian,
    visitDate: '2026-12-06',
    finalRx: FINAL_RX,
    lensType: 'SV_Glasses',
    instructions: 'Đeo kính thường xuyên',
    internalDoctorNote: INTERNAL_NOTE,
    tokenId: 'token-abc',
    expiresAt: new Date('2027-01-05T00:00:00Z'),
    ...overrides,
  }
}

function medicalData(
  mode: 'clinic' | 'portal',
  overrides: Partial<MedicalRecordPrintData> = {},
): MedicalRecordPrintData {
  return {
    mode,
    clinicInfo: CLINIC_INFO,
    patient: PATIENT,
    encounterCode: 'ENC-20261206-001',
    visitDate: '2026-12-06',
    chiefComplaint: 'Mờ mắt khi nhìn xa',
    hpi: 'Khởi phát 3 tháng',
    history: 'Không bệnh nền',
    va: {
      ucOd: '3/10',
      ucOs: '4/10',
      ccOd: '10/10',
      ccOs: '10/10',
      phOd: '',
      phOs: '',
      bcOd: '10/10',
      bcOs: '9/10',
      bcVaSource: { od: 'finalRx', os: 'finalRx' },
    },
    iop: { od: 16, os: 17, method: 'NCT' },
    exam: exam(),
    diagnoses: [{ code: 'H52.1', name: 'Cận thị', eye: 'OU' }],
    treatmentPlan: 'Đeo kính đúng độ, tái khám sau 6 tháng',
    internalDoctorNote: INTERNAL_NOTE,
    weightKg: 32,
    patientAgeMonths: 104,
    followUpDate: '2027-06-06',
    followUpNote: 'Mang theo đơn kính cũ',
    prescription: { items: PRESCRIPTION_ITEMS, generalAdvice: 'Không dụi mắt' },
    glassesRx: {
      finalRx: FINAL_RX,
      lensType: 'SV_Glasses',
      instructions: 'Đeo kính thường xuyên',
    },
    tokenId: 'token-abc',
    expiresAt: new Date('2027-01-05T00:00:00Z'),
    ...overrides,
  }
}

function prescriptionData(
  mode: 'clinic' | 'portal',
  overrides: Partial<PrescriptionPrintData> = {},
): PrescriptionPrintData {
  return {
    mode,
    clinicInfo: CLINIC_INFO,
    patient: PATIENT,
    encounterCode: 'ENC-20261206-001',
    visitDate: '2026-12-06',
    weightKg: 14.5,
    patientAgeMonths: 36,
    items: PRESCRIPTION_ITEMS,
    generalAdvice: 'Uống nhiều nước, tái khám nếu đau',
    internalDoctorNote: INTERNAL_NOTE,
    tokenId: 'token-abc',
    expiresAt: new Date('2027-01-05T00:00:00Z'),
    ...overrides,
  }
}

const PII_VALUES = [
  '0912345678',
  '0987654321',
  '123456789012',
  'Số 1 phố Mẫu',
  'Trần Thị B',
  '0905111222',
  '999888777666',
]

const PII_LABELS = ['SĐT', 'Địa chỉ', 'CCCD', 'Người giám hộ', 'Giám hộ']

describe('printEngine — định dạng', () => {
  it('định dạng ngày Việt Nam và ngày ISO', () => {
    expect(formatPrintDate('2026-12-06')).toBe('06/12/2026')
    expect(formatPrintDate(new Date('2026-12-06T17:30:00Z'))).toBe('07/12/2026')
    expect(formatVietnamDate(new Date('2026-12-06T17:30:00Z'))).toBe(
      '07/12/2026',
    )
  })

  it('định dạng cân nặng và số tháng tuổi', () => {
    expect(formatWeightKg(14.5)).toBe('14,5 kg')
    expect(formatWeightKg(32)).toBe('32 kg')
    expect(formatWeightKg(null)).toBe('......... kg')
    expect(ageMonthsAt('2023-12-06', '2026-12-06')).toBe(36)
    expect(ageMonthsAt('2020-12-07', '2026-12-06')).toBe(71)
  })

  it('QR URL chỉ chứa token, không chứa PII', () => {
    const url = buildLookupUrl('token-abc')
    expect(url).toBe('https://pk.matcauvong.com/#/lookup?t=token-abc')
    for (const value of PII_VALUES) {
      expect(url).not.toContain(value)
    }
  })
})

describe('printEngine — hạn dùng link tra cứu', () => {
  const DAY = 24 * 60 * 60 * 1000
  const EXPIRES = new Date('2027-01-05T00:00:00Z')

  it('chỉ nhận TTL 7/30/90; ngoài khoảng trả null', () => {
    expect(normalizeTokenTtlDays(7)).toBe(7)
    expect(normalizeTokenTtlDays(30)).toBe(30)
    expect(normalizeTokenTtlDays(90)).toBe(90)
    expect(normalizeTokenTtlDays(45)).toBeNull()
    expect(normalizeTokenTtlDays(0)).toBeNull()
    expect(normalizeTokenTtlDays(null)).toBeNull()
  })

  it('suy N từ expiresAt - createdAt, chỉ nhận đúng 7/30/90', () => {
    expect(deriveTokenTtlDays(EXPIRES, new Date(EXPIRES.getTime() - 7 * DAY))).toBe(
      7,
    )
    expect(
      deriveTokenTtlDays(EXPIRES, new Date(EXPIRES.getTime() - 30 * DAY)),
    ).toBe(30)
    expect(
      deriveTokenTtlDays(EXPIRES, new Date(EXPIRES.getTime() - 90 * DAY)),
    ).toBe(90)
    expect(
      deriveTokenTtlDays(EXPIRES, new Date(EXPIRES.getTime() - 45 * DAY)),
    ).toBeNull()
  })

  it('định dạng đủ 7/30/90 ngày', () => {
    for (const days of [7, 30, 90] as const) {
      expect(formatTokenExpiryText({ expiresAt: EXPIRES, ttlDays: days })).toBe(
        `Link hết hạn sau ${days} ngày (đến 05/01/2027)`,
      )
    }
  })

  it('token đã gia hạn 90 ngày: suy từ createdAt cũ + expiresAt mới', () => {
    const createdAt = new Date('2026-10-07T00:00:00Z')
    expect(deriveTokenTtlDays(EXPIRES, createdAt)).toBe(90)
    expect(formatTokenExpiryText({ expiresAt: EXPIRES, createdAt })).toBe(
      'Link hết hạn sau 90 ngày (đến 05/01/2027)',
    )
  })

  it('hết hạn hôm nay và đã hết hạn trước đó', () => {
    const now = new Date('2027-01-05T03:00:00Z')
    expect(
      formatTokenExpiryText({
        expiresAt: new Date('2027-01-05T01:00:00Z'),
        ttlDays: 30,
        now,
      }),
    ).toBe('Link hết hạn hôm nay (05/01/2027)')
    expect(
      formatTokenExpiryText({
        expiresAt: new Date('2027-01-04T01:00:00Z'),
        ttlDays: 30,
        now,
      }),
    ).toBe('Link đã hết hạn (04/01/2027)')
  })

  it('ngoài 7/30/90 chỉ in ngày hết hạn như cũ', () => {
    expect(formatTokenExpiryText({ expiresAt: EXPIRES, ttlDays: 45 })).toBe(
      'Hiệu lực đến 05/01/2027',
    )
    expect(formatTokenExpiryText({ expiresAt: null, ttlDays: 30 })).toBe('')
  })

  it('nhãn Dashboard: còn N ngày / hết hạn hôm nay', () => {
    const now = new Date('2026-12-06T03:00:00Z')
    expect(remainingTokenDays(EXPIRES, now)).toBe(30)
    expect(formatTokenExpiryCountdown(EXPIRES, now)).toBe(
      'Hết hạn sau 30 ngày (05/01/2027)',
    )
    expect(
      formatTokenExpiryCountdown(new Date('2026-12-06T10:00:00Z'), now),
    ).toBe('Hết hạn hôm nay (06/12/2026)')
  })
})

describe('printEngine — MedicalRecordPrint', () => {
  it('in đủ trường bắt buộc, BCVA lấy từ encounters.va', () => {
    const html = buildMedicalRecordHtml(medicalData('clinic'))
    expect(html).toContain('BỆNH ÁN')
    expect(html).toContain('Nguyễn Văn A')
    expect(html).toContain('Mờ mắt khi nhìn xa')
    expect(html).toContain('Tốt nhất (BCVA)')
    expect(html).toContain('10/10')
    expect(html).toContain('9/10')
    expect(html).toContain('Nhãn áp')
    expect(html).toContain('Khám lâm sàng')
    expect(html).toContain('Cận thị')
    expect(html).toContain('Hướng xử trí')
    expect(html).toContain('Đeo kính đúng độ')
    expect(html).toContain('Hẹn tái khám')
    expect(html).toContain('06/06/2027')
  })

  it('Hướng xử trí nằm sau tóm tắt đơn kính/đơn thuốc và trước hẹn tái khám', () => {
    const html = buildMedicalRecordHtml(medicalData('clinic'))
    const glasses = html.indexOf('Khúc xạ (tóm tắt)')
    const prescription = html.indexOf('Đơn thuốc (tóm tắt)')
    const treatment = html.indexOf('Hướng xử trí')
    const followUp = html.indexOf('Hẹn tái khám')
    expect(glasses).toBeGreaterThan(-1)
    expect(prescription).toBeGreaterThan(glasses)
    expect(treatment).toBeGreaterThan(prescription)
    expect(followUp).toBeGreaterThan(treatment)
  })

  it('ẩn mục Hướng xử trí khi treatmentPlan rỗng', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', { treatmentPlan: '   ' }),
    )
    expect(html).not.toContain('Hướng xử trí')
  })

  it('9/9 bộ phận bình thường: liệt kê đủ 9, không lập bảng', () => {
    const html = buildMedicalRecordHtml(medicalData('clinic'))
    expect(html).toContain('Bình thường:')
    for (const label of [
      'Mi mắt &amp; Lệ bộ',
      'Kết mạc',
      'Giác mạc',
      'Tiền phòng',
      'Mống mắt &amp; Đồng tử',
      'Thể thủy tinh',
      'Dịch kính',
      'Đáy mắt',
      'Vận nhãn &amp; Hốc mắt',
    ]) {
      expect(html).toContain(label)
    }
    expect(html).not.toContain('Chưa khám')
    expect(html).not.toContain('<table class="exam"')
  })

  it('bộ phận bỏ trống không bị gộp vào câu Bình thường', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', {
        examShowEmpty: true,
        exam: exam({ od: { fundus: '' }, os: { fundus: '' } }),
      }),
    )
    const normalLine = /Bình thường:<\/b> ([^<]+)/.exec(html)?.[1] ?? ''
    expect(normalLine).toContain('Giác mạc')
    expect(normalLine).not.toContain('Đáy mắt')
    expect(html).toContain('Chưa khám:')
    expect(html).toContain('Đáy mắt')
  })

  it('có bộ phận bất thường: bảng chỉ chứa bộ phận khác thường + dòng bộ phận còn lại', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', {
        exam: exam({
          od: { cornea: 'Viêm giác mạc' },
          otherFindings: 'Có dị vật nhỏ',
        }),
      }),
    )
    expect(html).toContain('<table class="exam"')
    expect(html).toContain('Giác mạc')
    expect(html).toContain('Viêm giác mạc')
    expect(html).toContain('Các bộ phận bình thường cả 2 mắt:')
    expect(html).not.toContain('<td class="label">Kết mạc</td>')
    expect(html).toContain('Phát hiện khác:')
    expect(html).toContain('Có dị vật nhỏ')
  })
})

describe('printEngine — PrescriptionPrint', () => {
  it('trẻ < 72 tháng có cân nặng: in số dạng 14,5 kg', () => {
    const html = buildPrescriptionHtml(prescriptionData('clinic'))
    expect(html).toContain('Cân nặng:')
    expect(html).toContain('14,5 kg')
    expect(html).toContain('Nước muối sinh lý')
    expect(html).toContain('Nhỏ đều hai mắt')
    expect(html).toContain('Lời dặn chung')
    expect(html).toContain('Uống nhiều nước')
  })

  it('trẻ < 72 tháng chưa có cân nặng: in chỗ trống', () => {
    const html = buildPrescriptionHtml(
      prescriptionData('clinic', { weightKg: null }),
    )
    expect(html).toContain('Cân nặng:')
    expect(html).toContain('......... kg')
  })

  it('≥ 72 tháng chỉ in cân nặng khi có nhập', () => {
    const without = buildPrescriptionHtml(
      prescriptionData('clinic', {
        patientAgeMonths: 96,
        weightKg: null,
      }),
    )
    expect(without).not.toContain('Cân nặng:')

    const withWeight = buildPrescriptionHtml(
      prescriptionData('clinic', {
        patientAgeMonths: 96,
        weightKg: 28,
      }),
    )
    expect(withWeight).toContain('Cân nặng:')
    expect(withWeight).toContain('28 kg')
  })

  it('đường dùng theo PrescriptionRoute', () => {
    const html = buildPrescriptionHtml(prescriptionData('clinic'))
    expect(html).toContain('Hai mắt (OU)')
    expect(html).toContain('Uống (PO)')
  })

  it('in CCCD + địa chỉ + người giám hộ ở mode clinic', () => {
    const html = buildPrescriptionHtml(prescriptionData('clinic'))
    expect(html).toContain('123456789012')
    expect(html).toContain('Số 1 phố Mẫu')
    expect(html).toContain('Người giám hộ')
    expect(html).toContain('999888777666')
  })
})

describe('printEngine — GlassesRxPrint', () => {
  it('chỉ in hàng Lăng kính khi có dữ liệu', () => {
    const withPrism = buildGlassesRxHtml(glassesData('clinic'))
    expect(withPrism).toContain('Lăng kính')
    expect(withPrism).toContain('2.00Δ BI')

    const withoutPrism = buildGlassesRxHtml(
      glassesData('clinic', {
        finalRx: { ...FINAL_RX, prism: { od: null, os: null } },
      }),
    )
    expect(withoutPrism).not.toContain('Lăng kính')
  })

  it('thị lực trên đơn kính lấy finalRx.vaOd/vaOs', () => {
    const html = buildGlassesRxHtml(
      glassesData('clinic', {
        finalRx: { ...FINAL_RX, vaOd: '8/10', vaOs: '7/10' },
      }),
    )
    expect(html).toContain('8/10')
    expect(html).toContain('7/10')
  })

  it('portal không vẽ QR, chân trang là nhãn ngắn "QR hết hạn ngày"', () => {
    const html = buildGlassesRxHtml(
      glassesData('portal', { qrSvg: '<svg id="qr-secret"></svg>' }),
    )
    expect(html).not.toContain('<svg id="qr-secret">')
    expect(html).toContain('QR hết hạn ngày 05/01/2027')
    expect(html).not.toContain('Bản in từ Cổng tra cứu')
  })

  it('clinic có QR khi có token + hạn dùng', () => {
    const html = buildGlassesRxHtml(
      glassesData('clinic', { qrSvg: '<svg id="qr-clinic"></svg>' }),
    )
    expect(html).toContain('<svg id="qr-clinic">')
    expect(html).toContain('Quét mã để xem bệnh án/đơn kính')
  })

  it('dưới QR in nhãn ngắn "QR hết hạn ngày"; không lọt dataQualityFlags/ghi chú/PII', () => {
    const html = buildMedicalRecordHtml({
      ...medicalData('clinic', {
        qrSvg: '<svg id="qr-safe"></svg>',
        tokenTtlDays: 30,
      }),
      dataQualityFlags: ['legacyRawVa', 'LEGACY_VA_SECRET'],
    } as MedicalRecordPrintData)
    expect(html).toContain('Quét mã để xem bệnh án/đơn kính')
    expect(html).toContain('QR hết hạn ngày 05/01/2027')
    expect(html).not.toContain('Link hết hạn sau 30 ngày (đến 05/01/2027)')

    const qrStart = html.indexOf('<svg id="qr-safe">')
    const qrNote = html.slice(qrStart, html.indexOf('</div>', qrStart))
    expect(qrNote).not.toContain('dataQualityFlags')
    expect(qrNote).not.toContain('LEGACY_VA_SECRET')
    expect(qrNote).not.toContain(INTERNAL_NOTE)
    for (const value of PII_VALUES) {
      expect(qrNote).not.toContain(value)
    }
  })

  it('portal có TTL 7 ngày vẫn dùng nhãn ngắn như bản clinic', () => {
    const html = buildGlassesRxHtml(
      glassesData('portal', { tokenTtlDays: 7 }),
    )
    expect(html).toContain('QR hết hạn ngày 05/01/2027')
    expect(html).not.toContain('Link hết hạn sau 7 ngày')
    expect(html).not.toContain('<svg')
  })

  it('portal thiếu ttlDays cũng chỉ in ngày hết hạn, không cần suy N', () => {
    const html = buildGlassesRxHtml(
      glassesData('portal', {
        tokenCreatedAt: new Date('2026-12-06T00:00:00Z'),
      }),
    )
    expect(html).toContain('QR hết hạn ngày 05/01/2027')
    expect(html).not.toContain('Link hết hạn sau 30 ngày')
  })
})

describe('printEngine — bổ sung review 6/12/2026', () => {
  it('in số tháng tuổi cho trẻ < 72 tháng trên Đơn thuốc', () => {
    const html = buildPrescriptionHtml(
      prescriptionData('clinic', {
        patient: { ...PATIENT, dob: '2023-12-06' },
      }),
    )
    expect(html).toContain('(36 tháng)')
  })

  it('Đơn thuốc có Chẩn đoán, hẹn tái khám và câu mang theo đơn', () => {
    const html = buildPrescriptionHtml(
      prescriptionData('clinic', {
        diagnoses: [{ code: 'H10.9', name: 'Viêm kết mạc', eye: 'OU' }],
        followUpDate: '2026-12-20',
        followUpNote: 'Tái khám sau 2 tuần',
      }),
    )
    expect(html).toContain('Chẩn đoán:')
    expect(html).toContain('Viêm kết mạc (Hai mắt)')
    expect(html).toContain('Hẹn tái khám')
    expect(html).toContain('20/12/2026')
    expect(html).toContain('Mang theo đơn này khi tái khám')
    expect(html).toContain('01 lọ')
  })

  it('Đơn kính bảng ngang: AXIS nguyên kèm °, PD một lần dạng 62 mm', () => {
    const html = buildGlassesRxHtml(
      glassesData('clinic', {
        finalRx: { ...FINAL_RX, od: { ...FINAL_RX.od, axis: 90 } },
      }),
    )
    expect(html).toContain('90°')
    expect(html).not.toContain('90.00')
    expect(html).toContain('62 mm')
    expect(html).not.toContain('62.00')
    expect(html).toContain('colspan=')
    expect(html).toContain('<th>SPH</th>')
    expect(html).toContain('OD (mắt phải)')
  })

  it('Bệnh án in đủ 4 hàng UC / CC / PH / BCVA', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', {
        va: {
          ucOd: '3/10',
          ucOs: '4/10',
          ccOd: '10/10',
          ccOs: '10/10',
          phOd: '5/10',
          phOs: '6/10',
          bcOd: '10/10',
          bcOs: '9/10',
          bcVaSource: { od: 'finalRx', os: 'finalRx' },
        },
      }),
    )
    expect(html).toContain('Không kính (UC)')
    expect(html).toContain('Có kính cũ (CC)')
    expect(html).toContain('Kính lỗ (PH)')
    expect(html).toContain('Tốt nhất (BCVA)')
    expect(html).toContain('3/10')
  })

  it('Bệnh án in thông số Áp tròng / Ortho-K và lịch sử ≤ 5 lần', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', {
        contactLensSpec: {
          bcOd: 8.4,
          bcOs: 8.5,
          diaOd: 14.2,
          diaOs: 14.2,
          brand: 'Ortho-K ABC',
          wearSchedule: 'Đeo ban đêm',
        },
        rxHistory: Array.from({ length: 7 }, (_, index) => ({
          visitDate: `2025-0${(index % 9) + 1}-01`,
          diagnoses: ['Cận thị'],
          finalRx: FINAL_RX,
          lensType: 'SV_Glasses' as const,
        })),
      }),
    )
    expect(html).toContain('Thông số kính áp tròng / Ortho-K')
    expect(html).toContain('Ortho-K ABC')
    expect(html).toContain('Đeo ban đêm')
    expect(html).toContain('5 lần gần nhất')
  })

  it('In trọn bộ bọc mỗi phiếu trong article.print-doc, không dùng page-break rỗng', () => {
    const html = buildSectionsHtml(
      [
        { type: 'medical', data: medicalData('clinic') },
        { type: 'prescription', data: prescriptionData('clinic') },
      ],
      'Trọn bộ',
    )
    expect(html).toContain('<article class="print-doc">')
    expect(html.match(/<article class="print-doc">/g)).toHaveLength(2)
    expect(html).not.toContain('<div class="page-break"></div>')
  })
})

describe('printEngine — PII portal vs clinic', () => {
  it('portal: cả 3 builder không lộ giá trị hay nhãn PII', () => {
    const htmls = [
      buildMedicalRecordHtml(medicalData('portal')),
      buildPrescriptionHtml(prescriptionData('portal')),
      buildGlassesRxHtml(glassesData('portal')),
    ]
    for (const html of htmls) {
      for (const value of PII_VALUES) {
        expect(html).not.toContain(value)
      }
      for (const label of PII_LABELS) {
        expect(html).not.toContain(label)
      }
      expect(html).not.toContain(INTERNAL_NOTE)
      expect(html).toContain('QR hết hạn ngày')
    }
  })

  it('clinic: có SĐT/địa chỉ/giám hộ nhưng vẫn không in internalDoctorNote', () => {
    const htmls = [
      buildMedicalRecordHtml(medicalData('clinic')),
      buildPrescriptionHtml(prescriptionData('clinic')),
      buildGlassesRxHtml(glassesData('clinic')),
    ]
    for (const html of htmls) {
      expect(html).toContain('0912345678')
      expect(html).toContain('Số 1 phố Mẫu')
      expect(html).toContain('Trần Thị B')
      expect(html).not.toContain(INTERNAL_NOTE)
    }
  })

  it('internalDoctorNote không in ở cả hai mode', () => {
    const clinic = [
      buildMedicalRecordHtml(medicalData('clinic')),
      buildPrescriptionHtml(prescriptionData('clinic')),
      buildGlassesRxHtml(glassesData('clinic')),
    ]
    const portal = [
      buildMedicalRecordHtml(medicalData('portal')),
      buildPrescriptionHtml(prescriptionData('portal')),
      buildGlassesRxHtml(glassesData('portal')),
    ]
    for (const html of [...clinic, ...portal]) {
      expect(html).not.toContain(INTERNAL_NOTE)
    }
  })
})

describe('printEngine — lensType null (doc migrate)', () => {
  const OLD_RX: OldRefraction = {
    od: { sph: -2, cyl: -0.5, axis: 90 },
    os: { sph: -1.5, cyl: 0, axis: null },
    addOd: null,
    addOs: null,
    pd: 63,
    pdNear: null,
    note: 'Kính cũ mua năm 2024',
  }
  const OBJECTIVE: ObjectiveRefraction = {
    method: 'retinoscopy',
    od: { sph: -2.25, cyl: -0.5, axis: 90 },
    os: { sph: -1.75, cyl: 0, axis: null },
  }

  it('đơn kính lensType null: in "Chưa xác định", không crash, không tự điền SV_Glasses', () => {
    const html = buildGlassesRxHtml(
      glassesData('clinic', {
        lensType: null,
      }) as GlassesRxPrintData,
    )
    expect(html).toContain('Loại tròng:')
    expect(html).toContain('Chưa xác định')
    expect(html).not.toContain('Kính đơn tròng')
    expect(html).not.toContain('<th>ADD</th>')
    expect(html).not.toContain(INTERNAL_NOTE)
  })

  it('đơn kính lensType null không lọt dataQualityFlags/legacyRawVa/internalDoctorNote', () => {
    const html = buildGlassesRxHtml({
      ...glassesData('clinic', { lensType: null }),
      dataQualityFlags: ['legacyRawVa', 'LEGACY_VA_SECRET'],
      legacyRawVa: { ucOd: '1980-10-10T00:00:00.000Z' },
    } as unknown as GlassesRxPrintData)
    expect(html).toContain('Chưa xác định')
    expect(html).not.toContain('dataQualityFlags')
    expect(html).not.toContain('legacyRawVa')
    expect(html).not.toContain('LEGACY_VA_SECRET')
    expect(html).not.toContain('1980-10-10T00:00:00.000Z')
    expect(html).not.toContain(INTERNAL_NOTE)
  })

  it('bệnh án lensType null: in "Loại tròng: Chưa xác định" và giữ lensTypeNote', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', {
        glassesRx: {
          finalRx: FINAL_RX,
          lensType: null,
          lensTypeNote: 'Tròng đổi màu',
          instructions: 'Đeo thường xuyên',
        },
      }),
    )
    expect(html).toContain('Đơn kính cuối (Final Rx):')
    expect(html).toContain('Loại tròng:')
    expect(html).toContain('Chưa xác định')
    expect(html).toContain('Tròng đổi màu')
    expect(html).not.toContain('Kính đơn tròng')
  })

  it('bệnh án chỉ có oldRx: không in "Đơn kính cuối" hay "Loại tròng"', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', { glassesRx: null, oldRx: OLD_RX }),
    )
    expect(html).toContain('Kính cũ (Old Rx):')
    expect(html).toContain('Kính cũ mua năm 2024')
    expect(html).not.toContain('Đơn kính cuối')
    expect(html).not.toContain('Loại tròng')
  })

  it('bệnh án chỉ có objective: không in "Đơn kính cuối" hay "Loại tròng"', () => {
    const html = buildMedicalRecordHtml(
      medicalData('clinic', { glassesRx: null, oldRx: null, objective: OBJECTIVE }),
    )
    expect(html).toContain('Khúc xạ khách quan:')
    expect(html).not.toContain('Đơn kính cuối')
    expect(html).not.toContain('Loại tròng')
  })
})
