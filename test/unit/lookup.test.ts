import { describe, expect, it } from 'vitest'
import {
  LOOKUP_MESSAGES,
  PUBLIC_LINK_ERROR_MESSAGE,
  classifyShareTokenStatus,
  lookupPublicMessage,
  parseLookupToken,
} from '../../src/core/lookup/tokenStatus'
import {
  buildSharePayload,
  summarizeExam,
} from '../../src/core/lookup/sharePayload'
import type {
  Encounter,
  FinalRefraction,
  PrescriptionItem,
  ShareTokenHistoryItem,
} from '../../src/types/firestore'

const HOUR_MS = 60 * 60 * 1000

function encounterFixture(overrides: Partial<Encounter> = {}): Encounter {
  return {
    encounterCode: 'ENC-20261206-001',
    legacyEncounterId: null,
    patientId: 'patient-1',
    patientSnapshot: {
      fullName: 'Nguyễn Văn A',
      dob: '1990-01-01',
      phone: '0912345678',
      gender: 'M',
      patientCode: 'CV-260601',
    },
    appointmentId: null,
    visitDate: '2026-12-06',
    queueOrder: 1,
    version: 1,
    status: 'completed',
    chiefComplaint: 'Mờ mắt',
    hpi: '',
    history: '',
    va: {
      ucOd: '3/10',
      ucOs: '4/10',
      ccOd: '10/10',
      ccOs: '10/10',
      phOd: '',
      phOs: '',
      bcOd: '10/10',
      bcOs: '10/10',
      bcVaSource: { od: 'finalRx', os: 'finalRx' },
    },
    iop: { od: 16, os: 17, method: 'NCT' },
    exam: {
      od: {
        eyelidLacrimal: '',
        conjunctiva: 'Kết mạc hồng',
        cornea: '',
        anteriorChamber: '',
        irisPupil: '',
        lens: '',
        vitreous: '',
        fundus: '',
        motilityOrbit: '',
      },
      os: {
        eyelidLacrimal: '',
        conjunctiva: '',
        cornea: '',
        anteriorChamber: '',
        irisPupil: '',
        lens: '',
        vitreous: '',
        fundus: '',
        motilityOrbit: '',
      },
      otherFindings: '',
    },
    diagnoses: [{ code: 'H52.1', name: 'Cận thị', eye: 'OU' }],
    treatmentPlan: 'Đeo kính, tái khám 6 tháng',
    internalDoctorNote: 'GHI CHÚ NỘI BỘ KHÔNG ĐƯỢC LỘ',
    weightKg: 62,
    patientAgeMonths: 420,
    followUpDate: '2027-06-06',
    followUpNote: 'Tái khám định kỳ',
    hasRefraction: true,
    hasPrescription: false,
    createdBy: 'staff-1',
    updatedBy: 'staff-1',
    createdAt: null as unknown as Encounter['createdAt'],
    updatedAt: null as unknown as Encounter['updatedAt'],
    completedAt: null,
    ...overrides,
  }
}

function finalRxFixture(): FinalRefraction {
  return {
    od: { sph: -1.25, cyl: -0.5, axis: 90 },
    os: { sph: -1.5, cyl: -0.25, axis: 85 },
    addOd: null,
    addOs: null,
    pdFar: 62,
    pdNear: null,
    vaOd: '10/10',
    vaOs: '9/10',
    prism: null,
  }
}

function prescriptionItem(): PrescriptionItem {
  return {
    lineId: 'line-1',
    medicineId: 'med-1',
    name: 'Nước muối sinh lý',
    activeIngredient: 'NaCl 0.9%',
    eye: 'OU',
    dosage: '1 giọt',
    frequency: '4 lần/ngày',
    durationDays: 7,
    quantity: 1,
    unit: 'Lọ',
    instruction: '',
  }
}

function historyFixture(count: number): ShareTokenHistoryItem[] {
  return Array.from({ length: count }, (_, index) => ({
    visitDate: `2026-01-${String((index % 28) + 1).padStart(2, '0')}`,
    diagnoses: ['Cận thị'],
    finalRx: finalRxFixture(),
  }))
}

describe('classifyShareTokenStatus — phân biệt trạng thái token', () => {
  const now = Date.now()

  it('không tồn tại / dữ liệu rỗng = not_found', () => {
    expect(classifyShareTokenStatus(false, null, now)).toBe('not_found')
    expect(classifyShareTokenStatus(true, null, now)).toBe('not_found')
  })

  it('revoked = revoked, kể cả khi cũng đã hết hạn', () => {
    expect(
      classifyShareTokenStatus(
        true,
        { revoked: true, expiresAt: now + HOUR_MS },
        now,
      ),
    ).toBe('revoked')
    expect(
      classifyShareTokenStatus(
        true,
        { revoked: true, expiresAt: now - HOUR_MS },
        now,
      ),
    ).toBe('revoked')
  })

  it('quá expiresAt = expired', () => {
    expect(
      classifyShareTokenStatus(true, { revoked: false, expiresAt: now }, now),
    ).toBe('expired')
    expect(
      classifyShareTokenStatus(
        true,
        { revoked: false, expiresAt: now - 1 },
        now,
      ),
    ).toBe('expired')
  })

  it('còn hạn = active; chấp nhận Timestamp có toMillis()', () => {
    expect(
      classifyShareTokenStatus(
        true,
        { revoked: false, expiresAt: now + HOUR_MS },
        now,
      ),
    ).toBe('active')
    expect(
      classifyShareTokenStatus(
        true,
        { revoked: false, expiresAt: { toMillis: () => now + HOUR_MS } },
        now,
      ),
    ).toBe('active')
    expect(
      classifyShareTokenStatus(
        true,
        { revoked: false, expiresAt: { seconds: Math.floor(now / 1000) + 60 } },
        now,
      ),
    ).toBe('active')
  })

  it('mỗi trạng thái có thông báo tiếng Việt khác nhau, không lộ nội bộ', () => {
    const messages = [
      LOOKUP_MESSAGES.not_found,
      LOOKUP_MESSAGES.expired,
      LOOKUP_MESSAGES.revoked,
    ]
    expect(new Set(messages).size).toBe(3)
    expect(LOOKUP_MESSAGES.expired).toContain('hết hạn')
    expect(LOOKUP_MESSAGES.revoked).toContain('thu hồi')
    expect(LOOKUP_MESSAGES.not_found).toContain('không tồn tại')
    expect(LOOKUP_MESSAGES.offline).toContain('kết nối mạng')
  })
})

describe('lookupPublicMessage — không phân biệt lý do link lỗi', () => {
  it('not_found/expired/revoked/denied dùng đúng một câu chung', () => {
    const states = ['not_found', 'expired', 'revoked', 'denied'] as const
    const messages = states.map((state) => lookupPublicMessage(state))
    expect(new Set(messages).size).toBe(1)
    expect(messages[0]).toBe(PUBLIC_LINK_ERROR_MESSAGE)
    expect(messages[0]).toContain('Không mở được link tra cứu')
    expect(messages[0]).not.toMatch(/không tồn tại|hết hạn|thu hồi/)
  })

  it('offline/error vẫn có thông báo riêng, active rỗng', () => {
    expect(lookupPublicMessage('offline')).toBe(LOOKUP_MESSAGES.offline)
    expect(lookupPublicMessage('error')).toBe(LOOKUP_MESSAGES.error)
    expect(lookupPublicMessage('active')).toBe('')
  })
})

describe('parseLookupToken', () => {
  const token = 'a'.repeat(43)

  it('nhận mã thuần, link có query và link HashRouter', () => {
    expect(parseLookupToken(token)).toBe(token)
    expect(parseLookupToken(`https://pk.matcauvong.com/?t=${token}`)).toBe(token)
    expect(
      parseLookupToken(`https://pk.matcauvong.com/#/lookup?t=${token}`),
    ).toBe(token)
    expect(parseLookupToken(`/lookup?t=${token}`)).toBe(token)
  })

  it('nhận link đã URL-encode', () => {
    expect(
      parseLookupToken(
        `https://pk.matcauvong.com/#/lookup?t=${encodeURIComponent(token)}`,
      ),
    ).toBe(token)
  })

  it('từ chối chuỗi rỗng / mã quá ngắn / ký tự lạ', () => {
    expect(parseLookupToken('')).toBeNull()
    expect(parseLookupToken('abc')).toBeNull()
    expect(parseLookupToken('a'.repeat(31))).toBeNull()
    expect(parseLookupToken(`${'a'.repeat(31)}!`)).toBeNull()
  })
})

describe('summarizeExam', () => {
  it('chỉ tóm tắt bộ phận có dữ liệu, gộp OD/OS/Khác', () => {
    const summary = summarizeExam(encounterFixture().exam)
    expect(summary).toContain('Kết mạc: OD Kết mạc hồng; OS —')
    expect(summary).not.toContain('OS:')
    expect(summary).not.toContain('Giác mạc')
  })
})

describe('buildSharePayload — payload Portal 0 PII, đủ trường cần', () => {
  it('patient chỉ có 4 trường; không có internalDoctorNote/phone/address', () => {
    const payload = buildSharePayload({
      encounter: encounterFixture({
        patientSnapshot: {
          fullName: 'Nguyễn Văn A',
          dob: '1990-01-01',
          phone: '0912345678',
          gender: 'M',
          patientCode: 'CV-260601',
        },
      }),
      finalRx: finalRxFixture(),
      lensType: 'SV_Glasses',
      lensTypeNote: 'Essilor',
      instructions: 'Đeo thường xuyên',
      prescriptionItems: [prescriptionItem()],
      generalAdvice: 'Uống nhiều nước',
      history: historyFixture(25),
      treatmentPlan: 'Đeo kính',
      followUpDate: '2027-06-06',
    })

    expect(payload.patient).toEqual({
      patientCode: 'CV-260601',
      fullName: 'Nguyễn Văn A',
      dob: '1990-01-01',
      gender: 'M',
    })
    const json = JSON.stringify(payload)
    expect(json).not.toContain('internalDoctorNote')
    expect(json).not.toContain('GHI CHÚ NỘI BỘ')
    expect(json).not.toContain('0912345678')
    expect(json).not.toContain('"phone"')
    expect(json).not.toContain('"address"')
    expect(json).not.toContain('"nationalId"')
    expect(json).not.toContain('"guardian"')

    expect(payload.encounter.va?.bcOd).toBe('10/10')
    expect(payload.encounter.va?.bcOs).toBe('10/10')
    expect(payload.encounter.iop?.od).toBe(16)
    expect(payload.encounter.treatmentPlan).toBe('Đeo kính')
    expect(payload.encounter.lensType).toBe('SV_Glasses')
    expect(payload.encounter.lensTypeNote).toBe('Essilor')
    expect(payload.encounter.instructions).toBe('Đeo thường xuyên')
    expect(payload.encounter.generalAdvice).toBe('Uống nhiều nước')
    expect(payload.encounter.followUpDate).toBe('2027-06-06')
    expect(payload.encounter.followUpNote).toBe('Tái khám định kỳ')
    expect(payload.encounter.examSummary).toContain('Kết mạc')
    expect(payload.encounter.prescriptionItems).toHaveLength(1)
    expect(payload.encounter.prism).toBeNull()
    expect(payload.history).toHaveLength(20)
  })

  it('weightKg chỉ vào payload khi <72 tháng hoặc có đơn thuốc', () => {
    const adultNoRx = buildSharePayload({
      encounter: encounterFixture({ patientAgeMonths: 420, weightKg: 70 }),
      finalRx: null,
    })
    expect(adultNoRx.encounter.weightKg).toBeNull()

    const child = buildSharePayload({
      encounter: encounterFixture({ patientAgeMonths: 24, weightKg: 12.5 }),
      finalRx: null,
    })
    expect(child.encounter.weightKg).toBe(12.5)

    const adultWithRx = buildSharePayload({
      encounter: encounterFixture({ patientAgeMonths: 420, weightKg: 70 }),
      finalRx: null,
      prescriptionItems: [prescriptionItem()],
    })
    expect(adultWithRx.encounter.weightKg).toBe(70)
  })

  it('lấy finalRx.vaOd/vaOs cho khối đơn kính, va.bc cho khối thị lực', () => {
    const payload = buildSharePayload({
      encounter: encounterFixture(),
      finalRx: finalRxFixture(),
    })
    expect(payload.encounter.va?.bcOd).toBe('10/10')
    expect(payload.encounter.finalRx?.vaOd).toBe('10/10')
    expect(payload.encounter.finalRx?.vaOs).toBe('9/10')
  })

  it('strip source/icdVersion khỏi diagnoses của payload Portal', () => {
    const payload = buildSharePayload({
      encounter: encounterFixture({
        diagnoses: [
          {
            code: 'H10.0',
            name: 'Viêm kết mạc nhầy mủ',
            eye: 'OU',
            source: 'icd10',
            icdVersion: 'TT06-2026',
          },
        ],
      }),
      finalRx: null,
    })
    expect(payload.encounter.diagnoses).toEqual([
      { code: 'H10.0', name: 'Viêm kết mạc nhầy mủ', eye: 'OU' },
    ])
    const json = JSON.stringify(payload)
    expect(json).not.toContain('"source"')
    expect(json).not.toContain('"icdVersion"')
    expect(json).not.toContain('TT06-2026')
  })

  it('doc migrate recordType old, lensType null: finalRx null, giữ oldRx, không lọt field nội bộ', () => {
    const encounter = {
      ...encounterFixture(),
      recordType: 'old',
      lensType: null,
      dataQualityFlags: ['va_inferred_from_date'],
      legacyRawVa: { ucOd: '1980-10-10T00:00:00.000Z' },
    } as unknown as Encounter
    const oldRx = {
      od: { sph: -2, cyl: -0.5, axis: 90 },
      os: { sph: -1.5, cyl: null, axis: null },
      addOd: null,
      addOs: null,
      pd: 63,
      pdNear: null,
    }
    const payload = buildSharePayload({
      encounter,
      oldRx,
      finalRx: null,
      lensType: null,
    })

    expect(payload.encounter.finalRx).toBeNull()
    expect(payload.encounter.oldRx).toEqual(oldRx)
    expect(payload.encounter.lensType).toBeNull()
    const json = JSON.stringify(payload)
    for (const secret of [
      'internalDoctorNote',
      'dataQualityFlags',
      'legacyRawVa',
      'GHI CHÚ NỘI BỘ KHÔNG ĐƯỢC LỘ',
      'va_inferred_from_date',
      '1980-10-10T00:00:00.000Z',
    ]) {
      expect(json).not.toContain(secret)
    }
  })
})
