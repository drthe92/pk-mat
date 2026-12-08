#!/usr/bin/env node
/**
 * build-icd10.mjs — sinh dữ liệu ICD-10 Việt Nam từ phụ lục TT 06/2026/TT-BYT.
 *
 * Nguồn: file Excel chính thức kèm Thông tư 06/2026/TT-BYT (ban hành 02/04/2026,
 * hiệu lực 01/07/2026), bảng 29 cột. Văn bản pháp luật không thuộc đối tượng
 * bảo hộ quyền tác giả (Luật SHTT, Điều 15) — được trích dữ liệu, ghi rõ nguồn.
 *
 * CÁCH CHẠY (file nguồn KHÔNG commit vào repo, .gitignore bỏ *.xlsx):
 *   node scripts/build-icd10.mjs --source /tmp/opencode/icd10/icd10.xlsx
 *   # hoặc: ICD10_SOURCE=/path/icd10.xlsx node scripts/build-icd10.mjs
 *
 * Nguồn tải:
 *   Excel: https://cdn.thuvienphapluat.vn/uploads/tintuc/2026/04/03/danh-muc-ma-benh-tat-excel.xlsx
 *   PDF gốc (đối chiếu): https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/4/06-byt-kem.pdf
 *   Trang văn bản: https://vanban.chinhphu.vn/?docid=217536&pageid=27160
 *
 * Script sinh:
 *   src/data/icd10.json            — chapters[], blocks[], codes[] (1 mã / 1 dòng)
 *   src/data/icd10.meta.json       — version, sourceCircular, codeCount, builtAt, ...
 *   src/data/icd10-eye-aliases.json — từ đồng nghĩa bệnh mắt (curated, có kiểm mã)
 *
 * Định dạng mã trong icd10.json: [code, nameVi, chapterIdx, blockIdx, flagBits]
 * flagBits (bitmask):
 *   1  needsMoreSpecific  — mã 3 ký tự và có mã con dạng "code.x" (tự suy lúc build)
 *   2  dagger             — mã có dấu †
 *   4  asterisk           — mã có dấu *
 *   8  notMainDiagnosis   — cột 24: không được dùng làm bệnh chính
 *   16 causeOfDeathOnly   — cột 27: chỉ dùng mã hóa nguyên nhân tử vong
 *   32 sexFemaleOnly      — cột 28: chỉ có/chủ yếu có ở nữ giới
 *   64 sexMaleOnly        — cột 29: chỉ có/chủ yếu có ở nam giới
 * (sexSpecific = sexFemaleOnly || sexMaleOnly.)
 *
 * Các cờ 8/16/32/64 chỉ được bật sau khi kiểm 100% ô cờ khớp mã ở cột "MÃ BỆNH";
 * script dừng ngay nếu có một ô lệch, để không tạo cảnh báo giả.
 */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import * as XLSXNamespace from 'xlsx'

const XLSX = XLSXNamespace.default ?? XLSXNamespace

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const SOURCE_CIRCULAR = 'TT 06/2026/TT-BYT'
const DATASET_VERSION = '2026.07'
const EXPECTED_CODE_COUNT = 15_844
const EXPECTED_CHAPTER_COUNT = 22
const SOURCE_URL =
  'https://cdn.thuvienphapluat.vn/uploads/tintuc/2026/04/03/danh-muc-ma-benh-tat-excel.xlsx'
const SOURCE_PDF_URL =
  'https://datafiles.chinhphu.vn/cpp/files/vbpq/2026/4/06-byt-kem.pdf'
const SOURCE_PAGE_URL = 'https://vanban.chinhphu.vn/?docid=217536&pageid=27160'
const DOWNLOADED_AT = '2026-12-08'

const OUTPUT_ICD10 = resolve(ROOT, 'src/data/icd10.json')
const OUTPUT_META = resolve(ROOT, 'src/data/icd10.meta.json')
const OUTPUT_ALIASES = resolve(ROOT, 'src/data/icd10-eye-aliases.json')

const FLAG = {
  needsMoreSpecific: 1,
  dagger: 2,
  asterisk: 4,
  notMainDiagnosis: 8,
  causeOfDeathOnly: 16,
  sexFemaleOnly: 32,
  sexMaleOnly: 64,
}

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

/** Bảng từ đồng nghĩa bệnh mắt (curated). Mọi mã được kiểm tồn tại lúc build. */
const EYE_ALIASES = [
  { terms: ['cườm nước', 'glaucoma', 'glôcôm', 'thiên đầu thống'], codes: ['H40.9'] },
  {
    terms: ['cườm khô', 'đục thủy tinh thể', 'đục thể thủy tinh', 'cataract'],
    codes: ['H25.9'],
  },
  { terms: ['khô mắt', 'mắt khô', 'hội chứng khô mắt', 'dry eye'], codes: ['H04.1'] },
  {
    terms: ['đau mắt đỏ', 'đỏ mắt', 'viêm kết mạc', 'conjunctivitis', 'pink eye'],
    codes: ['H10.9'],
  },
  { terms: ['lác', 'lé', 'lác mắt', 'strabismus'], codes: ['H50.9', 'H50.0', 'H50.1'] },
  { terms: ['lẹo', 'lẹo mắt', 'hordeolum'], codes: ['H00.0'] },
  { terms: ['chắp', 'chắp mắt', 'chalazion'], codes: ['H00.1'] },
  { terms: ['mộng thịt', 'mộng mắt', 'pterygium'], codes: ['H11.0'] },
  { terms: ['cận thị', 'myopia'], codes: ['H52.1'] },
  { terms: ['viễn thị', 'hyperopia', 'hypermetropia'], codes: ['H52.0'] },
  { terms: ['loạn thị', 'astigmatism'], codes: ['H52.2'] },
  { terms: ['lão thị', 'presbyopia'], codes: ['H52.4'] },
  { terms: ['nhược thị', 'amblyopia', 'mắt lười'], codes: ['H53.0'] },
  { terms: ['viêm bờ mi', 'blepharitis'], codes: ['H01.0'] },
  { terms: ['sụp mi', 'ptosis'], codes: ['H02.4'] },
  { terms: ['quặm mi', 'entropion'], codes: ['H02.0'] },
  { terms: ['lật mi', 'ectropion'], codes: ['H02.1'] },
  { terms: ['loét giác mạc', 'viêm loét giác mạc', 'corneal ulcer'], codes: ['H16.0'] },
  { terms: ['viêm giác mạc', 'keratitis'], codes: ['H16.9'] },
  {
    terms: ['viêm mống mắt thể mi', 'viêm màng bồ đào', 'uveitis'],
    codes: ['H20.9'],
  },
  { terms: ['bong võng mạc', 'retinal detachment'], codes: ['H33.0'] },
  {
    terms: ['thoái hóa điểm vàng', 'thoái hóa hoàng điểm', 'macular degeneration', 'amd'],
    codes: ['H35.3'],
  },
  {
    terms: ['bệnh võng mạc đái tháo đường', 'võng mạc tiểu đường', 'diabetic retinopathy'],
    codes: ['H36.0'],
  },
  { terms: ['xuất huyết dịch kính', 'vitreous hemorrhage'], codes: ['H43.1'] },
  { terms: ['xuất huyết võng mạc', 'retinal hemorrhage'], codes: ['H35.6'] },
  { terms: ['tắc mạch võng mạc', 'retinal vascular occlusion'], codes: ['H34.9'] },
  { terms: ['teo thị thần kinh', 'teo gai thị', 'optic atrophy'], codes: ['H47.2'] },
  { terms: ['viêm thần kinh thị giác', 'optic neuritis'], codes: ['H46'] },
  { terms: ['phù gai thị', 'papilledema'], codes: ['H47.1'] },
  { terms: ['mù', 'mù lòa', 'blindness'], codes: ['H54.0'] },
  { terms: ['khiếm thị', 'suy giảm thị lực', 'low vision'], codes: ['H54.9'] },
  { terms: ['song thị', 'nhìn đôi', 'diplopia'], codes: ['H53.2'] },
  { terms: ['quáng gà', 'night blindness'], codes: ['H53.6'] },
  { terms: ['rung giật nhãn cầu', 'nystagmus'], codes: ['H55'] },
  {
    terms: ['tật khúc xạ', 'lệch khúc xạ', 'refractive error'],
    codes: ['H52.7'],
  },
  {
    terms: ['viêm lệ đạo', 'tắc lệ đạo', 'chảy nước mắt'],
    codes: ['H04.3', 'H04.5', 'H04.2'],
  },
  { terms: ['đục bao sau', 'posterior capsule opacification'], codes: ['H26.4'] },
  { terms: ['glôcôm góc mở', 'open angle glaucoma'], codes: ['H40.1'] },
  { terms: ['glôcôm góc đóng', 'angle closure glaucoma'], codes: ['H40.2'] },
  { terms: ['viêm nội nhãn', 'endophthalmitis'], codes: ['H44.0', 'H44.1'] },
  { terms: ['viêm hốc mắt', 'orbital cellulitis'], codes: ['H05.0'] },
  { terms: ['lồi mắt', 'exophthalmos'], codes: ['H05.2'] },
  { terms: ['viêm củng mạc', 'scleritis'], codes: ['H15.0'] },
  { terms: ['viêm thượng củng mạc', 'episcleritis'], codes: ['H15.1'] },
  { terms: ['giác mạc chóp', 'keratoconus'], codes: ['H18.6'] },
  { terms: ['sẹo giác mạc', 'corneal scar'], codes: ['H17.9'] },
  { terms: ['đau mắt', 'đau nhức mắt', 'eye pain'], codes: ['H57.1'] },
  {
    terms: ['viêm kết mạc dị ứng', 'allergic conjunctivitis'],
    codes: ['H10.1'],
  },
  {
    terms: ['viêm kết mạc mủ', 'mủ mắt', 'mucopurulent conjunctivitis'],
    codes: ['H10.0'],
  },
  { terms: ['lác liệt', 'paralytic strabismus'], codes: ['H49.9'] },
  { terms: ['viêm hắc võng mạc', 'chorioretinitis'], codes: ['H30.9'] },
]

/* ------------------------------ Tiện ích ------------------------------ */

function parseArgs(argv) {
  const args = new Map()
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    if (!flag.startsWith('--')) continue
    const value = argv[i + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new Error(`Thiếu giá trị cho ${flag}`)
    }
    args.set(flag.slice(2), value)
    i += 1
  }
  return args
}

function hasControlChar(value) {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

function stripControlChars(value) {
  let output = ''
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    output += code < 0x20 || code === 0x7f ? ' ' : char
  }
  return output
}

function normalizeText(value) {
  return stripControlChars(String(value ?? '').normalize('NFC'))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Tách dấu †/* khỏi mã; chuẩn hóa lỗi "/" của một ô nguồn (U13/9 → U13.9). */
function splitCode(value) {
  const raw = normalizeText(value)
  const dagger = raw.includes('†')
  const asterisk = raw.includes('*')
  const code = raw.replace(/[†*]/g, '').replace(/\//g, '.').trim()
  return { code, dagger, asterisk }
}

function compareText(a, b) {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Ô cờ chỉ hợp lệ khi trỏ đúng mã, hoặc trỏ mã con của đúng nhóm 3 ký tự. */
function flagTargetsCode(cellCode, code) {
  if (cellCode === code) return true
  return (
    code.length === 3 &&
    cellCode.startsWith(`${code}.`) &&
    cellCode.slice(0, 3) === code.slice(0, 3)
  )
}

/* -------------------------------- Đọc nguồn -------------------------------- */

function locateSource(args) {
  const fromArg = args.get('source')
  const fromEnv = process.env.ICD10_SOURCE
  const fallback = resolve(ROOT, 'scripts/data/icd10-source.xlsx')
  const source = resolve(fromArg ?? fromEnv ?? fallback)
  if (!existsSync(source)) {
    throw new Error(
      `Không tìm thấy file nguồn: ${source}\n` +
        'Tải Excel chính thức kèm TT 06/2026/TT-BYT rồi chạy lại:\n' +
        `  node scripts/build-icd10.mjs --source /tmp/opencode/icd10/icd10.xlsx\n` +
        `Nguồn: ${SOURCE_URL}`,
    )
  }
  return source
}

function readRows(sourcePath) {
  const wb = XLSX.readFile(sourcePath)
  const sheet = wb.Sheets[wb.SheetNames[0]]
  if (!sheet) throw new Error('File nguồn không có sheet dữ liệu.')
  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    blankrows: false,
    defval: '',
  })
  const headerIdx = rows.findIndex(
    (row) => normalizeText(row[0]) === 'STT' && normalizeText(row[1]) === 'STT CHƯƠNG',
  )
  if (headerIdx === -1) throw new Error('Không tìm thấy dòng tiêu đề 29 cột.')
  const header = rows[headerIdx].map(normalizeText)
  const col = (name) => {
    const idx = header.indexOf(name)
    if (idx === -1) throw new Error(`Thiếu cột "${name}" trong file nguồn.`)
    return idx
  }
  const columns = {
    chapter: col('STT CHƯƠNG'),
    chapterRange: col('PHẠM VI MÃ NHÓM BỆNH'),
    chapterName: col('TÊN CHƯƠNG'),
    block: col('MÃ KHỐI'),
    blockName: col('TÊN KHỐI'),
    code: col('MÃ BỆNH'),
    nameVi: col('TÊN BỆNH'),
    notMain: col('MÃ KHÔNG ĐƯỢC DÙNG LÀ BỆNH CHÍNH'),
    causeOfDeath: col('CHỈ SỬ DỤNG MÃ HÓA NGUYÊN NHÂN TỬ VONG'),
    femaleOnly: col('CÁC MÃ BỆNH CHỈ CÓ HOẶC CHỦ YẾU CÓ Ở NỮ GIỚI'),
    maleOnly: col('CÁC MÃ BỆNH CHỈ CÓ HOẶC CHỦ YẾU CÓ Ở NAM GIỚI'),
  }
  return { rows: rows.slice(headerIdx + 1), columns }
}

/* ------------------------------ Dựng dữ liệu ------------------------------ */

function buildDataset(sourcePath) {
  const { rows, columns } = readRows(sourcePath)

  const chapterMeta = new Map()
  const blockNameCounts = new Map()
  const blockChapter = new Map()
  const blockFirstSeen = []
  const parsed = []

  for (const row of rows) {
    const chapter = normalizeText(row[columns.chapter])
    // Bỏ dòng đánh số cột (1..29) nằm giữa tiêu đề và dữ liệu.
    if (!ROMAN_CHAPTERS.includes(chapter)) continue
    const block = normalizeText(row[columns.block])
    const { code, dagger, asterisk } = splitCode(row[columns.code])
    const nameVi = normalizeText(row[columns.nameVi])

    if (!chapter) continue // dòng trống/ghi chú cuối file
    if (!code) throw new Error('Có dòng dữ liệu nhưng cột MÃ BỆNH rỗng.')
    if (!nameVi) throw new Error(`Mã ${code} không có TÊN BỆNH.`)

    if (!chapterMeta.has(chapter)) {
      chapterMeta.set(chapter, {
        range: normalizeText(row[columns.chapterRange]),
        name: normalizeText(row[columns.chapterName]),
      })
    }
    if (!blockNameCounts.has(block)) {
      blockNameCounts.set(block, new Map())
      blockChapter.set(block, chapter)
      blockFirstSeen.push(block)
    }
    const nameCounts = blockNameCounts.get(block)
    const blockName = normalizeText(row[columns.blockName])
    nameCounts.set(blockName, (nameCounts.get(blockName) ?? 0) + 1)
    parsed.push({ row, chapter, block, code, nameVi, dagger, asterisk })
  }

  const chapterCodes = [...chapterMeta.keys()]
  if (chapterCodes.length !== EXPECTED_CHAPTER_COUNT) {
    throw new Error(`Số chương = ${chapterCodes.length}, mong đợi 22.`)
  }
  for (let i = 0; i < ROMAN_CHAPTERS.length; i += 1) {
    if (chapterCodes[i] !== ROMAN_CHAPTERS[i]) {
      throw new Error(
        `Thứ tự chương lệch: vị trí ${i + 1} là "${chapterCodes[i]}", mong đợi "${ROMAN_CHAPTERS[i]}".`,
      )
    }
  }

  const chapterIndex = new Map(chapterCodes.map((code, index) => [code, index]))
  const chapters = chapterCodes.map((code) => {
    const meta = chapterMeta.get(code)
    return [code, meta.range, meta.name]
  })

  // Tên khối: lấy biến thể xuất hiện nhiều nhất (nguồn có 2 khối lệch chính tả).
  const blockIndex = new Map()
  const blocks = []
  for (const blockCode of blockFirstSeen) {
    const nameCounts = [...blockNameCounts.get(blockCode).entries()]
    nameCounts.sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
    const chapterIdx = chapterIndex.get(blockChapter.get(blockCode))
    blockIndex.set(blockCode, blocks.length)
    blocks.push([blockCode, nameCounts[0][0], chapterIdx])
  }

  const codeSet = new Set(parsed.map((item) => item.code))
  if (codeSet.size !== parsed.length) {
    const seen = new Set()
    const dup = parsed.find((item) => {
      if (seen.has(item.code)) return true
      seen.add(item.code)
      return false
    })
    throw new Error(`Mã trùng: ${dup?.code}`)
  }
  const parentsWithChildren = new Set()
  for (const code of codeSet) {
    if (code.includes('.')) parentsWithChildren.add(code.slice(0, 3))
  }

  const codes = []
  for (const item of parsed) {
    let flags = 0
    if (parentsWithChildren.has(item.code)) flags |= FLAG.needsMoreSpecific
    if (item.dagger) flags |= FLAG.dagger
    if (item.asterisk) flags |= FLAG.asterisk

    const flagColumns = [
      [columns.notMain, FLAG.notMainDiagnosis, 'không dùng là bệnh chính'],
      [columns.causeOfDeath, FLAG.causeOfDeathOnly, 'chỉ mã hóa nguyên nhân tử vong'],
      [columns.femaleOnly, FLAG.sexFemaleOnly, 'chỉ có/chủ yếu ở nữ'],
      [columns.maleOnly, FLAG.sexMaleOnly, 'chỉ có/chủ yếu ở nam'],
    ]
    for (const [column, bit, label] of flagColumns) {
      const cell = normalizeText(item.row[column])
      if (!cell) continue
      const { code: target } = splitCode(cell)
      if (!flagTargetsCode(target, item.code)) {
        throw new Error(
          `Cột cờ "${label}" lệch mã tại ${item.code}: ô = "${cell}". Dừng để tránh cờ giả.`,
        )
      }
      flags |= bit
    }

    const chapterIdx = chapterIndex.get(item.chapter)
    const blockIdx = blockIndex.get(item.block)
    codes.push([item.code, item.nameVi, chapterIdx, blockIdx, flags])
  }

  return { chapters, blocks, codes }
}

/* ------------------------------- Kiểm chứng ------------------------------- */

function verify({ chapters, blocks, codes }, sourcePath) {
  if (codes.length !== EXPECTED_CODE_COUNT) {
    throw new Error(`Số mã = ${codes.length}, mong đợi ${EXPECTED_CODE_COUNT}.`)
  }
  const malformed = codes.filter(([code]) => !CODE_RE.test(code))
  if (malformed.length > 0) {
    throw new Error(`Mã sai định dạng: ${malformed.slice(0, 5).map((c) => c[0]).join(', ')}`)
  }
  const empty = codes.filter(([, name]) => !name)
  if (empty.length > 0) throw new Error(`Có ${empty.length} mã thiếu tên.`)
  const control = codes.filter(([, name]) => hasControlChar(name))
  if (control.length > 0) throw new Error(`Có ${control.length} tên chứa ký tự điều khiển.`)
  const notNfc = codes.filter(([, name]) => name !== name.normalize('NFC'))
  if (notNfc.length > 0) throw new Error(`Có ${notNfc.length} tên chưa chuẩn hóa NFC.`)
  const seen = new Set(codes.map(([code]) => code))
  if (seen.size !== codes.length) throw new Error('Mã không duy nhất.')
  if (chapters.length !== EXPECTED_CHAPTER_COUNT) throw new Error('Thiếu chương.')

  for (const [, , chapterIdx, blockIdx, flags] of codes) {
    if (chapterIdx === undefined || chapterIdx < 0 || chapterIdx >= chapters.length) {
      throw new Error('chapterIdx ngoài phạm vi.')
    }
    if (blockIdx === undefined || blockIdx < 0 || blockIdx >= blocks.length) {
      throw new Error('blockIdx ngoài phạm vi.')
    }
    if (flags < 0 || flags > 127) throw new Error('flagBits ngoài phạm vi.')
  }

  const eyeBlocks = blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => block[2] === ROMAN_CHAPTERS.indexOf('VII'))
    .map(({ block }) => block[0])
  const expectedEyeBlocks = [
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
  ]
  if (JSON.stringify(eyeBlocks) !== JSON.stringify(expectedEyeBlocks)) {
    throw new Error(`Khối chương VII không đủ: ${eyeBlocks.join(', ')}`)
  }

  const withFlags = codes.filter(([, , , , flags]) => flags !== 0).length
  return {
    codeCount: codes.length,
    chapterCount: chapters.length,
    blockCount: blocks.length,
    eyeBlockCount: eyeBlocks.length,
    flaggedCodes: withFlags,
    sourceSha256: createHash('sha256').update(readFileSync(sourcePath)).digest('hex'),
  }
}

/* -------------------------------- Ghi file -------------------------------- */

function writeIcd10(data) {
  const head =
    `{"chapters":${JSON.stringify(data.chapters)},\n` +
    `"blocks":${JSON.stringify(data.blocks)},\n` +
    '"codes":[\n'
  const body = data.codes.map((code) => JSON.stringify(code)).join(',\n')
  writeFileSync(OUTPUT_ICD10, `${head}${body}\n]}\n`)
}

function writeMeta(stats, builtAt, sourcePath) {
  const meta = {
    version: DATASET_VERSION,
    sourceCircular: SOURCE_CIRCULAR,
    codeCount: stats.codeCount,
    builtAt,
    sourceUrl: SOURCE_URL,
    sourcePdfUrl: SOURCE_PDF_URL,
    sourcePageUrl: SOURCE_PAGE_URL,
    downloadedAt: DOWNLOADED_AT,
    sourceFile: sourcePath.split('/').pop(),
    sourceSha256: stats.sourceSha256,
    chapterCount: stats.chapterCount,
    blockCount: stats.blockCount,
    flagBits: FLAG,
    notes:
      'Dữ liệu trích từ phụ lục Danh mục mã bệnh theo ICD-10 kèm TT 06/2026/TT-BYT. ' +
      'Văn bản pháp luật không thuộc đối tượng bảo hộ quyền tác giả (Luật SHTT, Điều 15).',
  }
  writeFileSync(OUTPUT_META, `${JSON.stringify(meta, null, 2)}\n`)
}

function writeAliases(codeSet) {
  if (EYE_ALIASES.length < 30 || EYE_ALIASES.length > 60) {
    throw new Error(`Số cụm alias = ${EYE_ALIASES.length}, cần trong khoảng 30–60.`)
  }
  const seenTerms = new Set()
  const aliases = EYE_ALIASES.map(({ terms, codes }) => {
    for (const term of terms) {
      if (seenTerms.has(term)) throw new Error(`Từ đồng nghĩa trùng: ${term}`)
      seenTerms.add(term)
    }
    for (const code of codes) {
      if (!codeSet.has(code)) throw new Error(`Alias trỏ mã không tồn tại: ${code}`)
    }
    return { terms, codes }
  })
  const output = {
    version: DATASET_VERSION,
    sourceCircular: SOURCE_CIRCULAR,
    note: 'Từ đồng nghĩa bệnh mắt thường dùng → mã ICD-10 trong icd10.json. Không thay thế chẩn đoán.',
    aliases,
  }
  writeFileSync(OUTPUT_ALIASES, `${JSON.stringify(output, null, 2)}\n`)
  return aliases.length
}

/* ---------------------------------- Main ---------------------------------- */

function main() {
  const args = parseArgs(process.argv.slice(2))
  const sourcePath = locateSource(args)
  mkdirSync(dirname(OUTPUT_ICD10), { recursive: true })

  const data = buildDataset(sourcePath)
  const stats = verify(data, sourcePath)
  const builtAt = new Date().toISOString()

  writeIcd10(data)
  writeMeta(stats, builtAt, sourcePath)
  const aliasCount = writeAliases(new Set(data.codes.map(([code]) => code)))

  const rawBytes = readFileSync(OUTPUT_ICD10).byteLength
  const gzipBytes = gzipSync(readFileSync(OUTPUT_ICD10)).byteLength
  if (gzipBytes > 500 * 1024) {
    throw new Error(`icd10.json gzip = ${(gzipBytes / 1024).toFixed(1)} KB, vượt 0,5 MB.`)
  }

  console.log(`Nguồn: ${sourcePath}`)
  console.log(`Đã ghi: src/data/icd10.json (${stats.codeCount} mã)`)
  console.log(
    `Chương: ${stats.chapterCount} | Khối: ${stats.blockCount} | Khối mắt: ${stats.eyeBlockCount}`,
  )
  console.log(`Mã có cờ: ${stats.flaggedCodes} | Alias: ${aliasCount} cụm`)
  console.log(
    `Dung lượng: ${(rawBytes / 1024 / 1024).toFixed(2)} MB raw / ${(gzipBytes / 1024).toFixed(1)} KB gzip`,
  )
  console.log(`builtAt: ${builtAt}`)
}

main()
