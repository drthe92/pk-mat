import { describe, expect, it } from 'vitest'
import {
  formFromOldFinalRx,
  type OldRxFormFields,
} from '../../src/core/refraction/oldRxForm'
import type { FinalRefraction } from '../../src/types/firestore'

function baseForm(): OldRxFormFields {
  return {
    oldOd: { sph: '', cyl: '', axis: '' },
    oldOs: { sph: '', cyl: '', axis: '' },
    oldAddOd: '',
    oldAddOs: '',
    oldPd: '',
    oldPdNear: '',
    oldVaOd: '',
    oldVaOs: '',
    oldNote: 'Ghi chú cũ phải bị xóa',
    oldPrismOdPower: '',
    oldPrismOdBase: '',
    oldPrismOsPower: '',
    oldPrismOsBase: '',
  }
}

function finalRx(overrides: Partial<FinalRefraction> = {}): FinalRefraction {
  return {
    od: { sph: -2.25, cyl: -0.75, axis: 90 },
    os: { sph: -1.5, cyl: -0.5, axis: 180 },
    addOd: 1.5,
    addOs: 1.25,
    pdFar: 62.5,
    pdNear: 59,
    vaOd: '10/10',
    vaOs: '9/10',
    prism: {
      od: { power: 2, base: 'BO' },
      os: { power: 1.25, base: 'BI' },
    },
    ...overrides,
  }
}

describe('formFromOldFinalRx — chép Final Rx gần nhất sang Old Rx', () => {
  it('chép đủ 8 nhóm trường (SPH/CYL/AXIS, ADD, PD xa/gần, VA, prism)', () => {
    const result = formFromOldFinalRx(finalRx(), baseForm())

    expect(result.oldOd).toEqual({ sph: '-2.25', cyl: '-0.75', axis: '90' })
    expect(result.oldOs).toEqual({ sph: '-1.5', cyl: '-0.5', axis: '180' })
    expect(result.oldAddOd).toBe('1.5')
    expect(result.oldAddOs).toBe('1.25')
    expect(result.oldPd).toBe('62.5')
    expect(result.oldPdNear).toBe('59')
    expect(result.oldVaOd).toBe('10/10')
    expect(result.oldVaOs).toBe('9/10')
    expect(result.oldPrismOdPower).toBe('2')
    expect(result.oldPrismOdBase).toBe('BO')
    expect(result.oldPrismOsPower).toBe('1.25')
    expect(result.oldPrismOsBase).toBe('BI')
  })

  it('không chép ghi chú cũ — luôn để trống cho bác sĩ ghi tay', () => {
    const result = formFromOldFinalRx(finalRx(), baseForm())
    expect(result.oldNote).toBe('')
  })

  it('Final Rx thiếu prism → old prism rỗng, không crash', () => {
    const result = formFromOldFinalRx(finalRx({ prism: null }), baseForm())
    expect(result.oldPrismOdPower).toBe('')
    expect(result.oldPrismOdBase).toBe('')
    expect(result.oldPrismOsPower).toBe('')
    expect(result.oldPrismOsBase).toBe('')
    // Các trường khác vẫn chép bình thường.
    expect(result.oldOd.sph).toBe('-2.25')
    expect(result.oldVaOd).toBe('10/10')
  })

  it('giữ nguyên các trường ngoài Old Rx của form hiện tại', () => {
    const form = { ...baseForm(), lensType: 'Progressive' as const }
    const result = formFromOldFinalRx(finalRx(), form)
    expect(result.lensType).toBe('Progressive')
  })
})
