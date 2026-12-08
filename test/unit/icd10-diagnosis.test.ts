import { describe, expect, it } from 'vitest'
import {
  diagnosesForPatch,
  editDiagnosisCode,
  editDiagnosisName,
  selectIcd10Diagnosis,
} from '../../src/core/diagnoses/diagnosisDraft'
import type { Icd10Suggestion } from '../../src/core/search/icd10Search'
import type { Diagnosis } from '../../src/types/firestore'

const H100: Icd10Suggestion = {
  code: 'H10.0',
  name: 'Viêm kết mạc nhầy mủ',
  chapterName: 'Bệnh của mắt và cấu trúc phụ cận',
  blockName: 'Bệnh của kết mạc',
  flagBits: 0,
}

function blank(): Diagnosis {
  return { code: '', name: '', eye: 'OU', source: 'free-text' }
}

describe('chọn mã ICD-10', () => {
  it('điền code + name + source + icdVersion', () => {
    const result = selectIcd10Diagnosis(blank(), H100)
    expect(result).toMatchObject({
      code: 'H10.0',
      name: 'Viêm kết mạc nhầy mủ',
      eye: 'OU',
      source: 'icd10',
      icdVersion: 'TT06-2026',
    })
  })
})

describe('sửa tay', () => {
  it('sửa code khác mã đã chọn → free-text, xóa icdVersion', () => {
    const selected = selectIcd10Diagnosis(blank(), H100)
    const edited = editDiagnosisCode(selected, 'H10.1')
    expect(edited.source).toBe('free-text')
    expect(edited.icdVersion).toBeUndefined()
    expect(edited.code).toBe('H10.1')
  })

  it('giữ nguyên code (chỉ thêm khoảng trắng/đổi hoa thường) → giữ icd10', () => {
    const selected = selectIcd10Diagnosis(blank(), H100)
    const edited = editDiagnosisCode(selected, ' h10.0 ')
    expect(edited.source).toBe('icd10')
    expect(edited.icdVersion).toBe('TT06-2026')
  })

  it('chỉ sửa/bổ sung name → giữ code + source + icdVersion', () => {
    const selected = selectIcd10Diagnosis(blank(), H100)
    const edited = editDiagnosisName(
      selected,
      'Viêm kết mạc nhầy mủ (nghi lao)',
    )
    expect(edited.code).toBe('H10.0')
    expect(edited.source).toBe('icd10')
    expect(edited.icdVersion).toBe('TT06-2026')
  })

  it('gõ tự do không mã vẫn giữ để lưu', () => {
    const typed = editDiagnosisName(blank(), 'Theo dõi viêm kết mạc')
    const patch = diagnosesForPatch([typed])
    expect(patch).toEqual([
      {
        code: '',
        name: 'Theo dõi viêm kết mạc',
        eye: 'OU',
        source: 'free-text',
      },
    ])
  })
})

describe('diagnosesForPatch — buildPatch giữ 2 field', () => {
  it('source + icdVersion sống sót từ form ra Firestore', () => {
    const selected = selectIcd10Diagnosis(blank(), H100)
    expect(diagnosesForPatch([selected])).toEqual([
      {
        code: 'H10.0',
        name: 'Viêm kết mạc nhầy mủ',
        eye: 'OU',
        source: 'icd10',
        icdVersion: 'TT06-2026',
      },
    ])
  })

  it('bỏ dòng không có tên, trim code/name, không ghi undefined', () => {
    const patch = diagnosesForPatch([
      { code: ' H10 ', name: ' Chẩn đoán ', eye: 'OD', source: 'free-text' },
      { code: '', name: '   ', eye: 'OU' },
    ])
    expect(patch).toEqual([
      { code: 'H10', name: 'Chẩn đoán', eye: 'OD', source: 'free-text' },
    ])
    expect('icdVersion' in patch[0]).toBe(false)
  })

  it('icdVersion chỉ có khi source = icd10', () => {
    const patch = diagnosesForPatch([
      {
        code: 'H10',
        name: 'Viêm kết mạc',
        eye: 'OU',
        source: 'free-text',
        icdVersion: 'TT06-2026',
      },
    ])
    expect(patch[0]).toEqual({
      code: 'H10',
      name: 'Viêm kết mạc',
      eye: 'OU',
      source: 'free-text',
    })
  })
})
