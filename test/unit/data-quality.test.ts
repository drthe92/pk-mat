import { describe, expect, it } from 'vitest'
import {
  DATA_QUALITY_FLAGS,
  isDataQualityFlag,
  isValidDataQualityFlags,
  isValidLegacyRawVa,
  validateDataQualityFields,
} from '../../src/core/validators/dataQuality'
import { buildSharePayload } from '../../src/core/lookup/sharePayload'
import {
  buildGlassesRxHtml,
  buildMedicalRecordHtml,
  buildPrescriptionHtml,
} from '../../src/core/printEngine'
import type {
  Encounter,
  FinalRefraction,
  PrescriptionItem,
} from '../../src/types/firestore'

const FLAG_VALUE = 'va_inferred_from_date'
const RAW_VA_SECRET = '1980-10-10T00:00:00.000Z'
const AUDIT_KEYS = ['dataQualityFlags', 'legacyRawVa']
const AUDIT_VALUES = [FLAG_VALUE, RAW_VA_SECRET, 'appointment_matched_by_name_phone']

const FINAL_RX: FinalRefraction = {
  od: { sph: -1, cyl: null, axis: null },
  os: { sph: -1, cyl: null, axis: null },
  addOd: null,
  addOs: null,
  pdFar: 62,
  pdNear: null,
  vaOd: '10/10',
  vaOs: '10/10',
  prism: null,
}

const ITEMS: PrescriptionItem[] = [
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
    instruction: 'Nhỏ mỗi mắt',
  },
]

const AUDIT_FIELDS = {
  dataQualityFlags: [FLAG_VALUE],
  legacyRawVa: { ucOd: RAW_VA_SECRET },
}

function expectNoAuditFields(value: string): void {
  for (const key of AUDIT_KEYS) expect(value).not.toContain(key)
  for (const item of AUDIT_VALUES) expect(value).not.toContain(item)
}

describe('dataQualityFlags / legacyRawVa — validator', () => {
  it('nhận đúng các cờ script migration đang dùng', () => {
    expect(DATA_QUALITY_FLAGS).toEqual([
      'va_inferred_from_date',
      'appointment_matched_by_name_phone',
    ])
    for (const flag of DATA_QUALITY_FLAGS) expect(isDataQualityFlag(flag)).toBe(true)
    expect(isValidDataQualityFlags(['va_inferred_from_date'])).toBe(true)
    expect(
      isValidDataQualityFlags([
        'va_inferred_from_date',
        'appointment_matched_by_name_phone',
      ]),
    ).toBe(true)
  })

  it('từ chối cờ lạ, không phải mảng, hoặc trùng', () => {
    expect(isDataQualityFlag('legacyRawVa')).toBe(false)
    expect(isValidDataQualityFlags('va_inferred_from_date')).toBe(false)
    expect(isValidDataQualityFlags([1])).toBe(false)
    expect(
      isValidDataQualityFlags(['va_inferred_from_date', 'va_inferred_from_date']),
    ).toBe(false)
  })

  it('legacyRawVa là Record<string, string>', () => {
    expect(isValidLegacyRawVa({ ucOd: RAW_VA_SECRET })).toBe(true)
    expect(isValidLegacyRawVa({})).toBe(true)
    expect(isValidLegacyRawVa(null)).toBe(false)
    expect(isValidLegacyRawVa([])).toBe(false)
    expect(isValidLegacyRawVa({ ucOd: 10 })).toBe(false)
    expect(isValidLegacyRawVa({ '': 'x' })).toBe(false)
  })

  it('validateDataQualityFields báo lỗi rõ ràng, field vắng mặt hợp lệ', () => {
    expect(validateDataQualityFields({})).toEqual([])
    expect(
      validateDataQualityFields({
        dataQualityFlags: [FLAG_VALUE],
        legacyRawVa: { finalRx_vaOd: RAW_VA_SECRET },
      }),
    ).toEqual([])
    expect(
      validateDataQualityFields({ dataQualityFlags: ['unknown_flag'] }),
    ).toHaveLength(1)
    expect(validateDataQualityFields({ legacyRawVa: { ucOd: 1 } })).toHaveLength(1)
  })
})

describe('2 field kiểm toán không lọt ra ngoài', () => {
  it('buildSharePayload không đưa dataQualityFlags/legacyRawVa vào payload', () => {
    const encounter = {
      encounterCode: 'ENC-20261206-TEST',
      visitDate: '2026-12-06',
      chiefComplaint: 'Đỏ mắt',
      diagnoses: [],
      va: null,
      iop: null,
      exam: null,
      treatmentPlan: '',
      weightKg: null,
      patientAgeMonths: 240,
      patientSnapshot: {
        fullName: 'Nguyễn Văn A',
        dob: '1980-10-10',
        phone: '0912345678',
        gender: 'M',
        patientCode: 'CV-TEST',
      },
      ...AUDIT_FIELDS,
    } as unknown as Encounter
    const payload = buildSharePayload({
      encounter,
      finalRx: FINAL_RX,
      prescriptionItems: ITEMS,
      lensType: 'SV_Glasses',
    })
    expectNoAuditFields(JSON.stringify(payload))
  })

  it('doc migrate recordType old + lensType null: payload giữ oldRx, không lọt 2 field kiểm toán', () => {
    const encounter = {
      ...({
        encounterCode: 'ENC-20261206-MIGRATE',
        visitDate: '2026-12-06',
        chiefComplaint: 'Mờ mắt',
        diagnoses: [],
        va: null,
        iop: null,
        exam: null,
        treatmentPlan: '',
        weightKg: null,
        patientAgeMonths: 240,
        patientSnapshot: {
          fullName: 'Nguyễn Văn A',
          dob: '1980-10-10',
          phone: '0912345678',
          gender: 'M',
          patientCode: 'CV-TEST',
        },
        internalDoctorNote: 'GHI CHÚ NỘI BỘ KHÔNG ĐƯỢC LỘ',
      } as unknown as Encounter),
      recordType: 'old',
      lensType: null,
      ...AUDIT_FIELDS,
    } as unknown as Encounter
    const oldRx = {
      od: { sph: -2, cyl: null, axis: null },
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
    expectNoAuditFields(json)
    expect(json).not.toContain('internalDoctorNote')
    expect(json).not.toContain('GHI CHÚ NỘI BỘ KHÔNG ĐƯỢC LỘ')
  })

  it('printEngine (bệnh án) bỏ qua 2 field kiểm toán', () => {
    const html = buildMedicalRecordHtml({
      mode: 'clinic',
      clinicInfo: null,
      patient: { fullName: 'Nguyễn Văn A', patientCode: 'CV-TEST', dob: '1980-10-10' },
      encounterCode: 'ENC-20261206-TEST',
      visitDate: '2026-12-06',
      chiefComplaint: 'Đỏ mắt',
      diagnoses: [],
      treatmentPlan: '',
      ...AUDIT_FIELDS,
    } as never)
    expectNoAuditFields(html)
  })

  it('printEngine (đơn thuốc) bỏ qua 2 field kiểm toán', () => {
    const html = buildPrescriptionHtml({
      mode: 'clinic',
      clinicInfo: null,
      patient: { fullName: 'Nguyễn Văn A', patientCode: 'CV-TEST', dob: '1980-10-10' },
      encounterCode: 'ENC-20261206-TEST',
      visitDate: '2026-12-06',
      items: ITEMS,
      ...AUDIT_FIELDS,
    } as never)
    expectNoAuditFields(html)
  })

  it('printEngine (đơn kính) bỏ qua 2 field kiểm toán', () => {
    const html = buildGlassesRxHtml({
      mode: 'clinic',
      clinicInfo: null,
      patientName: 'Nguyễn Văn A',
      patientCode: 'CV-TEST',
      dob: '1980-10-10',
      visitDate: '2026-12-06',
      finalRx: FINAL_RX,
      lensType: 'SV_Glasses',
      instructions: '',
      ...AUDIT_FIELDS,
    } as never)
    expectNoAuditFields(html)
  })
})
