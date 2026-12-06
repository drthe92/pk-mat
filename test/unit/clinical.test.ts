import { describe, expect, it } from 'vitest'
import {
  ageInMonths,
  isGuardianRequired,
  isValidGuardian,
  isValidIop,
  isValidPhoneNumber,
  isValidVaValue,
  isValidWeightKg,
  matchesNamePrefix,
  normalizePhoneNumber,
  normalizeSearchName,
  removePrescriptionLine,
  validateEncounterVitals,
  validatePatientDraft,
  validatePrescriptionWeight,
  type PatientDraft,
} from '../../src/core/validators/clinical'

// 2026-12-06 10:00 giờ phòng khám (03:00 UTC) — Chủ nhật.
const NOW = new Date('2026-12-06T03:00:00.000Z')

function draft(overrides: Partial<PatientDraft> = {}): PatientDraft {
  return {
    fullName: 'Nguyễn Văn A',
    dob: '1990-01-01',
    gender: 'M',
    phone: '0912345678',
    guardian: null,
    ...overrides,
  }
}

describe('SĐT Việt Nam', () => {
  it('đúng 10 số bắt đầu bằng 0', () => {
    expect(isValidPhoneNumber('0912345678')).toBe(true)
    expect(isValidPhoneNumber('0123456789')).toBe(true)
    expect(isValidPhoneNumber('912345678')).toBe(false)
    expect(isValidPhoneNumber('09123456789')).toBe(false)
    expect(isValidPhoneNumber('091234567a')).toBe(false)
  })

  it('chuẩn hóa bỏ khoảng trắng/dấu', () => {
    expect(normalizePhoneNumber('0912 345 678')).toBe('0912345678')
    expect(normalizePhoneNumber('0912.345.678')).toBe('0912345678')
  })
})

describe('thị lực (VA) luôn là chuỗi', () => {
  it('nhận các định dạng nhãn khoa tự do (kể cả LogMAR/CF/HM/LP/NLP)', () => {
    for (const value of [
      '10/10',
      '12/10',
      '15/10',
      '5/10',
      'LogMAR 0.1',
      'ĐNT 0,5m',
      'ĐNT 2m',
      'BBT',
      'AS (+)',
      'AS (-)',
      'CF 1m',
      'HM',
      'LP',
      'NLP',
      'Không hợp tác',
      'a'.repeat(30),
      '',
    ]) {
      expect(isValidVaValue(value), value).toBe(true)
    }
  })

  it('chặn số, chuỗi dạng ngày và quá 30 ký tự', () => {
    expect(isValidVaValue(10)).toBe(false)
    expect(isValidVaValue('2026-12-06')).toBe(false)
    expect(isValidVaValue('06/12/2026')).toBe(false)
    expect(isValidVaValue('10/10/10')).toBe(false)
    expect(isValidVaValue('Oct 10 2026')).toBe(false)
    expect(isValidVaValue('a'.repeat(31))).toBe(false)
  })

  it('chặn ký tự điều khiển', () => {
    expect(isValidVaValue('10/10\u0000')).toBe(false)
  })
})

describe('cân nặng khi kê đơn', () => {
  it('chấp nhận > 0, ≤ 250, tối đa 1 chữ số thập phân', () => {
    expect(isValidWeightKg(12.5)).toBe(true)
    expect(isValidWeightKg(0.1)).toBe(true)
    expect(isValidWeightKg(250)).toBe(true)
    expect(isValidWeightKg(12.55)).toBe(false)
    expect(isValidWeightKg(0)).toBe(false)
    expect(isValidWeightKg(251)).toBe(false)
    expect(isValidWeightKg(Number.NaN)).toBe(false)
  })

  it('trẻ < 72 tháng bắt buộc cân nặng; người lớn tùy chọn', () => {
    expect(validatePrescriptionWeight('2024-06-01', null, NOW)).toBeTruthy()
    expect(validatePrescriptionWeight('2024-06-01', 12.5, NOW)).toBeNull()
    expect(validatePrescriptionWeight('1990-01-01', null, NOW)).toBeNull()
  })
})

describe('xóa dòng đơn thuốc theo lineId', () => {
  it('không làm mất dòng còn lại dù trùng medicineId', () => {
    const rows = [
      { lineId: 'a1', medicineId: 'med-1', eye: 'OD' },
      { lineId: 'b2', medicineId: 'med-1', eye: 'OS' },
    ]
    expect(removePrescriptionLine(rows, 'a1')).toEqual([
      { lineId: 'b2', medicineId: 'med-1', eye: 'OS' },
    ])
  })
})

describe('nhãn áp (IOP) 0–80', () => {
  it('nhận số trong dải, kể cả biên', () => {
    expect(isValidIop(0)).toBe(true)
    expect(isValidIop(16)).toBe(true)
    expect(isValidIop(21.5)).toBe(true)
    expect(isValidIop(80)).toBe(true)
  })

  it('chặn âm, > 80 và không phải số', () => {
    expect(isValidIop(-1)).toBe(false)
    expect(isValidIop(80.1)).toBe(false)
    expect(isValidIop('16')).toBe(false)
    expect(isValidIop(Number.NaN)).toBe(false)
  })
})

describe('giám hộ < 72 tháng (Asia/Ho_Chi_Minh)', () => {
  it('tính số tháng tuổi đã đủ', () => {
    expect(ageInMonths('2026-12-06', NOW)).toBe(0)
    expect(ageInMonths('2026-01-06', NOW)).toBe(11)
    expect(ageInMonths('2021-01-06', NOW)).toBe(71)
    expect(ageInMonths('2020-12-06', NOW)).toBe(72)
    expect(ageInMonths('not-a-date', NOW)).toBeNull()
  })

  it('bắt buộc giám hộ khi dưới 72 tháng', () => {
    expect(isGuardianRequired('2021-01-06', NOW)).toBe(true)
    expect(isGuardianRequired('2020-12-06', NOW)).toBe(false)
    expect(isGuardianRequired('1990-01-01', NOW)).toBe(false)
  })

  it('validator đủ 3 trường tên/quan hệ/SĐT', () => {
    expect(
      isValidGuardian({
        name: 'Nguyễn Thị B',
        relation: 'Mẹ',
        phone: '0987654321',
      }),
    ).toBe(true)
    expect(
      isValidGuardian({ name: 'Nguyễn Thị B', relation: 'Mẹ', phone: '123' }),
    ).toBe(false)
    expect(isValidGuardian(null)).toBe(false)
  })

  it('chặn hồ sơ trẻ thiếu giám hộ, cho qua khi đủ', () => {
    const missing = validatePatientDraft(
      draft({ dob: '2024-01-01', guardian: null }),
      NOW,
    )
    expect(missing.guardian).toBeTruthy()

    const ok = validatePatientDraft(
      draft({
        dob: '2024-01-01',
        guardian: {
          name: 'Nguyễn Thị B',
          relation: 'Mẹ',
          phone: '0987654321',
        },
      }),
      NOW,
    )
    expect(ok.guardian).toBeUndefined()
  })

  it('người lớn không bắt buộc giám hộ', () => {
    expect(validatePatientDraft(draft(), NOW)).toEqual({})
  })
})

describe('tên không dấu để tìm prefix', () => {
  it('bỏ dấu, chữ thường, gộp khoảng trắng', () => {
    expect(normalizeSearchName('  Nguyễn  Văn Đức ')).toBe('nguyen van duc')
    expect(normalizeSearchName('ĐỖ THỊ HÀ')).toBe('do thi ha')
  })

  it('khớp prefix trên tên đã chuẩn hóa', () => {
    const normalized = normalizeSearchName('Nguyễn Văn An')
    expect(matchesNamePrefix(normalized, 'nguyen')).toBe(true)
    expect(matchesNamePrefix(normalized, 'nguyen van')).toBe(true)
    expect(matchesNamePrefix(normalized, 'an')).toBe(false)
    expect(matchesNamePrefix(normalized, '')).toBe(true)
  })
})

describe('validateEncounterVitals', () => {
  it('nhận VA rỗng + IOP null', () => {
    expect(
      validateEncounterVitals({
        va: {
          ucOd: '',
          ucOs: '',
          ccOd: '',
          ccOs: '',
          phOd: '',
          phOs: '',
          bcOd: '',
          bcOs: '',
        },
        iop: { od: null, os: null },
      }),
    ).toEqual({})
  })

  it('báo lỗi VA dạng ngày và IOP ngoài dải', () => {
    const errors = validateEncounterVitals({
      va: {
        ucOd: '10/10',
        ucOs: '2026-12-06',
        ccOd: '',
        ccOs: '',
        phOd: '',
        phOs: '',
        bcOd: '',
        bcOs: '',
      },
      iop: { od: 95, os: 16 },
    })
    expect(errors.va).toBeTruthy()
    expect(errors.iop).toBeTruthy()
  })
})
