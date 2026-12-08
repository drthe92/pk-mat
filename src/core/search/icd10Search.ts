/**
 * Tìm kiếm danh mục ICD-10 (TT 06/2026/TT-BYT) — TypeScript thuần.
 *
 * Dữ liệu 1,4 MB chỉ được nạp lười bằng dynamic import(); `prefetchIcd10()`
 * gọi ngay khi mở lượt khám để chunk tải nền trong lúc bác sĩ khám. KHÔNG
 * static import `icd10.json` — tránh gộp vào main chunk.
 *
 * Xếp hạng:
 *   1. Khớp chính xác mã (h100 → H10.0)
 *   2. Prefix mã — ưu tiên chương VII (H00–H59)
 *   3. Từ đồng nghĩa/tên thường gọi mắt (icd10-eye-aliases.json)
 *      (trong cùng hạng: từ đồng nghĩa khớp chính xác trước)
 *   4. Chương VII + tên bắt đầu bằng truy vấn
 *   5. Ngoài chương VII + tên bắt đầu bằng truy vấn
 *   6. Chương VII + tên chứa đủ từ
 *   7. Ngoài chương VII + tên chứa đủ từ
 */

import { normalizeSearchName } from '../validators/clinical'
import type { Gender } from '../../types/firestore'

export type Icd10Chapter = [code: string, range: string, name: string]
export type Icd10Block = [code: string, name: string, chapterIndex: number]
export type Icd10Code = [
  code: string,
  name: string,
  chapterIndex: number,
  blockIndex: number,
  flagBits: number,
]

export interface Icd10RawData {
  chapters: Icd10Chapter[]
  blocks: Icd10Block[]
  codes: Icd10Code[]
}

export interface EyeAliasEntry {
  terms: string[]
  codes: string[]
}

export interface EyeAliasFile {
  aliases: EyeAliasEntry[]
}

/** Phiên bản danh mục ghi vào `Diagnosis.icdVersion`. */
export const ICD10_VERSION = 'TT06-2026'

export const ICD10_SUGGESTION_LIMIT = 10
export const ICD10_MIN_QUERY_LENGTH = 2

const FLAG = {
  needsMoreSpecific: 1,
  dagger: 2,
  asterisk: 4,
  notMainDiagnosis: 8,
  causeOfDeathOnly: 16,
  sexFemaleOnly: 32,
  sexMaleOnly: 64,
} as const

export interface Icd10Suggestion {
  code: string
  name: string
  /** Tên chương, ví dụ "Bệnh của mắt và cấu trúc phụ cận". */
  chapterName: string
  /** Tên khối, ví dụ "Bệnh của kết mạc". */
  blockName: string
  flagBits: number
}

interface IndexedCode extends Icd10Suggestion {
  codeCompact: string
  nameNormalized: string
  chapterIndex: number
}

interface Icd10Index {
  codes: IndexedCode[]
  byCode: Map<string, IndexedCode>
  aliases: Array<{ term: string; codes: string[] }>
  eyeChapterIndex: number
}

let cachedIndex: Icd10Index | null = null
let loadingPromise: Promise<Icd10Index> | null = null

function buildIndex(
  data: Icd10RawData,
  aliases: EyeAliasFile,
): Icd10Index {
  const eyeChapterIndex = data.chapters.findIndex(([code]) => code === 'VII')
  const codes: IndexedCode[] = data.codes.map(
    ([code, name, chapterIndex, blockIndex, flagBits]) => ({
      code,
      codeCompact: code.replace(/\./g, ''),
      name,
      nameNormalized: normalizeSearchName(name),
      chapterName: data.chapters[chapterIndex]?.[2] ?? '',
      blockName: data.blocks[blockIndex]?.[1] ?? '',
      flagBits,
      chapterIndex,
    }),
  )
  const byCode = new Map(codes.map((entry) => [entry.code, entry]))
  return {
    codes,
    byCode,
    aliases: toSearchAliases(aliases),
    eyeChapterIndex,
  }
}

function toSearchAliases(
  aliases: EyeAliasFile,
): Array<{ term: string; codes: string[] }> {
  const result: Array<{ term: string; codes: string[] }> = []
  for (const entry of aliases.aliases) {
    for (const term of entry.terms) {
      const normalized = normalizeSearchName(term)
      if (normalized !== '') {
        result.push({ term: normalized, codes: entry.codes })
      }
    }
  }
  return result
}

/** Nạp danh mục lần đầu; các lần sau trả cache. */
export function loadIcd10Index(): Promise<Icd10Index> {
  if (cachedIndex) return Promise.resolve(cachedIndex)
  if (!loadingPromise) {
    loadingPromise = Promise.all([
      import('../../data/icd10.json'),
      import('../../data/icd10-eye-aliases.json'),
    ])
      .then(([dataModule, aliasModule]) => {
        const data = dataModule.default as Icd10RawData
        const aliasFile = aliasModule.default as EyeAliasFile
        const index = buildIndex(data, aliasFile)
        cachedIndex = index
        return index
      })
      .catch((error) => {
        loadingPromise = null
        throw error
      })
  }
  return loadingPromise
}

/** Tải nền — gọi khi mở lượt khám; lỗi mạng không chặn khám. */
export function prefetchIcd10(): void {
  void loadIcd10Index().catch(() => {})
}

export function isIcd10Ready(): boolean {
  return cachedIndex !== null
}

function normalizeCodeQuery(value: string): string {
  return value.trim().toUpperCase().replace(/[\s.]/g, '')
}

function looksLikeCodeQuery(compact: string): boolean {
  return /^[A-Z][0-9]{2}[0-9A-Z]{0,3}$/.test(compact)
}

function containsAllTokens(haystack: string, tokens: string[]): boolean {
  return tokens.length > 0 && tokens.every((token) => haystack.includes(token))
}

/**
 * Gợi ý tối đa 10 mã. Trả [] khi chưa nạp xong hoặc truy vấn < 2 ký tự.
 */
export function searchIcd10(
  query: string,
  limit = ICD10_SUGGESTION_LIMIT,
): Icd10Suggestion[] {
  const index = cachedIndex
  if (!index) return []
  const trimmed = query.trim()
  const normalized = normalizeSearchName(trimmed)
  if (normalized.length < ICD10_MIN_QUERY_LENGTH) return []

  const tokens = normalized.split(' ')
  const compact = normalizeCodeQuery(trimmed)
  const isCodeQuery = looksLikeCodeQuery(compact)
  const eyeChapterIndex = index.eyeChapterIndex
  const bestRank = new Map<string, number>()
  /** Mã khớp từ đồng nghĩa CHÍNH XÁC — xếp trước alias chỉ là prefix. */
  const exactAliasCodes = new Set<string>()

  const consider = (entry: IndexedCode | undefined, rank: number) => {
    if (!entry) return
    const current = bestRank.get(entry.code)
    if (current === undefined || rank < current) {
      bestRank.set(entry.code, rank)
    }
  }

  if (isCodeQuery) {
    for (const entry of index.codes) {
      if (entry.codeCompact === compact) consider(entry, 1)
      else if (entry.codeCompact.startsWith(compact)) consider(entry, 2)
    }
  }

  for (const alias of index.aliases) {
    if (alias.term === normalized || alias.term.startsWith(normalized)) {
      const isExact = alias.term === normalized
      for (const code of alias.codes) {
        consider(index.byCode.get(code), 3)
        if (isExact) exactAliasCodes.add(code)
      }
    }
  }

  for (const entry of index.codes) {
    const isEye = entry.chapterIndex === eyeChapterIndex
    if (entry.nameNormalized.startsWith(normalized)) {
      consider(entry, isEye ? 4 : 5)
    } else if (containsAllTokens(entry.nameNormalized, tokens)) {
      consider(entry, isEye ? 6 : 7)
    }
  }

  const ranked: Array<{ entry: IndexedCode; rank: number }> = []
  for (const [code, rank] of bestRank) {
    const entry = index.byCode.get(code)
    if (entry) ranked.push({ entry, rank })
  }
  ranked.sort((left, right) => {
    if (left.rank !== right.rank) return left.rank - right.rank
    if (left.rank === 3) {
      const leftExact = exactAliasCodes.has(left.entry.code) ? 0 : 1
      const rightExact = exactAliasCodes.has(right.entry.code) ? 0 : 1
      if (leftExact !== rightExact) return leftExact - rightExact
    }
    const leftEye = left.entry.chapterIndex === eyeChapterIndex ? 0 : 1
    const rightEye = right.entry.chapterIndex === eyeChapterIndex ? 0 : 1
    if (leftEye !== rightEye) return leftEye - rightEye
    return left.entry.code.localeCompare(right.entry.code)
  })

  return ranked.slice(0, limit).map(({ entry }) => ({
    code: entry.code,
    name: entry.name,
    chapterName: entry.chapterName,
    blockName: entry.blockName,
    flagBits: entry.flagBits,
  }))
}

/**
 * Cảnh báo mềm cho 1 mã đã chọn/gõ. Rỗng khi chưa nạp dữ liệu hoặc mã lạ.
 * Không chặn lưu/hoàn tất — quyết định lâm sàng thuộc bác sĩ.
 */
export function diagnosisWarnings(
  code: string,
  gender?: Gender | null,
): string[] {
  const index = cachedIndex
  const trimmed = code.trim().toUpperCase()
  if (!index || trimmed === '') return []
  const entry =
    index.byCode.get(trimmed) ??
    index.byCode.get(trimmed.replace(/[\s.]/g, ''))
  if (!entry) return []

  const warnings: string[] = []
  if (entry.flagBits & FLAG.needsMoreSpecific) {
    warnings.push(
      `Mã ${entry.code} là mã 3 ký tự; danh mục còn mã chi tiết hơn — cân nhắc chọn mã cụ thể.`,
    )
  }
  if (entry.flagBits & FLAG.asterisk) {
    warnings.push(
      `Mã ${entry.code} có dấu * (biểu hiện của bệnh khác) — không dùng làm chẩn đoán chính đơn độc.`,
    )
  }
  if (gender === 'M' && entry.flagBits & FLAG.sexFemaleOnly) {
    warnings.push(
      `Mã ${entry.code} chỉ dành cho bệnh nhân nữ — kiểm tra lại giới tính bệnh nhân.`,
    )
  }
  if (gender === 'F' && entry.flagBits & FLAG.sexMaleOnly) {
    warnings.push(
      `Mã ${entry.code} chỉ dành cho bệnh nhân nam — kiểm tra lại giới tính bệnh nhân.`,
    )
  }
  return warnings
}

export const ICD10_FLAG_BITS = FLAG
