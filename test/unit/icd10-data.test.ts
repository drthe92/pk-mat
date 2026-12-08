import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

type Chapter = [code: string, range: string, name: string]
type Block = [code: string, name: string, chapterIdx: number]
type Code = [code: string, nameVi: string, chapterIdx: number, blockIdx: number, flagBits: number]

interface Icd10Data {
  chapters: Chapter[]
  blocks: Block[]
  codes: Code[]
}

interface Icd10Meta {
  version: string
  sourceCircular: string
  codeCount: number
  builtAt: string
  sourceUrl: string
  downloadedAt: string
  chapterCount: number
  blockCount: number
  flagBits: Record<string, number>
}

interface EyeAliases {
  aliases: { terms: string[]; codes: string[] }[]
}

const DATA_PATH = new URL('../../src/data/icd10.json', import.meta.url)
const META_PATH = new URL('../../src/data/icd10.meta.json', import.meta.url)
const ALIASES_PATH = new URL('../../src/data/icd10-eye-aliases.json', import.meta.url)

const data = JSON.parse(readFileSync(DATA_PATH, 'utf8')) as Icd10Data
const meta = JSON.parse(readFileSync(META_PATH, 'utf8')) as Icd10Meta
const aliases = JSON.parse(readFileSync(ALIASES_PATH, 'utf8')) as EyeAliases

const ROMAN_CHAPTERS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XVI',
  'XVII',
  'XVIII',
  'XIX',
  'XX',
  'XXI',
  'XXII',
]

const CODE_RE = /^[A-Z][0-9]{2}(\.[0-9A-Z]{1,3})?$/

function hasControlChar(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}
const FLAG = {
  needsMoreSpecific: 1,
  dagger: 2,
  asterisk: 4,
  notMainDiagnosis: 8,
  causeOfDeathOnly: 16,
  sexFemaleOnly: 32,
  sexMaleOnly: 64,
} as const
const ALL_FLAGS =
  FLAG.needsMoreSpecific |
  FLAG.dagger |
  FLAG.asterisk |
  FLAG.notMainDiagnosis |
  FLAG.causeOfDeathOnly |
  FLAG.sexFemaleOnly |
  FLAG.sexMaleOnly

describe('icd10.json — dữ liệu TT 06/2026/TT-BYT', () => {
  it('có đủ 22 chương theo đúng thứ tự I–XXII', () => {
    expect(data.chapters).toHaveLength(22)
    expect(data.chapters.map(([code]) => code)).toEqual(ROMAN_CHAPTERS)
    for (const [code, range, name] of data.chapters) {
      expect(code).toMatch(/^[IVX]+$/)
      expect(range).toMatch(/^[A-Z][0-9]{2}-[A-Z][0-9]{2}$/)
      expect(name.length).toBeGreaterThan(0)
      expect(name).toBe(name.normalize('NFC'))
    }
  })

  it('đếm mã khớp meta và không trùng', () => {
    expect(data.codes).toHaveLength(meta.codeCount)
    expect(meta.codeCount).toBe(15_844)
    expect(new Set(data.codes.map(([code]) => code)).size).toBe(data.codes.length)
    expect(meta.chapterCount).toBe(data.chapters.length)
    expect(meta.blockCount).toBe(data.blocks.length)
  })

  it('100% mã khớp regex ICD-10', () => {
    const malformed = data.codes
      .filter(([code]) => !CODE_RE.test(code))
      .map(([code]) => code)
    expect(malformed).toEqual([])
  })

  it('không có tên rỗng, ký tự điều khiển, hoặc chưa NFC', () => {
    const badNames = data.codes
      .filter(
        ([, nameVi]) =>
          !nameVi.trim() ||
          hasControlChar(nameVi) ||
          nameVi !== nameVi.normalize('NFC'),
      )
      .map(([code]) => code)
    expect(badNames).toEqual([])
  })

  it('mọi chapterIdx/blockIdx hợp lệ và khối thuộc đúng chương', () => {
    const bad = data.codes
      .filter(([, , chapterIdx, blockIdx]) => {
        if (chapterIdx < 0 || chapterIdx >= data.chapters.length) return true
        if (blockIdx < 0 || blockIdx >= data.blocks.length) return true
        return data.blocks[blockIdx][2] !== chapterIdx
      })
      .map(([code]) => code)
    expect(bad).toEqual([])
  })

  it('chương VII (mắt) đủ 11 block H00–H06 … H55–H59', () => {
    const eyeChapterIdx = data.chapters.findIndex(([code]) => code === 'VII')
    expect(eyeChapterIdx).toBe(6)
    const eyeBlocks = data.blocks
      .filter(([, , chapterIdx]) => chapterIdx === eyeChapterIdx)
      .map(([code]) => code)
    expect(eyeBlocks).toEqual([
      'H00-H06',
      'H10-H13',
      'H15-H22',
      'H25-H28',
      'H30-H36',
      'H40-H42',
      'H43-H45',
      'H46-H48',
      'H49-H52',
      'H53-H54',
      'H55-H59',
    ])
    const eyeCodes = data.codes.filter(([, , chapterIdx]) => chapterIdx === eyeChapterIdx)
    expect(eyeCodes.length).toBe(307)
    expect(eyeCodes.every(([code]) => code.startsWith('H'))).toBe(true)
  })

  it('needsMoreSpecific được suy đúng từ mã con', () => {
    const parents = new Set(
      data.codes.filter(([code]) => code.includes('.')).map(([code]) => code.slice(0, 3)),
    )
    const wrong = data.codes
      .filter(([code, , , , flags]) => {
        const expected = code.length === 3 && parents.has(code)
        return Boolean(flags & FLAG.needsMoreSpecific) !== expected
      })
      .map(([code]) => code)
    expect(wrong).toEqual([])
  })

  it('flagBits chỉ dùng các bit đã định nghĩa', () => {
    const bad = data.codes
      .filter(([, , , , flags]) => flags < 0 || (flags & ~ALL_FLAGS) !== 0)
      .map(([code]) => code)
    expect(bad).toEqual([])
    expect(Object.values(meta.flagBits)).toEqual(Object.values(FLAG))
  })

  it('meta khớp nguồn và có URL/ngày tải', () => {
    expect(meta.version).toBe('2026.07')
    expect(meta.sourceCircular).toBe('TT 06/2026/TT-BYT')
    expect(meta.sourceUrl).toMatch(/^https:\/\//)
    expect(meta.downloadedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(Number.isNaN(Date.parse(meta.builtAt))).toBe(false)
  })

  it('icd10.json ≤ 0,5 MB gzip', () => {
    const raw = readFileSync(DATA_PATH)
    const gz = gzipSync(raw).byteLength
    expect(gz).toBeLessThanOrEqual(500 * 1024)
  })
})

describe('icd10-eye-aliases.json — từ đồng nghĩa bệnh mắt', () => {
  it('có 30–60 cụm, từ không trùng, mã đều tồn tại trong icd10.json', () => {
    expect(aliases.aliases.length).toBeGreaterThanOrEqual(30)
    expect(aliases.aliases.length).toBeLessThanOrEqual(60)
    const known = new Set(data.codes.map(([code]) => code))
    const seenTerms = new Set<string>()
    for (const { terms, codes } of aliases.aliases) {
      expect(terms.length).toBeGreaterThan(0)
      expect(codes.length).toBeGreaterThan(0)
      for (const term of terms) {
        expect(term).toBe(term.normalize('NFC'))
        expect(seenTerms.has(term)).toBe(false)
        seenTerms.add(term)
      }
      for (const code of codes) expect(known.has(code)).toBe(true)
    }
  })
})
