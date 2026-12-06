import { describe, expect, it } from 'vitest'
import {
  LENS_TYPES,
  isLensType,
  isValidAdd,
  isValidAxis,
  isValidCyl,
  isValidPd,
  isValidSph,
  lensFieldVisibility,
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
  it('SPH trong -20..+20, bước 0.25', () => {
    expect(isValidSph(-20)).toBe(true)
    expect(isValidSph(20)).toBe(true)
    expect(isValidSph(-1.25)).toBe(true)
    expect(isValidSph(0)).toBe(true)
    expect(isValidSph(-20.25)).toBe(false)
    expect(isValidSph(20.25)).toBe(false)
    expect(isValidSph(-1.1)).toBe(false)
  })

  it('CYL trong -6..0, bước 0.25', () => {
    expect(isValidCyl(-6)).toBe(true)
    expect(isValidCyl(0)).toBe(true)
    expect(isValidCyl(-0.75)).toBe(true)
    expect(isValidCyl(0.25)).toBe(false)
    expect(isValidCyl(-6.25)).toBe(false)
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
  it('ADD 0..+4, bước 0.25', () => {
    expect(isValidAdd(0)).toBe(true)
    expect(isValidAdd(4)).toBe(true)
    expect(isValidAdd(2.25)).toBe(true)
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

describe('validateRefraction — cả 3 tầng', () => {
  it('form hợp lệ trả object rỗng', () => {
    expect(validateRefraction(validInput())).toEqual({})
  })

  it('bắt lỗi SPH ở Old Rx và Objective', () => {
    const input = validInput()
    input.oldRx.od = eye(-25, null, null)
    input.objective = { od: eye(0, -7, null), os: eye(), method: 'autorefractor' }
    const errors = validateRefraction(input)
    expect(errors['oldRx.od.sph']).toBeTruthy()
    expect(errors['objective.od.cyl']).toBeTruthy()
  })

  it('instructions quá 500 ký tự bị chặn', () => {
    const input = validInput()
    input.instructions = 'a'.repeat(501)
    expect(validateRefraction(input).instructions).toBeTruthy()
  })
})
