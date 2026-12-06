import { describe, expect, it } from 'vitest'
import { mergeBcvaFromFinalRx } from '../../src/core/validators/bcva'
import type { VisualAcuity } from '../../src/types/firestore'

function va(overrides: Partial<VisualAcuity> = {}): VisualAcuity {
  return {
    ucOd: '',
    ucOs: '',
    ccOd: '',
    ccOs: '',
    phOd: '',
    phOs: '',
    bcOd: '',
    bcOs: '',
    bcVaSource: { od: 'finalRx', os: 'finalRx' },
    ...overrides,
  }
}

describe('mergeBcvaFromFinalRx — quy tắc §3c', () => {
  it('ô BCVA trống → điền từ finalRx, nguồn giữ finalRx', () => {
    const result = mergeBcvaFromFinalRx(va(), { vaOd: '10/10', vaOs: '8/10' })
    expect(result.changed).toBe(true)
    expect(result.va.bcOd).toBe('10/10')
    expect(result.va.bcOs).toBe('8/10')
    expect(result.va.bcVaSource).toEqual({ od: 'finalRx', os: 'finalRx' })
  })

  it('nguồn finalRx → ghi đè theo finalRx mới', () => {
    const result = mergeBcvaFromFinalRx(
      va({ bcOd: '10/10', bcOs: '10/10' }),
      { vaOd: '9/10', vaOs: '7/10' },
    )
    expect(result.changed).toBe(true)
    expect(result.va.bcOd).toBe('9/10')
    expect(result.va.bcOs).toBe('7/10')
  })

  it('nguồn manual khác finalRx → KHÔNG ghi đè, giữ nguyên BCVA', () => {
    const result = mergeBcvaFromFinalRx(
      va({
        bcOd: '10/10',
        bcOs: '9/10',
        bcVaSource: { od: 'manual', os: 'manual' },
      }),
      { vaOd: '8/10', vaOs: '6/10' },
    )
    expect(result.changed).toBe(false)
    expect(result.va.bcOd).toBe('10/10')
    expect(result.va.bcOs).toBe('9/10')
    expect(result.va.bcVaSource).toEqual({ od: 'manual', os: 'manual' })
  })

  it('nguồn manual nhưng trùng finalRx → không đổi nguồn', () => {
    const result = mergeBcvaFromFinalRx(
      va({
        bcOd: '10/10',
        bcVaSource: { od: 'manual', os: 'finalRx' },
      }),
      { vaOd: '10/10', vaOs: '' },
    )
    expect(result.changed).toBe(false)
    expect(result.va.bcVaSource).toEqual({ od: 'manual', os: 'finalRx' })
  })

  it('finalRx rỗng → giữ BCVA hiện có', () => {
    const result = mergeBcvaFromFinalRx(
      va({ bcOd: '10/10', bcOs: '9/10' }),
      { vaOd: '  ', vaOs: '' },
    )
    expect(result.changed).toBe(false)
    expect(result.va.bcOd).toBe('10/10')
    expect(result.va.bcOs).toBe('9/10')
  })

  it('xử lý độc lập từng mắt (OD manual, OS finalRx)', () => {
    const result = mergeBcvaFromFinalRx(
      va({
        bcOd: '10/10',
        bcOs: '7/10',
        bcVaSource: { od: 'manual', os: 'finalRx' },
      }),
      { vaOd: '8/10', vaOs: '9/10' },
    )
    expect(result.va.bcOd).toBe('10/10')
    expect(result.va.bcOs).toBe('9/10')
    expect(result.va.bcVaSource).toEqual({ od: 'manual', os: 'finalRx' })
  })

  it('không mutate object đầu vào', () => {
    const input = va()
    mergeBcvaFromFinalRx(input, { vaOd: '10/10', vaOs: '10/10' })
    expect(input.bcOd).toBe('')
    expect(input.bcOs).toBe('')
    expect(input.bcVaSource).toEqual({ od: 'finalRx', os: 'finalRx' })
  })
})
