import { describe, expect, it } from 'vitest'
import {
  filterMedicines,
  medicineOptionLines,
  searchMedicines,
  type MedicineSearchItem,
} from '../../src/core/search/medicineSearch'

function med(
  overrides: Partial<MedicineSearchItem> & { id: string; name: string },
): MedicineSearchItem {
  return {
    activeIngredient: '',
    unit: '',
    defaultDosage: '',
    defaultFrequency: '',
    defaultDurationDays: null,
    defaultEye: '',
    needsReview: false,
    searchKeywords: [],
    ...overrides,
  }
}

describe('tìm thuốc không dấu', () => {
  it('bỏ dấu tiếng Việt, tìm trên tên', () => {
    const items = [
      med({ id: '1', name: 'Nước muối sinh lý' }),
      med({ id: '2', name: 'Ofloxacin 0.3%' }),
    ]
    expect(searchMedicines('nuoc muoi', items).map((item) => item.id)).toEqual([
      '1',
    ])
    expect(searchMedicines('NUOC MUOI', items).map((item) => item.id)).toEqual([
      '1',
    ])
  })

  it('nhiều từ là AND, tìm được trên hoạt chất', () => {
    const items = [
      med({
        id: '1',
        name: 'Thuốc nhỏ mắt',
        activeIngredient: 'Ofloxacin',
      }),
      med({ id: '2', name: 'Ofloxacin uống', activeIngredient: 'Ofloxacin' }),
    ]
    expect(
      searchMedicines('ofloxacin uong', items).map((item) => item.id),
    ).toEqual(['2'])
    // Tên khớp trước, hoạt chất khớp sau.
    expect(searchMedicines('ofloxacin', items).map((item) => item.id)).toEqual([
      '2',
      '1',
    ])
  })

  it('tìm được trên searchKeywords', () => {
    const items = [
      med({
        id: '1',
        name: 'Oflovid',
        searchKeywords: ['kháng sinh ofloxacin', 'OFX'],
      }),
    ]
    expect(searchMedicines('khang sinh', items).map((item) => item.id)).toEqual([
      '1',
    ])
    expect(searchMedicines('OFX', items).map((item) => item.id)).toEqual(['1'])
  })

  it('xếp hạng 1→5 đúng thứ tự và ổn định', () => {
    const items = [
      med({ id: '5', name: 'Mắt', searchKeywords: ['khang sinh ofloxacin'] }),
      med({ id: '4', name: 'Nhỏ mắt', activeIngredient: 'Ofloxacin' }),
      med({ id: '3', name: 'Thuốc nhỏ mắt Ofloxacin' }),
      med({ id: '2', name: 'Oflovid', searchKeywords: ['ofloxacin'] }),
      med({ id: '1', name: 'Ofloxacin 0.3%' }),
    ]
    const ranked = filterMedicines('oflox', items)
    expect(ranked.map((entry) => entry.medicine.id)).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5',
    ])
    expect(ranked.map((entry) => entry.rank)).toEqual([1, 2, 3, 4, 5])
  })

  it('truy vấn rỗng trả rỗng, tối đa 8 gợi ý', () => {
    const items = Array.from({ length: 12 }, (_, index) =>
      med({ id: String(index), name: `Paracetamol ${index}` }),
    )
    expect(searchMedicines('', items)).toEqual([])
    expect(searchMedicines('para', items)).toHaveLength(8)
    expect(filterMedicines('para', items)).toHaveLength(12)
  })
})

describe('dòng gợi ý 2 dòng', () => {
  it('dòng 1 tên + đơn vị; dòng 2 hoạt chất · đường · liều · tần suất · ngày', () => {
    const lines = medicineOptionLines(
      med({
        id: '1',
        name: 'Ofloxacin',
        unit: 'Lọ 5ml',
        activeIngredient: 'Ofloxacin',
        defaultEye: 'OD',
        defaultDosage: '1 giọt',
        defaultFrequency: '4 lần/ngày',
        defaultDurationDays: 7,
      }),
    )
    expect(lines.primary).toBe('Ofloxacin · Lọ 5ml')
    expect(lines.secondary).toBe('Ofloxacin · OD · 1 giọt · 4 lần/ngày · 7 ngày')
  })
})
