import { describe, expect, it } from 'vitest'
import {
  emptyRefractionForm,
  hasAnyRefractionFormData,
  hasFinalRxFormData,
  migratedLayersNote,
  refractionFormFromRecord,
  refractionViewState,
} from '../../src/core/refraction/clinicForm'
import { hasFinalRxData } from '../../src/core/refraction/merge'
import type {
  FinalRefraction,
  Refraction,
  RefractionEye,
} from '../../src/types/firestore'

function eye(
  sph: number | null = null,
  cyl: number | null = null,
  axis: number | null = null,
): RefractionEye {
  return { sph, cyl, axis }
}

function emptyFinalRx(): FinalRefraction {
  return {
    od: eye(),
    os: eye(),
    addOd: null,
    addOs: null,
    pdFar: null,
    pdNear: null,
    vaOd: '',
    vaOs: '',
    prism: { od: null, os: null },
  }
}

function rx(overrides: Partial<Refraction> = {}): Refraction {
  return {
    encounterId: 'enc-1',
    patientId: 'pat-1',
    visitDate: '2026-01-01',
    version: 3,
    oldRx: {
      od: eye(),
      os: eye(),
      addOd: null,
      addOs: null,
      pd: null,
      pdNear: null,
      prism: null,
      vaOd: '',
      vaOs: '',
      note: '',
    },
    objective: null,
    subjective: null,
    finalRx: emptyFinalRx(),
    lensType: null,
    instructions: '',
    optometristUid: 'u1',
    createdAt: { seconds: 0 } as never,
    updatedAt: { seconds: 0 } as never,
    updatedBy: 'u1',
    ...overrides,
  }
}

describe('refractionFormFromRecord — không tự điền SV_Glasses', () => {
  it('lensType null (doc migrate) → chuỗi rỗng, không thành SV_Glasses', () => {
    const form = refractionFormFromRecord(rx({ lensType: null }))
    expect(form.lensType).toBe('')
  })

  it('lensType có giá trị → giữ nguyên', () => {
    const form = refractionFormFromRecord(rx({ lensType: 'Progressive' }))
    expect(form.lensType).toBe('Progressive')
  })

  it('ca mới vẫn mặc định SV_Glasses', () => {
    expect(emptyRefractionForm().lensType).toBe('SV_Glasses')
  })
})

describe('hasFinalRxFormData vs hasAnyRefractionFormData', () => {
  it('form trống: cả hai đều false', () => {
    const form = emptyRefractionForm()
    expect(hasFinalRxFormData(form)).toBe(false)
    expect(hasAnyRefractionFormData(form)).toBe(false)
  })

  it('chỉ Old Rx: Final false, Any true', () => {
    const form = emptyRefractionForm()
    form.oldOd = { sph: '-2.00', cyl: '', axis: '' }
    expect(hasFinalRxFormData(form)).toBe(false)
    expect(hasAnyRefractionFormData(form)).toBe(true)
  })

  it('chỉ Objective: Final false, Any true', () => {
    const form = emptyRefractionForm()
    form.objMethod = 'autorefractor'
    expect(hasFinalRxFormData(form)).toBe(false)
    expect(hasAnyRefractionFormData(form)).toBe(true)
  })

  it('chỉ Subjective: Final false, Any true', () => {
    const form = emptyRefractionForm()
    form.subjVaOd = '10/10'
    expect(hasFinalRxFormData(form)).toBe(false)
    expect(hasAnyRefractionFormData(form)).toBe(true)
  })

  it('có Final Rx: cả hai true', () => {
    const form = emptyRefractionForm()
    form.finalOd = { sph: '-1.25', cyl: '-0.50', axis: '90' }
    expect(hasFinalRxFormData(form)).toBe(true)
    expect(hasAnyRefractionFormData(form)).toBe(true)
  })
})

describe('handleLoadOldRx — không chép đè bằng Final Rx rỗng', () => {
  it('emptyFinalRx() truthy nhưng hasFinalRxData false → phải bỏ qua', () => {
    expect(emptyFinalRx()).toBeTruthy()
    expect(hasFinalRxData(emptyFinalRx())).toBe(false)
  })

  it('Final Rx thật → được phép chép', () => {
    const real = { ...emptyFinalRx(), od: eye(-2, -0.5, 90) }
    expect(hasFinalRxData(real)).toBe(true)
  })
})

describe('refractionViewState — ca migrate không dirty khi mở', () => {
  const layers = { old: true, objective: false, subjective: false, final: false }

  it('isMigratedView: version 0 (Canonize-on-write), trả layers', () => {
    const view = refractionViewState(
      rx({ isMigratedView: true, presentLayers: layers } as Partial<Refraction>),
    )
    expect(view).toEqual({
      isMigratedView: true,
      version: 0,
      layers,
    })
  })

  it('doc chuẩn: giữ version đã lưu, không có layers migrate', () => {
    const view = refractionViewState(rx({ version: 3 }))
    expect(view).toEqual({ isMigratedView: false, version: 3, layers: null })
  })

  it('ghi chú liệt kê đúng tầng đã import', () => {
    expect(migratedLayersNote(layers)).toBe(
      'Dữ liệu cũ đã import: chỉ có Old Rx — các tầng còn lại để trống.',
    )
  })
})
