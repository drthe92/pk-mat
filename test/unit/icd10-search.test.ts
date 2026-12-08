import { beforeAll, describe, expect, it } from 'vitest'
import {
  ICD10_SUGGESTION_LIMIT,
  diagnosisWarnings,
  loadIcd10Index,
  searchIcd10,
} from '../../src/core/search/icd10Search'

beforeAll(async () => {
  await loadIcd10Index()
})

describe('tìm ICD-10 — mã', () => {
  it('gõ mã không dấu chấm: h100 → H10.0', () => {
    const results = searchIcd10('h100')
    expect(results[0]?.code).toBe('H10.0')
    expect(results[0]?.name).toBe('Viêm kết mạc nhầy mủ')
  })

  it('khớp chính xác mã có dấu chấm xếp trước prefix', () => {
    expect(searchIcd10('H10.0')[0]?.code).toBe('H10.0')
    // H10 tồn tại nên đứng đầu; các mã con H10.x theo sau.
    const h10 = searchIcd10('h10').map((item) => item.code)
    expect(h10[0]).toBe('H10')
    expect(h10).toContain('H10.0')
  })

  it('prefix mã ưu tiên chương VII (H00–H59)', () => {
    const results = searchIcd10('h52')
    expect(results.length).toBeGreaterThan(0)
    expect(results.every((item) => item.code.startsWith('H52'))).toBe(true)
    expect(results[0]?.chapterName).toBe(
      'Bệnh của mắt và cấu trúc phụ cận',
    )
  })

  it('mã ngoài chương mắt vẫn tìm nhanh (B30, S05)', () => {
    expect(searchIcd10('b30')[0]?.code).toBe('B30')
    expect(searchIcd10('s05')[0]?.code).toBe('S05')
  })
})

describe('tìm ICD-10 — tên thường gọi mắt (alias)', () => {
  it('cuom nuoc → H40.9', () => {
    const results = searchIcd10('cuom nuoc')
    expect(results[0]?.code).toBe('H40.9')
    expect(results[0]?.name).toBe('Glôcôm, không xác định')
  })

  it('duc thuy tinh the → H25.9', () => {
    expect(searchIcd10('duc thuy tinh the')[0]?.code).toBe('H25.9')
  })

  it('viem ket mac: alias H10.9 xếp trước tên bắt đầu bằng truy vấn', () => {
    const results = searchIcd10('viem ket mac')
    expect(results[0]?.code).toBe('H10.9')
    expect(results.map((item) => item.code)).toContain('H10')
    expect(results.map((item) => item.code)).toContain('H10.0')
  })
})

describe('tìm ICD-10 — giới hạn và mô tả', () => {
  it('tối đa 10 gợi ý, mỗi gợi ý đủ mã + tên + chương/khối', () => {
    const results = searchIcd10('viem')
    expect(results.length).toBe(ICD10_SUGGESTION_LIMIT)
    for (const item of results) {
      expect(item.code).toMatch(/^[A-Z][0-9]{2}/)
      expect(item.name.length).toBeGreaterThan(0)
      expect(item.chapterName.length).toBeGreaterThan(0)
      expect(item.blockName.length).toBeGreaterThan(0)
    }
  })

  it('dưới 2 ký tự không gợi ý', () => {
    expect(searchIcd10('')).toEqual([])
    expect(searchIcd10('h')).toEqual([])
  })
})

describe('cảnh báo mềm theo mã', () => {
  it('mã 3 ký tự còn mã chi tiết hơn (H10)', () => {
    expect(diagnosisWarnings('H10', 'M')[0]).toContain('3 ký tự')
    expect(diagnosisWarnings('H10.0', 'M')).toEqual([])
  })

  it('mã * không làm chẩn đoán chính đơn độc', () => {
    const warnings = diagnosisWarnings('D63.0', 'M')
    expect(warnings.some((item) => item.includes('dấu *'))).toBe(true)
  })

  it('mã giới hạn giới tính lệch với bệnh nhân', () => {
    expect(
      diagnosisWarnings('A34', 'M').some((item) => item.includes('nữ')),
    ).toBe(true)
    expect(diagnosisWarnings('A34', 'F')).toEqual([])
    expect(
      diagnosisWarnings('C60.0', 'F').some((item) => item.includes('nam')),
    ).toBe(true)
    expect(diagnosisWarnings('C60.0', 'M')).toEqual([])
  })

  it('mã rỗng hoặc không có trong danh mục: không cảnh báo', () => {
    expect(diagnosisWarnings('', 'M')).toEqual([])
    expect(diagnosisWarnings('ABC.9', 'M')).toEqual([])
  })
})
