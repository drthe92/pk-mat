import { describe, expect, it } from 'vitest'
import { resolveComboboxKey } from '../../src/components/useCombobox'
import {
  applyMedicineSelection,
  applyTypedMedicineName,
  isOutsideCatalog,
  type MedicineDefaults,
  type PrescriptionDraftRow,
} from '../../src/core/prescriptions/medicineDefaults'
import {
  normalizeMedicineUnit,
  validateMedicineDraft,
  validatePrescriptionLine,
} from '../../src/core/validators/medicine'

function blankRow(): PrescriptionDraftRow {
  return {
    lineId: 'line-1',
    medicineId: null,
    name: '',
    activeIngredient: '',
    eye: 'OU',
    dosage: '',
    frequency: '',
    durationDays: '',
    quantity: '',
    unit: '',
    instruction: '',
  }
}

const A: MedicineDefaults = {
  id: 'med-a',
  name: 'Thuốc A',
  activeIngredient: 'Hoạt chất A',
  unit: 'Lọ 5ml',
  defaultDosage: '1 giọt',
  defaultFrequency: '4 lần/ngày',
  defaultInstruction: 'Nhỏ mắt',
  defaultEye: 'OD',
  defaultDurationDays: 7,
  defaultQuantity: 5,
}

const B: MedicineDefaults = {
  id: 'med-b',
  name: 'Thuốc B',
  activeIngredient: '',
  unit: '',
  defaultDosage: '',
  defaultFrequency: '',
  defaultInstruction: '',
  defaultEye: undefined,
  defaultDurationDays: null,
  defaultQuantity: null,
}

describe('phím combobox', () => {
  it('↑/↓ mở và di chuyển có vòng', () => {
    const opened = resolveComboboxKey({
      key: 'ArrowDown',
      isComposing: false,
      isOpen: false,
      activeIndex: -1,
      optionCount: 3,
    })
    expect(opened).toMatchObject({
      isOpen: true,
      activeIndex: 0,
      preventDefault: true,
    })

    const down = resolveComboboxKey({
      key: 'ArrowDown',
      isComposing: false,
      isOpen: true,
      activeIndex: 2,
      optionCount: 3,
    })
    expect(down.activeIndex).toBe(0)

    const up = resolveComboboxKey({
      key: 'ArrowUp',
      isComposing: false,
      isOpen: true,
      activeIndex: 0,
      optionCount: 3,
    })
    expect(up.activeIndex).toBe(2)
  })

  it('Enter chọn, Esc đóng, Tab đóng nhưng không chặn', () => {
    const enter = resolveComboboxKey({
      key: 'Enter',
      isComposing: false,
      isOpen: true,
      activeIndex: 1,
      optionCount: 3,
    })
    expect(enter.selectIndex).toBe(1)
    expect(enter.isOpen).toBe(false)
    expect(enter.preventDefault).toBe(true)

    const escape = resolveComboboxKey({
      key: 'Escape',
      isComposing: false,
      isOpen: true,
      activeIndex: 1,
      optionCount: 3,
    })
    expect(escape).toMatchObject({ isOpen: false, selectIndex: null })

    const tab = resolveComboboxKey({
      key: 'Tab',
      isComposing: false,
      isOpen: true,
      activeIndex: 1,
      optionCount: 3,
    })
    expect(tab.isOpen).toBe(false)
    expect(tab.preventDefault).toBe(false)
  })

  it('isComposing/keyCode 229 không chọn nhầm (Telex/VNI)', () => {
    for (const input of [
      { isComposing: true, keyCode: undefined },
      { isComposing: false, keyCode: 229 },
    ]) {
      const result = resolveComboboxKey({
        key: 'Enter',
        isComposing: input.isComposing,
        keyCode: input.keyCode,
        isOpen: true,
        activeIndex: 0,
        optionCount: 3,
      })
      expect(result.selectIndex).toBeNull()
      expect(result.handled).toBe(false)
      expect(result.isOpen).toBe(true)
    }
  })
})

describe('4 quy tắc tự điền đơn thuốc', () => {
  it('1. dòng trống chọn A: điền toàn bộ mặc định', () => {
    const result = applyMedicineSelection(blankRow(), A)
    expect(result).toMatchObject({
      medicineId: 'med-a',
      name: 'Thuốc A',
      activeIngredient: 'Hoạt chất A',
      eye: 'OD',
      dosage: '1 giọt',
      frequency: '4 lần/ngày',
      durationDays: '7',
      quantity: '5',
      unit: 'Lọ 5ml',
      instruction: 'Nhỏ mắt',
    })
  })

  it('2. đổi A → B: ghi đè toàn bộ, ô B không có mặc định thì xóa trắng', () => {
    const edited = { ...applyMedicineSelection(blankRow(), A), dosage: '3 giọt' }
    const result = applyMedicineSelection(edited, B)
    expect(result).toMatchObject({
      medicineId: 'med-b',
      name: 'Thuốc B',
      activeIngredient: '',
      eye: 'OU',
      dosage: '',
      frequency: '',
      durationDays: '',
      quantity: '',
      unit: '',
      instruction: '',
    })
  })

  it('3. chọn lại đúng thuốc đang có: no-op, giữ sửa tay', () => {
    const edited = { ...applyMedicineSelection(blankRow(), A), dosage: '3 giọt' }
    const result = applyMedicineSelection(edited, A)
    expect(result).toBe(edited)
    expect(result.dosage).toBe('3 giọt')
  })

  it('4. gõ tay không ghi đè; thuốc ngoài danh mục có tag', () => {
    const selected = applyMedicineSelection(blankRow(), A)
    const sameName = applyTypedMedicineName(selected, 'Thuốc A', [A, B])
    expect(sameName.medicineId).toBe('med-a')
    expect(sameName.dosage).toBe('1 giọt')

    const outside = applyTypedMedicineName(selected, 'Thuốc ngoài', [A, B])
    expect(outside.medicineId).toBeNull()
    expect(outside.dosage).toBe('1 giọt')
    expect(outside.name).toBe('Thuốc ngoài')
    expect(isOutsideCatalog(outside)).toBe(true)
  })
})

describe('chuẩn hóa đơn vị', () => {
  it('mL/ML/Ml → ml, giữ phần còn lại', () => {
    expect(normalizeMedicineUnit(' Lọ 5mL ')).toBe('Lọ 5ml')
    expect(normalizeMedicineUnit('Chai 10ML')).toBe('Chai 10ml')
    expect(normalizeMedicineUnit('Tuýp 3.5g')).toBe('Tuýp 3.5g')
  })
})

describe('validation đơn thuốc', () => {
  it('dòng đủ trường hợp lệ; durationDays trống = 0', () => {
    expect(
      validatePrescriptionLine({
        name: 'Ofloxacin',
        eye: 'OD',
        dosage: '1 giọt',
        frequency: '4 lần/ngày',
        durationDays: '',
        quantity: '5',
        unit: 'Lọ 5ml',
      }),
    ).toEqual({})
  })

  it('bắt buộc name/eye/dosage/frequency/unit/quantity', () => {
    const errors = validatePrescriptionLine({
      name: '',
      eye: '',
      dosage: '',
      frequency: '',
      durationDays: '',
      quantity: '',
      unit: '',
    })
    expect(Object.keys(errors).sort()).toEqual([
      'dosage',
      'eye',
      'frequency',
      'name',
      'quantity',
      'unit',
    ])
  })

  it('quantity >0..≤999; duration nguyên 1–365; instruction tùy chọn', () => {
    const base = {
      name: 'Ofloxacin',
      eye: 'OD' as const,
      dosage: '1 giọt',
      frequency: '4 lần/ngày',
      unit: 'Lọ 5ml',
    }
    expect(
      validatePrescriptionLine({ ...base, durationDays: '0', quantity: '0' }),
    ).toMatchObject({
      durationDays: expect.any(String),
      quantity: expect.any(String),
    })
    expect(
      validatePrescriptionLine({
        ...base,
        durationDays: '7',
        quantity: '1000',
      }).quantity,
    ).toBeTruthy()
    expect(
      validatePrescriptionLine({
        ...base,
        durationDays: '7',
        quantity: '0.5',
        instruction: '',
        activeIngredient: '',
      }),
    ).toEqual({})
  })
})

describe('validation danh mục thuốc', () => {
  it('chỉ bắt buộc tên; các trường mặc định được trống', () => {
    expect(validateMedicineDraft({ name: '' }).name).toBeTruthy()
    expect(
      validateMedicineDraft({
        name: 'Ofloxacin',
        activeIngredient: '',
        unit: '',
        defaultDosage: '',
        defaultDurationDays: '',
        defaultQuantity: '',
        defaultEye: '',
        searchKeywords: '',
      }),
    ).toEqual({})
  })

  it('chặn miền sai: ngày 1–365, số lượng >0..≤999, eye 5 giá trị, ≤20 keywords', () => {
    const errors = validateMedicineDraft({
      name: 'A',
      defaultDurationDays: '366',
      defaultQuantity: '0',
      defaultEye: 'XX',
      searchKeywords: Array.from({ length: 21 }, (_, index) => `k${index}`),
    })
    expect(errors.defaultDurationDays).toBeTruthy()
    expect(errors.defaultQuantity).toBeTruthy()
    expect(errors.defaultEye).toBeTruthy()
    expect(errors.searchKeywords).toBeTruthy()
  })
})
