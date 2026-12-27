import { describe, expect, it } from 'vitest'
import {
  LENS_TYPES,
  PRISM_BASES,
  isLensType,
  isPrismBase,
  isValidAdd,
  isValidAxis,
  isValidCyl,
  isValidPd,
  isValidPdFar,
  isValidPdNear,
  isValidPrismPower,
  isValidSph,
  lensFieldVisibility,
  refractionWarnings,
  validateRefraction,
  type RefractionValidationInput,
} from '../../src/core/validators/refraction'

function eye(
  sph: number | null = null,
  cyl: number | null = null,
  axis: number | null = null,
) {
  return { sph, cyl, axis }
}

function validInput(): RefractionValidationInput {
  return {
    oldRx: { od: eye(), os: eye(), addOd: null, addOs: null, pd: null },
    objective: null,
    finalRx: {
      od: eye(-1.25, -0.5, 90),
      os: eye(-1.25, -0.5, 90),
      addOd: null,
      addOs: null,
      pdFar: 62,
      pdNear: null,
      vaOd: '10/10',
      vaOs: '10/10',
    },
    lensType: 'SV_Glasses',
    instructions: '',
  }
}

describe('lensType — đúng 8 giá trị enum', () => {
  it('nhận đủ 8 giá trị chuẩn', () => {
    expect(LENS_TYPES).toHaveLength(8)
    for (const value of LENS_TYPES) {
      expect(isLensType(value)).toBe(true)
    }
  })

  it('chặn giá trị ngoài enum (kể cả SV cũ)', () => {
    expect(isLensType('SV')).toBe(false)
    expect(isLensType('Not_A_Lens')).toBe(false)
    expect(isLensType('')).toBe(false)
    expect(isLensType(null)).toBe(false)
  })
})

describe('SPH / CYL / AXIS', () => {
  it('SPH trong -30..+30, bước 0.25', () => {
    expect(isValidSph(-30)).toBe(true)
    expect(isValidSph(30)).toBe(true)
    expect(isValidSph(-1.25)).toBe(true)
    expect(isValidSph(0)).toBe(true)
    expect(isValidSph(-30.25)).toBe(false)
    expect(isValidSph(30.25)).toBe(false)
    expect(isValidSph(-1.1)).toBe(false)
  })

  it('CYL trong -12..+12, bước 0.25 (trụ dương chỉ cảnh báo mềm)', () => {
    expect(isValidCyl(-12)).toBe(true)
    expect(isValidCyl(0)).toBe(true)
    expect(isValidCyl(-0.75)).toBe(true)
    expect(isValidCyl(0.25)).toBe(true)
    expect(isValidCyl(12.25)).toBe(false)
    expect(isValidCyl(-12.25)).toBe(false)
    expect(isValidCyl(-0.1)).toBe(false)
  })

  it('AXIS số nguyên 0..180', () => {
    expect(isValidAxis(0)).toBe(true)
    expect(isValidAxis(180)).toBe(true)
    expect(isValidAxis(90)).toBe(true)
    expect(isValidAxis(181)).toBe(false)
    expect(isValidAxis(-1)).toBe(false)
    expect(isValidAxis(90.5)).toBe(false)
  })

  it('CYL khác 0 bắt buộc AXIS', () => {
    const input = validInput()
    input.finalRx.od = eye(-1, -0.75, null)
    expect(validateRefraction(input)['finalRx.od.axis']).toBeTruthy()

    input.finalRx.od = eye(-1, -0.75, 180)
    expect(validateRefraction(input)['finalRx.od.axis']).toBeUndefined()
  })

  it('CYL = 0/null không bắt buộc AXIS', () => {
    const input = validInput()
    input.finalRx.od = eye(-1, 0, null)
    input.finalRx.os = eye(-1, null, null)
    expect(validateRefraction(input)).toEqual({})
  })

  it('axis 181 bị chặn', () => {
    const input = validInput()
    input.finalRx.os = eye(-1, -0.5, 181)
    expect(validateRefraction(input)['finalRx.os.axis']).toBeTruthy()
  })
})

describe('ADD và PD', () => {
  it('ADD 0.5..+4, bước 0.25', () => {
    expect(isValidAdd(0.5)).toBe(true)
    expect(isValidAdd(4)).toBe(true)
    expect(isValidAdd(2.25)).toBe(true)
    expect(isValidAdd(0)).toBe(false)
    expect(isValidAdd(0.25)).toBe(false)
    expect(isValidAdd(-0.25)).toBe(false)
    expect(isValidAdd(4.25)).toBe(false)
    expect(isValidAdd(2.1)).toBe(false)
  })

  it('PD 40..80 mm', () => {
    expect(isValidPd(40)).toBe(true)
    expect(isValidPd(62.5)).toBe(true)
    expect(isValidPd(80)).toBe(true)
    expect(isValidPd(39.9)).toBe(false)
    expect(isValidPd(80.5)).toBe(false)
  })

  it('PD xa 40..80 và PD gần 38..78, bước 0.5', () => {
    expect(isValidPdFar(40)).toBe(true)
    expect(isValidPdFar(40.5)).toBe(true)
    expect(isValidPdFar(80)).toBe(true)
    expect(isValidPdFar(39.5)).toBe(false)
    expect(isValidPdFar(80.5)).toBe(false)
    expect(isValidPdFar(62.3)).toBe(false)

    expect(isValidPdNear(38)).toBe(true)
    expect(isValidPdNear(77.5)).toBe(true)
    expect(isValidPdNear(78)).toBe(true)
    expect(isValidPdNear(37.5)).toBe(false)
    expect(isValidPdNear(78.5)).toBe(false)
    expect(isValidPdNear(40.2)).toBe(false)
  })

  it('PD gần không được lớn hơn PD xa', () => {
    const input = validInput()
    input.lensType = 'Bifocal'
    input.finalRx.addOd = 1.5
    input.finalRx.pdFar = 62
    input.finalRx.pdNear = 63
    expect(validateRefraction(input)['finalRx.pdNear']).toBeTruthy()

    input.finalRx.pdNear = 60
    expect(validateRefraction(input)['finalRx.pdNear']).toBeUndefined()
  })

  it('SV_Glasses ẩn PD gần nên không chặn giá trị cũ', () => {
    const input = validInput()
    input.finalRx.pdFar = 60
    input.finalRx.pdNear = 64
    expect(validateRefraction(input)).toEqual({})
  })

  it('oldRx: pdNear <= pd và đúng dải 38..78', () => {
    const input = validInput()
    input.oldRx.pd = 62
    input.oldRx.pdNear = 63
    expect(validateRefraction(input)['oldRx.pdNear']).toBeTruthy()

    input.oldRx.pdNear = 61
    expect(validateRefraction(input)['oldRx.pdNear']).toBeUndefined()

    input.oldRx.pdNear = 80
    expect(validateRefraction(input)['oldRx.pdNear']).toBeTruthy()
  })

  it('Progressive bắt buộc ADD ≥ 1 mắt; thiếu thì báo lỗi', () => {
    const input = validInput()
    input.lensType = 'Progressive'
    expect(validateRefraction(input)['finalRx.add']).toBeTruthy()

    input.finalRx.addOd = 1.5
    expect(validateRefraction(input)['finalRx.add']).toBeUndefined()
  })

  it('SV_Glasses ẩn ADD nhưng vẫn kiểm tra PD xa', () => {
    const visibility = lensFieldVisibility('SV_Glasses')
    expect(visibility.add).toBe('hidden')
    expect(visibility.pd).toBe('far')

    const input = validInput()
    input.finalRx.pdFar = 90
    expect(validateRefraction(input)['finalRx.pdFar']).toBeTruthy()
  })
})

describe('ẩn/hiện trường theo lensType (§1.3)', () => {
  it('Bifocal / Progressive: ADD bắt buộc, PD xa + gần', () => {
    for (const lensType of ['Bifocal', 'Progressive'] as const) {
      const visibility = lensFieldVisibility(lensType)
      expect(visibility.add).toBe('required')
      expect(visibility.pd).toBe('both')
      expect(visibility.contactLens).toBe(false)
    }
  })

  it('nhóm kính áp tròng hiện contactLens, ẩn PD', () => {
    for (const lensType of [
      'SV_Contact',
      'Progressive_Contact',
      'Ortho_K',
    ] as const) {
      const visibility = lensFieldVisibility(lensType)
      expect(visibility.contactLens).toBe(true)
      expect(visibility.pd).toBe('hidden')
    }
  })

  it('Myopia_Control ẩn ADD, hiện PD xa', () => {
    const visibility = lensFieldVisibility('Myopia_Control')
    expect(visibility.add).toBe('hidden')
    expect(visibility.pd).toBe('far')
  })
})

describe('lăng kính (prism)', () => {
  it('power 0.25..20 Δ, bội 0.25', () => {
    expect(isValidPrismPower(0.25)).toBe(true)
    expect(isValidPrismPower(2)).toBe(true)
    expect(isValidPrismPower(20)).toBe(true)
    expect(isValidPrismPower(0)).toBe(false)
    expect(isValidPrismPower(0.1)).toBe(false)
    expect(isValidPrismPower(20.25)).toBe(false)
    expect(isValidPrismPower(1.3)).toBe(false)
  })

  it('base chỉ nhận BI/BO/BU/BD', () => {
    expect(PRISM_BASES).toEqual(['BI', 'BO', 'BU', 'BD'])
    for (const base of PRISM_BASES) {
      expect(isPrismBase(base)).toBe(true)
    }
    expect(isPrismBase('BU')).toBe(true)
    expect(isPrismBase('XX')).toBe(false)
    expect(isPrismBase('')).toBe(false)
    expect(isPrismBase(null)).toBe(false)
  })

  it('chỉ hiện với nhóm kính gọng, ẩn với áp tròng/Ortho-K', () => {
    for (const lensType of [
      'SV_Glasses',
      'Bifocal',
      'Progressive',
      'Myopia_Control',
      'Other',
    ] as const) {
      expect(lensFieldVisibility(lensType).prism).toBe(true)
    }
    for (const lensType of [
      'SV_Contact',
      'Progressive_Contact',
      'Ortho_K',
    ] as const) {
      expect(lensFieldVisibility(lensType).prism).toBe(false)
    }
  })

  it('bắt buộc đủ cặp power + base; bỏ trống cả hai = hợp lệ', () => {
    const input = validInput()
    input.finalRx.prism = {
      od: { power: 2, base: '' },
      os: { power: null, base: 'BI' },
    }
    const errors = validateRefraction(input)
    expect(errors['finalRx.prism.od']).toBeTruthy()
    expect(errors['finalRx.prism.os']).toBeTruthy()

    input.finalRx.prism = {
      od: { power: 2, base: 'BI' },
      os: { power: null, base: null },
    }
    expect(validateRefraction(input)).toEqual({})
  })

  it('power ngoài dải hoặc sai bước bị chặn', () => {
    const input = validInput()
    input.finalRx.prism = {
      od: { power: 20.5, base: 'BO' },
      os: { power: 1.3, base: 'BU' },
    }
    const errors = validateRefraction(input)
    expect(errors['finalRx.prism.od.power']).toBeTruthy()
    expect(errors['finalRx.prism.os.power']).toBeTruthy()
  })

  it('không cộng dồn vào SPH/CYL (độc lập hoàn toàn)', () => {
    const input = validInput()
    input.finalRx.prism = {
      od: { power: 2, base: 'BD' },
      os: { power: null, base: null },
    }
    const errors = validateRefraction(input)
    expect(errors['finalRx.od.sph']).toBeUndefined()
    expect(errors['finalRx.od.cyl']).toBeUndefined()
    expect(errors['finalRx.od.axis']).toBeUndefined()
  })
})

describe('validateRefraction — cả 3 tầng', () => {
  it('form hợp lệ trả object rỗng', () => {
    expect(validateRefraction(validInput())).toEqual({})
  })

  it('bắt lỗi SPH ở Old Rx và Objective', () => {
    const input = validInput()
    input.oldRx.od = eye(-35, null, null)
    input.objective = { od: eye(0, -13, null), os: eye(), method: 'autorefractor' }
    const errors = validateRefraction(input)
    expect(errors['oldRx.od.sph']).toBeTruthy()
    expect(errors['objective.od.cyl']).toBeTruthy()
  })

  it('instructions quá 500 ký tự bị chặn', () => {
    const input = validInput()
    input.instructions = 'a'.repeat(501)
    expect(validateRefraction(input).instructions).toBeTruthy()
  })

  it('VA sau kính (finalRx) nhận chuỗi tự do ≤30 ký tự (A1b)', () => {
    for (const value of [
      '12/10',
      '15/10',
      'LogMAR 0.1',
      'ĐNT 0,5m',
      'AS (+)',
      'CF 1m',
      'HM',
      'NLP',
    ]) {
      const input = validInput()
      input.finalRx.vaOd = value
      input.finalRx.vaOs = value
      expect(
        validateRefraction(input)['finalRx.vaOd'],
        `VA OD "${value}" phải hợp lệ`,
      ).toBeUndefined()
      expect(
        validateRefraction(input)['finalRx.vaOs'],
        `VA OS "${value}" phải hợp lệ`,
      ).toBeUndefined()
    }
  })

  it('VA sau kính chặn chuỗi dạng ngày và quá 30 ký tự', () => {
    for (const value of ['2026-12-06', '06/12/2026', 'Oct 10 2026']) {
      const input = validInput()
      input.finalRx.vaOd = value
      expect(
        validateRefraction(input)['finalRx.vaOd'],
        `VA "${value}" phải bị chặn`,
      ).toBeTruthy()
    }

    const input = validInput()
    input.finalRx.vaOs = 'a'.repeat(31)
    expect(validateRefraction(input)['finalRx.vaOs']).toBeTruthy()
  })
})

describe("lensType null/'' — Q1=1A bắt buộc chọn khi lưu", () => {
  it('validateRefraction chặn lensType rỗng hoặc null', () => {
    for (const lensType of ['', null] as const) {
      const input = validInput()
      input.lensType = lensType
      expect(
        validateRefraction(input).lensType,
        `lensType ${JSON.stringify(lensType)} phải bị chặn`,
      ).toBeTruthy()
    }
  })

  it('lensFieldVisibility(null) không ẩn ADD và PD', () => {
    const visibility = lensFieldVisibility(null)
    expect(visibility.add).toBe('optional')
    expect(visibility.pd).toBe('both')
  })
})

describe('refractionWarnings — cảnh báo mềm cầu cao và lăng kính cao', () => {
  it('cảnh báo khi |SPH| > 15 D và khi prism > 10 Δ', () => {
    const input = validInput()
    input.finalRx.od = eye(-16, 0, null)
    input.finalRx.os = eye(15.25, 0, null)
    input.finalRx.prism = {
      od: { power: 12, base: 'BI' },
      os: { power: 10, base: 'BO' },
    }
    const warnings = refractionWarnings(input)
    expect(warnings['finalRx.od.sph']).toBeTruthy()
    expect(warnings['finalRx.os.sph']).toBeTruthy()
    expect(warnings['finalRx.prism.od.power']).toBeTruthy()
    expect(warnings['finalRx.prism.os.power']).toBeUndefined()
  })
})
