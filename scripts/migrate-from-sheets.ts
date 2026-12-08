#!/usr/bin/env node
/**
 * migrate-from-sheets.ts — migrate-002 (plan) + migrate-003 (lớp ghi thật).
 *
 * Đọc file export ĐÓNG BĂNG của Google Sheet (xlsx hoặc thư mục CSV), map sang
 * schema Firestore trong `src/types/firestore.ts`. Mặc định CHỈ dry-run; thêm
 * `--write` mới ghi Firestore.
 *
 * migrate-002 (chốt user 6/12/2026):
 * - Mỗi dòng Refractions = 1 document riêng (đủ 7 doc), không gộp theo encounter.
 * - Lịch hẹn thiếu Patient_ID: ghép tên không dấu + SĐT đã chuẩn hóa, chỉ khi
 *   khớp duy nhất 1 bệnh nhân; mơ hồ/không khớp để null + exception.
 * - Không tự điền giá trị thay thế cho dữ liệu cũ thiếu/bẩn: để null + exception.
 * - Gắn dataQualityFlags/legacyRawVa (field kiểm toán nội bộ, không lên Portal).
 *
 * migrate-003: lớp ghi thật (CHỈ chạy khi có `--write`):
 * - Key service account lấy từ --key hoặc GOOGLE_APPLICATION_CREDENTIALS
 *   (mặc định /home/openchamber/workspaces/pk-mat-service-account.json),
 *   key phải NGOÀI repo; thiếu key thì từ chối trước khi ghi bất kỳ doc nào.
 * - Project `pk-matcauvong-emr`, Firestore database `(default)`.
 * - Chuỗi ISO datetime (…Z) trong plan được convert sang Firestore Timestamp;
 *   chuỗi ngày thuần YYYY-MM-DD (dob/visitDate/scheduledDate) giữ nguyên string.
 * - Batch write tối đa 500 op/batch, đúng mapping của dry-run.
 * - KHÔNG tạo share_tokens, KHÔNG chạm staff_users/clinic_config/hệ cũ.
 *
 * migrate-004 (quyết định 7A, user duyệt 8/12/2026):
 * - Thuốc import thẳng kèm `needsReview: true` (đủ 61/61) và
 *   `legacyRawUsage` = câu Default_Usage GỐC, giữ nguyên văn. Nguồn trống thì
 *   ghi `''` (field kiểu string, không null) để giữ đúng kiểu field đã định.
 * - Không tự đoán liều; rà soát thuốc trên app sau khi import.
 *
 * ⚠️ BẮT BUỘC: mọi lần chạy migrate (dry-run LẪN --write) phải đặt
 *    TZ=Asia/Ho_Chi_Minh. recoverVa đọc getUTCDate/getUTCMonth trên Date do
 *    SheetJS parse theo giờ LOCAL, nên TZ khác sẽ đổi plan/fingerprint.
 *    Mốc chuẩn đã duyệt: fingerprint ef2ca0a4bc28bf2e (as-of 2026-12-06).
 *
 * Nguồn và đầu ra mặc định nằm NGOÀI repo:
 *   --source  /home/thebom/pk-mat-migration/source/
 *   --out     <source>/../out/
 *
 * Chạy:
 *   TZ=Asia/Ho_Chi_Minh npx tsx scripts/migrate-from-sheets.ts --dry-run
 *   TZ=Asia/Ho_Chi_Minh npx tsx scripts/migrate-from-sheets.ts --write --key <path>
 */

import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import XLSX from 'xlsx'

const DEFAULT_SOURCE = '/home/thebom/pk-mat-migration/source/'
const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const VN_OFFSET_MS = 7 * 60 * 60 * 1000

/** migrate-003: đích ghi thật. */
const DEFAULT_PROJECT = 'pk-matcauvong-emr'
const DEFAULT_DATABASE = '(default)'
const DEFAULT_KEY_PATH = '/home/openchamber/workspaces/pk-mat-service-account.json'
const BATCH_WRITE_LIMIT = 500

/** Chỉ các collection trong plan migrate được ghi; chặn mọi collection khác. */
const ALLOWED_WRITE_COLLECTIONS = new Set([
  'patients',
  'appointments',
  'encounters',
  'refractions',
  'medicines',
  'prescriptions',
  'slot_counters',
])

/** ISO datetime đầy đủ (có Z) — convert Timestamp. Ngày thuần YYYY-MM-DD giữ string. */
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?Z$/

/** Kỳ vọng đã kiểm chứng từ Sheet gốc (số dòng dữ liệu, không tính header). */
const EXPECTED = {
  patients: 8,
  encounters: 10,
  refractionRows: 7,
  medicines: 61,
  prescriptionGroups: 2,
} as const

/** Baseline dry-run migrate-001 (commit f666612) để in bảng delta. */
const BASELINE_MIGRATE_001 = {
  commit: 'f666612',
  fingerprint: 'efe50a9a0d59a9e6',
  patients: 8,
  encounters: 10,
  refractions: 4,
  medicines: 61,
  prescriptionGroups: 2,
  appointments: 8,
  slotCounters: 0,
  exceptions: 12,
  appointmentMatchedByNamePhone: 0,
  appointmentNull: 8,
  vaInferred: 23,
} as const

/** Các cờ dataQualityFlags đã dùng — khớp `src/core/validators/dataQuality.ts`. */
const KNOWN_DATA_QUALITY_FLAGS = [
  'va_inferred_from_date',
  'appointment_matched_by_name_phone',
] as const

type Cell = string | number | boolean | Date | null | undefined

interface Table {
  name: string
  headers: string[]
  rows: Record<string, Cell>[]
  raw: Cell[][]
}

interface ExceptionRow {
  collection: string
  legacyId: string
  field: string
  issue: string
  detail: string
  action: string
}

interface PlannedDoc {
  collection: string
  id: string
  legacyId: string
  data: Record<string, unknown>
}

interface PatientPlan {
  doc: PlannedDoc
  legacyId: string
  fullName: string
  dob: string
  phone: string | null
  gender: 'M' | 'F' | 'O' | null
  patientCode: string
}

interface AppointmentPlan {
  doc: PlannedDoc
  legacyId: string
  scheduledDate: string
  scheduledSlot: string
  encounterIds: string[]
  patientMatch: 'matched' | 'ambiguous' | 'not_found'
}

interface EncounterPlan {
  doc: PlannedDoc
  legacyId: string
  patientLegacyId: string
  patientId: string
  visitDate: string
  status: 'in_progress' | 'completed' | 'cancelled' | null
  patientAgeMonths: number
  weightKg: number | null
}

interface MedicinePlan {
  doc: PlannedDoc
  legacyId: string
  name: string
  unit: string
  rawUsage: string
  defaultDosage: string
  defaultFrequency: string
  defaultInstruction: string
  activeIngredient: string
  needsReview: boolean
  reviewReason: string
}

interface RunStats {
  sourceRows: Record<string, number>
  docs: PlannedDoc[]
  exceptions: ExceptionRow[]
  medicines: MedicinePlan[]
  refractionRowCount: number
  refractionDocCount: number
  prescriptionGroupCount: number
  appointmentCount: number
  slotCounterCount: number
  holidaysFuture: string[]
  holidaysPastSkipped: number
  vaInferred: number
  vaAmbiguous: number
  addAudit: AddAudit[]
  internalNoteCount: number
  bcvaFromFinalRxCount: number
  appointmentsWithoutPatientLink: number
  appointmentMatches: AppointmentPlan[]
  appointmentMatchedByNamePhone: number
  appointmentPatientAmbiguous: number
  appointmentPatientNotFound: number
  dataQualityFlagUsage: Array<{ collection: string; flag: string; docs: number }>
}

/* ------------------------------------------------------------------ */
/* CLI                                                                 */
/* ------------------------------------------------------------------ */

interface Cli {
  source: string
  out: string | null
  asOf: string
  dryRun: boolean
  write: boolean
  keyPath: string | null
}

function parseCli(argv: string[]): Cli {
  let source = DEFAULT_SOURCE
  let out: string | null = null
  let asOf = new Date().toISOString().slice(0, 10)
  let dryRun = true
  let write = false
  let keyPath: string | null = null

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') {
      printHelp()
      process.exit(0)
    }
    if (arg === '--dry-run') {
      dryRun = true
      continue
    }
    if (arg === '--write') {
      write = true
      dryRun = false
      continue
    }
    if (arg === '--source' || arg === '--out' || arg === '--as-of' || arg === '--key') {
      const value = argv[i + 1]
      if (!value || value.startsWith('--')) fail(`Thiếu giá trị cho ${arg}`)
      if (arg === '--source') source = value
      if (arg === '--out') out = value
      if (arg === '--as-of') asOf = value
      if (arg === '--key') keyPath = value
      i += 1
      continue
    }
    fail(`Tham số không hỗ trợ: ${arg} (dùng --help để xem)`)
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf)) fail('--as-of phải là YYYY-MM-DD')
  return { source, out, asOf, dryRun, write, keyPath }
}

function printHelp(): void {
  console.log(`migrate-from-sheets.ts — migrate-002 plan (dry-run) + migrate-003 write

Cách dùng:
  TZ=Asia/Ho_Chi_Minh npx tsx scripts/migrate-from-sheets.ts [--dry-run]
      [--source <file.xlsx | thu-muc-csv>] [--out <thu-muc>] [--as-of YYYY-MM-DD]
  TZ=Asia/Ho_Chi_Minh npx tsx scripts/migrate-from-sheets.ts --write
      [--key <service-account.json>] [--source ...] [--out ...] [--as-of ...]

Mặc định:
  --source  ${DEFAULT_SOURCE}
  --out     <source>/../out
  --as-of   hôm nay (múi giờ máy)
  --write   tắt (mặc định dry-run)
  --key     $GOOGLE_APPLICATION_CREDENTIALS hoặc ${DEFAULT_KEY_PATH}

Ghi chú:
  - Mặc định dry-run: không kết nối Firestore, chỉ xuất báo cáo.
  - --write ghi project ${DEFAULT_PROJECT} database ${DEFAULT_DATABASE};
    thiếu key thì từ chối, không ghi nửa vời. Không tạo share_tokens, không
    chạm staff_users/clinic_config/hệ cũ.
  - ⚠️ BẮT BUỘC đặt TZ=Asia/Ho_Chi_Minh cho CẢ dry-run lẫn --write, nếu không
    plan/fingerprint sẽ lệch báo cáo đã duyệt (ef2ca0a4bc28bf2e).
  - File nguồn và file kết quả (CSV/report) phải nằm NGOÀI repo.
  - Không in PII ra stdout; báo cáo chỉ có legacy ID + loại lỗi.`)
}

function fail(message: string): never {
  console.error(`LỖI: ${message}`)
  process.exit(1)
}

/* ------------------------------------------------------------------ */
/* Đọc nguồn                                                           */
/* ------------------------------------------------------------------ */

function normKey(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function isEmptyCell(value: Cell): boolean {
  return value === null || value === undefined || String(value).trim() === ''
}

function cellText(value: Cell): string {
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString()
  return String(value).trim()
}

function tableFromAoa(name: string, aoa: Cell[][]): Table {
  const headerIndex = aoa.findIndex((row) => row.some((cell) => !isEmptyCell(cell)))
  if (headerIndex < 0) return { name, headers: [], rows: [], raw: aoa }

  const headers = aoa[headerIndex].map((cell, index) => {
    const text = cellText(cell)
    return text === '' ? `col_${index}` : text
  })

  const rows: Record<string, Cell>[] = []
  for (let i = headerIndex + 1; i < aoa.length; i += 1) {
    const row = aoa[i]
    if (!row.some((cell) => !isEmptyCell(cell))) continue
    const record: Record<string, Cell> = {}
    for (let j = 0; j < headers.length; j += 1) {
      const key = headers[j]
      if (key in record) continue
      record[key] = row[j] ?? ''
    }
    rows.push(record)
  }
  return { name, headers, rows, raw: aoa }
}

function workbookTables(path: string): Map<string, Table> {
  const workbook = XLSX.readFile(path, { cellDates: true })
  const tables = new Map<string, Table>()
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    const aoa = XLSX.utils.sheet_to_json<Cell[]>(sheet, {
      header: 1,
      raw: true,
      defval: '',
      blankrows: false,
    })
    const table = tableFromAoa(sheetName, aoa)
    tables.set(normKey(sheetName), table)
  }
  return tables
}

function csvTable(path: string): Table {
  const workbook = XLSX.readFile(path, { cellDates: true, codepage: 65001 })
  const sheetName = workbook.SheetNames[0] ?? 'csv'
  const sheet = workbook.Sheets[sheetName]
  const aoa = XLSX.utils.sheet_to_json<Cell[]>(sheet, {
    header: 1,
    raw: true,
    defval: '',
    blankrows: false,
  })
  return tableFromAoa(sheetName, aoa)
}

function loadTables(sourceArg: string): { tables: Map<string, Table>; sourceLabel: string } {
  const abs = resolve(sourceArg)
  if (!existsSync(abs)) {
    fail(
      `Không thấy nguồn: ${abs}\n` +
        'Đặt file export đóng băng ngoài repo rồi truyền --source, ' +
        'hoặc dùng mặc định /home/thebom/pk-mat-migration/source/.',
    )
  }

  const stat = statSync(abs)
  const files = stat.isDirectory()
    ? readdirSync(abs)
        .filter((name) => !name.startsWith('.'))
        .map((name) => join(abs, name))
        .filter((path) => statSync(path).isFile())
    : [abs]

  const excelFiles = files.filter((path) => /\.(xlsx|xlsm|xls)$/i.test(path)).sort()
  const csvFiles = files.filter((path) => /\.csv$/i.test(path)).sort()

  if (excelFiles.length > 0) {
    if (excelFiles.length > 1) {
      console.warn(
        `CẢNH BÁO: có ${excelFiles.length} file Excel trong nguồn; dùng file đầu: ${excelFiles[0]}`,
      )
    }
    return { tables: workbookTables(excelFiles[0]), sourceLabel: excelFiles[0] }
  }

  if (csvFiles.length > 0) {
    const tables = new Map<string, Table>()
    for (const path of csvFiles) {
      const table = csvTable(path)
      table.name = stat.isDirectory() ? basename(path, extname(path)) : table.name
      tables.set(normKey(table.name), table)
    }
    return {
      tables,
      sourceLabel: stat.isDirectory() ? `${abs} (${csvFiles.length} CSV)` : csvFiles[0],
    }
  }

  fail(`Nguồn không có file .xlsx/.xls/.csv: ${abs}`)
}

function findTable(tables: Map<string, Table>, keys: string[]): Table | null {
  for (const key of keys) {
    const table = tables.get(normKey(key))
    if (table) return table
  }
  return null
}

function getCell(row: Record<string, Cell>, ...names: string[]): Cell {
  const wanted = new Set(names.map(normKey))
  for (const [key, value] of Object.entries(row)) {
    if (wanted.has(normKey(key))) return value
  }
  return ''
}

function hasColumn(table: Table, ...names: string[]): boolean {
  const wanted = new Set(names.map(normKey))
  return table.headers.some((header) => wanted.has(normKey(header)))
}

/* ------------------------------------------------------------------ */
/* Chuẩn hóa dữ liệu                                                   */
/* ------------------------------------------------------------------ */

function asDate(value: Cell): Date | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (!parsed) return null
    return new Date(
      Date.UTC(parsed.y, parsed.m - 1, parsed.d, parsed.H, parsed.M, Math.floor(parsed.S)),
    )
  }
  const text = cellText(value)
  if (!text) return null
  const parsed = new Date(text)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function isoDateVn(value: Cell): string {
  const date = asDate(value)
  if (!date) return ''
  return new Date(date.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10)
}

function isoTimestamp(value: Cell, fallback: string): string {
  return asDate(value)?.toISOString() ?? fallback
}

function normalizeName(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

function hashId(prefix: string, key: string, length = 20): string {
  const digest = createHash('sha1').update(key).digest('hex')
  return `${prefix}_${digest.slice(0, length)}`
}

function shortHash(key: string, length = 8): string {
  return createHash('sha1').update(key).digest('hex').slice(0, length).toUpperCase()
}

function monthsBetween(dobIso: string, refIso: string): number {
  const dob = new Date(`${dobIso}T00:00:00Z`)
  const ref = new Date(`${refIso}T00:00:00Z`)
  if (Number.isNaN(dob.getTime()) || Number.isNaN(ref.getTime())) return 0
  let months =
    (ref.getUTCFullYear() - dob.getUTCFullYear()) * 12 +
    (ref.getUTCMonth() - dob.getUTCMonth())
  if (ref.getUTCDate() < dob.getUTCDate()) months -= 1
  return Math.max(0, months)
}

interface PhoneResult {
  phone: string
  secondary: string | null
  valid: boolean
  raw: string
}

function normalizeOnePhone(raw: string): string | null {
  let digits = raw.replace(/\D/g, '')
  if (!digits) return null
  if (digits.startsWith('84') && digits.length === 11) digits = `0${digits.slice(2)}`
  if (digits.startsWith('0') && digits.length === 10) return digits
  if (digits.length === 9 && /^[35789]/.test(digits)) return `0${digits}`
  return null
}

function normalizePhone(value: Cell): PhoneResult {
  const raw = cellText(value)
  if (!raw) return { phone: '', secondary: null, valid: false, raw }

  const tokens = raw.split(/[^0-9]+/).filter((token) => token.length >= 9)
  if (tokens.length >= 2) {
    const primary = normalizeOnePhone(tokens[0])
    const secondary = normalizeOnePhone(tokens[1])
    if (primary) {
      return {
        phone: primary,
        secondary: secondary ?? null,
        valid: true,
        raw,
      }
    }
  }

  const phone = normalizeOnePhone(raw)
  return { phone: phone ?? '', secondary: null, valid: phone !== null, raw }
}

function normalizeGender(value: Cell): { gender: 'M' | 'F' | 'O'; known: boolean } {
  const text = normalizeName(cellText(value))
  if (text === 'nam' || text === 'm' || text === 'male') return { gender: 'M', known: true }
  if (text === 'nu' || text === 'nữ' || text === 'f' || text === 'female') {
    return { gender: 'F', known: true }
  }
  return { gender: 'O', known: text === '' || text === 'khac' || text === 'other' }
}

function parseNumber(value: Cell): number | null {
  if (isEmptyCell(value)) return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  const text = cellText(value).replace(',', '.')
  if (/^plano$/i.test(text) || /^ds$/i.test(text)) return 0
  const match = text.match(/[-+]?\d+(?:\.\d+)?/)
  if (!match) return null
  const parsed = Number(match[0])
  return Number.isFinite(parsed) ? parsed : null
}

function parseInteger(value: Cell): number | null {
  const num = parseNumber(value)
  return num === null ? null : Math.trunc(num)
}

function mapLensType(value: Cell): string | null {
  const key = normKey(cellText(value))
  const map: Record<string, string> = {
    svglasses: 'SV_Glasses',
    bifocal: 'Bifocal',
    progressive: 'Progressive',
    myopiaconrol: 'Myopia_Control',
    myopiacontrol: 'Myopia_Control',
    svcontact: 'SV_Contact',
    progressivecontact: 'Progressive_Contact',
    orthok: 'Ortho_K',
    orthokeratology: 'Ortho_K',
    other: 'Other',
  }
  return map[key] ?? null
}

/* ------------------------------------------------------------------ */
/* VA                                                                 */
/* ------------------------------------------------------------------ */

interface VaResult {
  value: string
  inferred: boolean
  raw?: string
}

function recoverVa(
  value: Cell,
  field: string,
  legacyId: string,
  exceptions: ExceptionRow[],
): VaResult {
  if (isEmptyCell(value)) return { value: '', inferred: false }

  if (typeof value === 'string') {
    const text = value.trim()
    const fullDate =
      /^\d{4}-\d{2}-\d{2}/.test(text) || /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(text)
    if (!fullDate) return { value: text, inferred: false }
  }

  const date = asDate(value)
  if (!date) {
    return { value: cellText(value), inferred: false }
  }

  const raw = date.toISOString()
  const day = date.getUTCDate()
  const month = date.getUTCMonth() + 1

  let inferred = ''
  if (month === 10 && day >= 1 && day <= 10) inferred = `${day}/10`
  else if (day === 10 && month >= 1 && month <= 10) inferred = `${month}/10`

  if (inferred) return { value: inferred, inferred: true, raw }

  exceptions.push({
    collection: 'encounters',
    legacyId,
    field,
    issue: 'va_ambiguous_date',
    detail: raw.slice(0, 10),
    action: 'Đối chiếu Sheet gốc, nhập tay VA; không tự đoán',
  })
  return { value: `[Cần đối chiếu: ${raw.slice(0, 10)}]`, inferred: false, raw }
}

/* ------------------------------------------------------------------ */
/* Bệnh nhân                                                           */
/* ------------------------------------------------------------------ */

function buildPatients(
  table: Table,
  asOf: string,
  asOfTs: string,
  exceptions: ExceptionRow[],
): PatientPlan[] {
  const plans: PatientPlan[] = []

  for (const row of table.rows) {
    const legacyId = cellText(getCell(row, 'Patient_ID', 'PatientId', 'ID'))
    if (!legacyId) {
      exceptions.push({
        collection: 'patients',
        legacyId: '(trống)',
        field: 'Patient_ID',
        issue: 'missing_legacy_id',
        detail: 'Dòng Patients không có Patient_ID',
        action: 'Bổ sung legacy ID trước khi import',
      })
      continue
    }

    const fullName = cellText(getCell(row, 'Full_Name', 'FullName', 'Name'))
    if (!fullName) {
      exceptions.push({
        collection: 'patients',
        legacyId,
        field: 'Full_Name',
        issue: 'missing_full_name',
        detail: 'Tên trống',
        action: 'Bổ sung tên trước khi import; để null, không tự điền',
      })
    }

    const dob = isoDateVn(getCell(row, 'DOB', 'DateOfBirth', 'BirthDate'))
    if (!dob) {
      exceptions.push({
        collection: 'patients',
        legacyId,
        field: 'DOB',
        issue: 'missing_or_invalid_dob',
        detail: 'Ngày sinh trống/không đọc được',
        action: 'Bổ sung ngày sinh trước khi import; để null, không tự điền',
      })
    }

    const phone = normalizePhone(getCell(row, 'Phone_Hash', 'Phone', 'PhoneNumber'))
    if (!phone.valid) {
      exceptions.push({
        collection: 'patients',
        legacyId,
        field: 'Phone_Hash',
        issue: 'invalid_phone',
        detail: 'SĐT không chuẩn hóa được (không in raw để tránh PII)',
        action: 'Chuẩn hóa SĐT 10 số bắt đầu 0 trước khi import; để null',
      })
    }

    const rawGender = cellText(getCell(row, 'Gender', 'Sex'))
    const gender = normalizeGender(rawGender)
    const patientGender = rawGender && gender.known ? gender.gender : null
    if (!rawGender || !gender.known) {
      exceptions.push({
        collection: 'patients',
        legacyId,
        field: 'Gender',
        issue: 'unknown_gender',
        detail: rawGender ? 'Giá trị giới tính không nhận diện' : 'Giới tính trống',
        action: 'Xác nhận giới tính trước khi import; để null, không tự map O',
      })
    }

    const patientCode = `CV-${shortHash(legacyId)}`
    const guardianRequired = dob ? monthsBetween(dob, asOf) < 72 : false
    if (guardianRequired) {
      exceptions.push({
        collection: 'patients',
        legacyId,
        field: 'guardian',
        issue: 'missing_guardian_required',
        detail: 'Trẻ < 72 tháng nhưng nguồn không có dữ liệu người giám hộ',
        action: 'Bổ sung guardian (tên/quan hệ/SĐT) trước khi import; Rules sẽ chặn nếu thiếu',
      })
    }

    const createdAt = isoTimestamp(
      getCell(row, 'Created_At', 'CreatedAt', 'Created'),
      asOfTs,
    )
    const doc: PlannedDoc = {
      collection: 'patients',
      id: hashId('pat', legacyId),
      legacyId,
      data: {
        patientCode,
        legacyPatientId: legacyId,
        fullName: fullName || null,
        fullNameNormalized: fullName ? normalizeName(fullName) : null,
        dob: dob || null,
        gender: patientGender,
        phone: phone.valid ? phone.phone : null,
        secondaryPhone: phone.valid ? phone.secondary : null,
        nationalId: null,
        address: null,
        guardian: null,
        guardianRequired,
        allergies: '',
        medicalHistory: null,
        legacyChiefComplaint:
          cellText(getCell(row, 'Chief_Complaint', 'ChiefComplaint')) || null,
        createdAt,
        updatedAt: createdAt,
        createdBy: 'migration',
      },
    }

    plans.push({
      doc,
      legacyId,
      fullName,
      dob,
      phone: phone.valid ? phone.phone : null,
      gender: patientGender,
      patientCode,
    })
  }

  // Trùng tên + DOB khác SĐT: không tự gộp/tách, chỉ báo.
  const groups = new Map<string, PatientPlan[]>()
  for (const patient of plans) {
    const key = `${normalizeName(patient.fullName)}|${patient.dob}`
    const list = groups.get(key) ?? []
    list.push(patient)
    groups.set(key, list)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const distinctPhones = new Set(group.map((patient) => patient.phone))
    for (const patient of group) {
      exceptions.push({
        collection: 'patients',
        legacyId: patient.legacyId,
        field: 'Patient_ID',
        issue:
          distinctPhones.size > 1
            ? 'duplicate_patient_name_dob'
            : 'duplicate_patient_record_same_phone',
        detail: `Trùng tên+DOB với ${group
          .filter((other) => other.legacyId !== patient.legacyId)
          .map((other) => other.legacyId)
          .join(', ')}; giữ nguyên cả ${group.length} hồ sơ`,
        action: 'Bác sĩ xác nhận tách/gộp thủ công trước khi import',
      })
    }
  }

  return plans
}

/* ------------------------------------------------------------------ */
/* Thuốc                                                               */
/* ------------------------------------------------------------------ */

interface UsageSplit {
  dosage: string
  frequency: string
  instruction: string
  reason: string
}

function cleanInstruction(input: string): string {
  return input
    .replace(/\s+/g, ' ')
    .replace(/\s*[,;.]\s*(?=[,;.]|$)/g, '')
    .replace(/^[\s,;.:\-–]+|[\s,;.:\-–]+$/g, '')
    .trim()
}

function splitDefaultUsage(rawValue: Cell): UsageSplit {
  const raw = cellText(rawValue)
  if (!raw) {
    return {
      dosage: '',
      frequency: '',
      instruction: '',
      reason: 'Default_Usage trống',
    }
  }

  let remaining = raw
  const dosagePatterns: RegExp[] = [
    /(\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?\s*(?:giọt|viên|gói|miếng|tép|ống|cm|dải)(?:\s*\/\s*(?:lần|mắt|ngày))?)/i,
    /(tra\s+mắt|tra\s+mỡ|đánh\s+bờ\s+mi|đeo\s+chườm)/i,
  ]
  const frequencyPatterns: RegExp[] = [
    /(\d+(?:\s*[-–]\s*\d+)?\s*lần\s*\/\s*ngày)/i,
    /(\d+\s*(?:lần)?\s*\/\s*ngày)/i,
    /(\d+\s*lần\s*(?:mỗi\s*)?ngày)/i,
    /(mỗi\s+\d+\s+giờ)/i,
    /(\d+\s+giờ\s*\/\s*ngày)/i,
    /((?:sáng|trưa|chiều|tối)(?:\s*[-–,]\s*(?:sáng|trưa|chiều|tối))?)/i,
    /(trước\s+ngủ\s+trưa\s*,?\s*tối)/i,
    /(hàng\s+ngày|mỗi\s+ngày)/i,
  ]

  let dosage = ''
  for (const pattern of dosagePatterns) {
    const match = remaining.match(pattern)
    if (match) {
      dosage = match[1].replace(/\s+/g, ' ').trim()
      remaining = remaining.replace(match[0], ' ')
      break
    }
  }

  let frequency = ''
  for (const pattern of frequencyPatterns) {
    const match = remaining.match(pattern)
    if (match) {
      frequency = match[1].replace(/\s+/g, ' ').trim()
      remaining = remaining.replace(match[0], ' ')
      break
    }
  }

  let reason = ''
  const frequencyHits = (raw.match(/lần\s*\/\s*ngày/gi) ?? []).length
  if (!dosage) reason = 'Thiếu lượng dùng'
  else if (!frequency) reason = 'Thiếu tần suất'
  else if (frequencyHits > 1) reason = 'Nhiều phác đồ/tần suất trong 1 chuỗi'
  else if (/ngày\s*\d+\s*[-–]\s*\d+\s*:/i.test(raw)) reason = 'Phác đồ chia ngày'

  return {
    dosage,
    frequency,
    instruction: cleanInstruction(remaining.replace(/^(nhỏ|tra|uống|đeo|dùng)\s+/i, '')),
    reason,
  }
}

function buildMedicines(
  table: Table,
  asOfTs: string,
  exceptions: ExceptionRow[],
): MedicinePlan[] {
  const plans: MedicinePlan[] = []
  const byLegacyId = new Map<string, number>()

  for (const row of table.rows) {
    const legacyId = cellText(getCell(row, 'Medicine_ID', 'MedicineId', 'ID'))
    if (!legacyId) {
      exceptions.push({
        collection: 'medicines',
        legacyId: '(trống)',
        field: 'Medicine_ID',
        issue: 'missing_legacy_id',
        detail: 'Dòng Medicines không có Medicine_ID',
        action: 'Bổ sung mã thuốc trước khi import',
      })
      continue
    }

    const occurrence = byLegacyId.get(legacyId) ?? 0
    byLegacyId.set(legacyId, occurrence + 1)

    const name = cellText(getCell(row, 'Medicine_Name', 'MedicineName', 'Name'))
    const activeIngredient = cellText(
      getCell(row, 'Active_Ingredient', 'ActiveIngredient', 'Ingredient'),
    )
    const unit = cellText(getCell(row, 'Unit', 'Đơn vị', 'DonVi'))
    const rawUsage = getCell(row, 'Default_Usage', 'DefaultUsage', 'Usage')
    const split = splitDefaultUsage(rawUsage)
    // Quyết định 7A: parser chỉ tách câu, không bảo đảm liều/tần suất đúng lâm sàng
    // => mọi thuốc import (đủ 61/61) đều cần rà tay trên app.
    const needsReview = true

    if (!name) {
      exceptions.push({
        collection: 'medicines',
        legacyId,
        field: 'Medicine_Name',
        issue: 'missing_medicine_name',
        detail: 'Tên thuốc trống',
        action: 'Bổ sung trước khi import',
      })
    }
    if (!unit) {
      exceptions.push({
        collection: 'medicines',
        legacyId,
        field: 'Unit',
        issue: 'missing_unit',
        detail: 'Đơn vị trống',
        action: 'Bổ sung trước khi import',
      })
    }

    const docId = hashId('med', `${legacyId}#${occurrence}`)
    const doc: PlannedDoc = {
      collection: 'medicines',
      id: docId,
      legacyId,
      data: {
        legacyMedicineId: legacyId,
        name,
        nameNormalized: normalizeName(name),
        activeIngredient,
        unit,
        defaultDosage: split.dosage,
        defaultFrequency: split.frequency,
        defaultInstruction: split.instruction,
        needsReview,
        legacyRawUsage: cellText(rawUsage),
        active: true,
        updatedAt: asOfTs,
      },
    }

    plans.push({
      doc,
      legacyId,
      name,
      unit,
      rawUsage: cellText(rawUsage),
      defaultDosage: split.dosage,
      defaultFrequency: split.frequency,
      defaultInstruction: split.instruction,
      activeIngredient,
      needsReview,
      reviewReason: split.reason,
    })
  }

  for (const [legacyId, count] of byLegacyId) {
    if (count < 2) continue
    exceptions.push({
      collection: 'medicines',
      legacyId,
      field: 'Medicine_ID',
      issue: 'duplicate_medicine_legacy_id',
      detail: `${count} dòng cùng Medicine_ID; đã sinh ${count} doc ID riêng theo thứ tự`,
      action: 'Bác sĩ xác nhận đây là các sản phẩm khác nhau hay trùng dữ liệu',
    })
  }

  return plans
}

/* ------------------------------------------------------------------ */
/* Lịch hẹn + slot_counters                                            */
/* ------------------------------------------------------------------ */

interface RawAppointment {
  legacyId: string
  docId: string
  guestName: string
  guestPhone: string | null
  scheduledDate: string
  scheduledSlot: string
  notes: string
  createdAt: string
}

function buildRawAppointments(
  table: Table | null,
  asOfTs: string,
  exceptions: ExceptionRow[],
): RawAppointment[] {
  if (!table) return []
  const result: RawAppointment[] = []

  for (const row of table.rows) {
    const legacyId = cellText(getCell(row, 'Appointment_ID', 'AppointmentId', 'ID'))
    if (!legacyId) {
      exceptions.push({
        collection: 'appointments',
        legacyId: '(trống)',
        field: 'Appointment_ID',
        issue: 'missing_legacy_id',
        detail: 'Dòng Appointments không có Appointment_ID',
        action: 'Bổ sung trước khi import',
      })
      continue
    }

    const phone = normalizePhone(getCell(row, 'Phone', 'Phone_Hash'))
    if (!phone.valid) {
      exceptions.push({
        collection: 'appointments',
        legacyId,
        field: 'Phone',
        issue: 'invalid_phone',
        detail: 'SĐT không chuẩn hóa được (không in raw để tránh PII)',
        action: 'Không thể ghép bệnh nhân theo SĐT; để guestPhone = null',
      })
    }

    const scheduledDate = isoDateVn(
      getCell(row, 'Scheduled_Date', 'ScheduledDate', 'Date'),
    )
    const slotText = cellText(getCell(row, 'Scheduled_Time', 'ScheduledTime', 'Time'))
    const slotMatch = slotText.match(/(\d{1,2}):(\d{2})/)
    const scheduledSlot = slotMatch
      ? `${slotMatch[1].padStart(2, '0')}:${slotMatch[2]}`
      : ''

    if (!scheduledDate || !scheduledSlot) {
      exceptions.push({
        collection: 'appointments',
        legacyId,
        field: 'Scheduled_Date/Scheduled_Time',
        issue: 'invalid_schedule',
        detail: `${scheduledDate || '(trống)'} ${slotText}`.trim(),
        action: 'Sửa ngày/giờ hẹn trước khi import',
      })
      continue
    }

    result.push({
      legacyId,
      docId: hashId('appt', legacyId),
      guestName: cellText(getCell(row, 'Patient_Name', 'PatientName', 'GuestName')),
      guestPhone: phone.valid ? phone.phone : null,
      scheduledDate,
      scheduledSlot,
      notes: cellText(getCell(row, 'Notes', 'Note')),
      createdAt: isoTimestamp(legacyId, asOfTs),
    })
  }

  return result
}

/* ------------------------------------------------------------------ */
/* Encounters                                                          */
/* ------------------------------------------------------------------ */

function parseDiagnoses(rawValue: Cell): Array<{ code: string; name: string; eye: string }> {
  const raw = cellText(rawValue)
  if (!raw) return []

  return raw
    .split(/;\s*|\s*\/\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const coded = part.match(/^([A-Z]\d{2}(?:\.\d+)?)\s*[:-]\s*(.+)$/i)
      const code = coded ? coded[1].toUpperCase() : ''
      const name = (coded ? coded[2] : part).trim()
      const lower = normalizeName(name)
      const hasRight = /mat phai|mp\b/.test(lower)
      const hasLeft = /mat trai|mt\b/.test(lower)
      const hasBoth = /hai mat|2 mat|ca hai/.test(lower)
      const eye = hasBoth || (hasRight && hasLeft) ? 'OU' : hasRight ? 'OD' : hasLeft ? 'OS' : 'OU'
      return { code, name, eye }
    })
}

function buildEncounters(
  table: Table,
  patients: PatientPlan[],
  appointments: RawAppointment[],
  refractionEncounterIds: Set<string>,
  prescriptionEncounterIds: Set<string>,
  finalVaByEncounter: Map<string, { od: string; os: string }>,
  asOfTs: string,
  exceptions: ExceptionRow[],
): {
  encounters: EncounterPlan[]
  appointmentLinks: Map<string, string[]>
  bcvaFromFinalRxCount: number
  internalNoteCount: number
  vaInferred: number
} {
  const patientByLegacy = new Map(patients.map((patient) => [patient.legacyId, patient]))
  const appointmentByLegacy = new Map(
    appointments.map((appointment) => [appointment.legacyId, appointment]),
  )
  const appointmentDates = appointments.map((appointment) => ({
    appointment,
    time: asDate(appointment.legacyId)?.getTime() ?? Number.NaN,
  }))

  const hasBcvaColumns =
    hasColumn(table, 'VA_BC_OD') || hasColumn(table, 'VA_BC_OS')
  const encounters: EncounterPlan[] = []
  const appointmentLinks = new Map<string, string[]>()
  let bcvaFromFinalRxCount = 0
  let vaInferred = 0
  let internalNoteCount = 0

  for (const row of table.rows) {
    const legacyId = cellText(getCell(row, 'Encounter_ID', 'EncounterId', 'ID'))
    if (!legacyId) {
      exceptions.push({
        collection: 'encounters',
        legacyId: '(trống)',
        field: 'Encounter_ID',
        issue: 'missing_legacy_id',
        detail: 'Dòng Encounters không có Encounter_ID',
        action: 'Bổ sung trước khi import',
      })
      continue
    }

    const patientLegacyId = cellText(getCell(row, 'Patient_ID', 'PatientId'))
    const patient = patientByLegacy.get(patientLegacyId)
    if (!patient) {
      exceptions.push({
        collection: 'encounters',
        legacyId,
        field: 'Patient_ID',
        issue: 'encounter_orphan_patient',
        detail: `Không tìm thấy patient ${patientLegacyId || '(trống)'}`,
        action: 'Ghép bệnh nhân hoặc bỏ khỏi import sau khi duyệt',
      })
      continue
    }

    const visitDate = isoDateVn(getCell(row, 'Date', 'Visit_Date', 'VisitDate'))
    if (!visitDate) {
      exceptions.push({
        collection: 'encounters',
        legacyId,
        field: 'Date',
        issue: 'missing_or_invalid_visit_date',
        detail: 'Ngày khám trống/không đọc được',
        action: 'Sửa ngày khám trước khi import',
      })
      continue
    }

    const statusRaw = normalizeName(cellText(getCell(row, 'Status', 'Trang_Thai')))
    let status: EncounterPlan['status'] = null
    if (statusRaw === 'completed' || statusRaw === 'done' || statusRaw === 'hoanthanh') {
      status = 'completed'
    } else if (statusRaw === 'cancelled' || statusRaw === 'canceled' || statusRaw === 'dahuy') {
      status = 'cancelled'
    } else if (
      statusRaw === 'examining' ||
      statusRaw === 'inprogress' ||
      statusRaw === 'dang kham'
    ) {
      status = 'in_progress'
    } else {
      exceptions.push({
        collection: 'encounters',
        legacyId,
        field: 'Status',
        issue: 'unknown_encounter_status',
        detail: cellText(getCell(row, 'Status')) || '(trống)',
        action: 'Xác nhận trạng thái trước khi import; để null, không tự map in_progress',
      })
    }

    const flags: string[] = []
    const rawVa: Record<string, string> = {}
    const readVa = (field: string, ...names: string[]): string => {
      const result = recoverVa(getCell(row, ...names), field, legacyId, exceptions)
      if (result.inferred) {
        vaInferred += 1
        flags.push('va_inferred_from_date')
        if (result.raw) rawVa[field] = result.raw
      }
      return result.value
    }

    const ucOd = readVa('ucOd', 'VA_UC_OD', 'VA_OD')
    const ucOs = readVa('ucOs', 'VA_UC_OS', 'VA_OS')
    const ccOd = readVa('ccOd', 'VA_CC_OD')
    const ccOs = readVa('ccOs', 'VA_CC_OS')
    const phOd = readVa('phOd', 'VA_PH_OD')
    const phOs = readVa('phOs', 'VA_PH_OS')
    let bcOd = readVa('bcOd', 'VA_BC_OD')
    let bcOs = readVa('bcOs', 'VA_BC_OS')
    let bcSource: 'manual' | 'finalRx' = 'manual'

    if (!hasBcvaColumns) {
      const finalVa = finalVaByEncounter.get(legacyId)
      if (finalVa && (finalVa.od || finalVa.os)) {
        bcOd = finalVa.od
        bcOs = finalVa.os
        bcSource = 'finalRx'
        bcvaFromFinalRxCount += 1
      }
    }

    if (flags.length > 0) {
      // Số ca mơ hồ lấy từ exceptions (va_ambiguous_date) khi tổng hợp.
    }

    const iopOd = parseNumber(getCell(row, 'IOP_OD', 'IOPOd'))
    const iopOs = parseNumber(getCell(row, 'IOP_OS', 'IOPOs'))
    if (iopOd !== null && (iopOd < 0 || iopOd > 80)) {
      exceptions.push({
        collection: 'encounters',
        legacyId,
        field: 'IOP_OD',
        issue: 'iop_out_of_range',
        detail: String(iopOd),
        action: 'Đối chiếu nhãn áp; không tự sửa',
      })
    }
    if (iopOs !== null && (iopOs < 0 || iopOs > 80)) {
      exceptions.push({
        collection: 'encounters',
        legacyId,
        field: 'IOP_OS',
        issue: 'iop_out_of_range',
        detail: String(iopOs),
        action: 'Đối chiếu nhãn áp; không tự sửa',
      })
    }

    const physicalExam = cellText(
      getCell(row, 'Physical_Examination', 'PhysicalExamination'),
    )
    let otherFindings = physicalExam
    if (otherFindings.length > 2000) {
      exceptions.push({
        collection: 'encounters',
        legacyId,
        field: 'exam.otherFindings',
        issue: 'other_findings_over_2000_chars',
        detail: `${otherFindings.length} ký tự (đã giữ 2000 ký tự đầu trong plan)`,
        action: 'Rút gọn hoặc tách trước khi import; không tự cắt âm thầm',
      })
      otherFindings = otherFindings.slice(0, 2000)
    }

    // Theo chốt §7.4 ngày 6/12/2026: ghi chú/xử trí cũ đổ vào
    // internalDoctorNote (không in, không lên Portal). treatmentPlan để "".
    let internalDoctorNote = cellText(
      getCell(row, 'Treatment_Plan', 'TreatmentPlan', 'Doctor_Note', 'DoctorNote'),
    )
    if (internalDoctorNote.length > 2000) {
      exceptions.push({
        collection: 'encounters',
        legacyId,
        field: 'internalDoctorNote',
        issue: 'doctor_note_over_2000_chars',
        detail: `${internalDoctorNote.length} ký tự (đã giữ 2000 ký tự đầu trong plan)`,
        action: 'Rút gọn trước khi import',
      })
      internalDoctorNote = internalDoctorNote.slice(0, 2000)
    }
    if (internalDoctorNote) internalNoteCount += 1

    const oldAppointmentId = cellText(
      getCell(row, 'Appointment_ID', 'AppointmentId'),
    )
    let matchedAppointment: RawAppointment | null = null
    if (oldAppointmentId) {
      matchedAppointment = appointmentByLegacy.get(oldAppointmentId) ?? null
      if (!matchedAppointment) {
        const oldTime = asDate(oldAppointmentId)?.getTime() ?? Number.NaN
        if (Number.isFinite(oldTime)) {
          const candidates = appointmentDates.filter(
            (item) =>
              Number.isFinite(item.time) && Math.abs(item.time - oldTime) <= 5000,
          )
          if (candidates.length === 1) {
            matchedAppointment = candidates[0].appointment
          } else if (candidates.length > 1) {
            exceptions.push({
              collection: 'encounters',
              legacyId,
              field: 'Appointment_ID',
              issue: 'ambiguous_appointment_match',
              detail: `${candidates.length} lịch hẹn trong ±5 giây`,
              action: 'Ghép tay trước khi import',
            })
          }
        }
      }
      if (!matchedAppointment) {
        exceptions.push({
          collection: 'encounters',
          legacyId,
          field: 'Appointment_ID',
          issue: 'encounter_appointment_not_found',
          detail: oldAppointmentId,
          action: 'Kiểm tra lịch hẹn; encounter vẫn giữ appointmentId = null',
        })
      }
    }

    const docId = hashId('enc', legacyId)
    const encounterCode = `ENC-${visitDate.replace(/-/g, '')}-${shortHash(legacyId, 4)}`
    const patientAgeMonths = patient.dob ? monthsBetween(patient.dob, visitDate) : 0
    const createdAt = isoTimestamp(getCell(row, 'Date', 'Visit_Date'), asOfTs)
    const completedAt = status === 'completed' ? createdAt : null

    const data: Record<string, unknown> = {
      encounterCode,
      legacyEncounterId: legacyId,
      patientId: patient.doc.id,
      patientSnapshot: {
        fullName: patient.fullName,
        dob: patient.dob,
        phone: patient.phone,
        gender: patient.gender,
        patientCode: patient.patientCode,
      },
      appointmentId: matchedAppointment?.docId ?? null,
      visitDate,
      queueOrder: asDate(getCell(row, 'Date', 'Visit_Date'))?.getTime() ?? 0,
      version: 1,
      status,
      chiefComplaint: cellText(getCell(row, 'Chief_Complaint', 'ChiefComplaint')),
      hpi: cellText(
        getCell(row, 'History_Of_Present_Illness', 'HistoryOfPresentIllness', 'HPI'),
      ),
      history: cellText(getCell(row, 'Medical_History', 'MedicalHistory')),
      va: {
        ucOd,
        ucOs,
        ccOd,
        ccOs,
        phOd,
        phOs,
        bcOd,
        bcOs,
        bcVaSource: { od: bcSource, os: bcSource },
      },
      iop: {
        od: iopOd,
        os: iopOs,
        method: cellText(getCell(row, 'IOP_Time', 'IOP_Method')) ? 'legacy' : '',
      },
      exam: {
        od: {
          eyelidLacrimal: '',
          conjunctiva: '',
          cornea: '',
          anteriorChamber: '',
          irisPupil: '',
          lens: '',
          vitreous: '',
          fundus: '',
          motilityOrbit: '',
        },
        os: {
          eyelidLacrimal: '',
          conjunctiva: '',
          cornea: '',
          anteriorChamber: '',
          irisPupil: '',
          lens: '',
          vitreous: '',
          fundus: '',
          motilityOrbit: '',
        },
        otherFindings,
      },
      diagnoses: parseDiagnoses(getCell(row, 'Diagnosis')),
      treatmentPlan: '',
      internalDoctorNote,
      weightKg: null,
      patientAgeMonths,
      followUpDate: null,
      hasRefraction: refractionEncounterIds.has(legacyId),
      hasPrescription: prescriptionEncounterIds.has(legacyId),
      createdBy: 'migration',
      updatedBy: 'migration',
      createdAt,
      updatedAt: createdAt,
      completedAt,
    }

    if (flags.length > 0) data.dataQualityFlags = Array.from(new Set(flags))
    if (Object.keys(rawVa).length > 0) data.legacyRawVa = rawVa

    const doc: PlannedDoc = { collection: 'encounters', id: docId, legacyId, data }
    encounters.push({
      doc,
      legacyId,
      patientLegacyId,
      patientId: patient.doc.id,
      visitDate,
      status,
      patientAgeMonths,
      weightKg: null,
    })

    if (matchedAppointment) {
      const links = appointmentLinks.get(matchedAppointment.legacyId) ?? []
      links.push(docId)
      appointmentLinks.set(matchedAppointment.legacyId, links)
    }
  }

  exceptions.push({
    collection: 'encounters',
    legacyId: '(tổng hợp)',
    field: 'va',
    issue: 'va_inferred_summary',
    detail: `${vaInferred} trường VA khôi phục từ Date; ${countRows(
      exceptions,
      'va_ambiguous_date',
    )} ca mơ hồ`,
    action: 'Đã gắn dataQualityFlags + legacyRawVa trên doc tương ứng',
  })

  return {
    encounters,
    appointmentLinks,
    bcvaFromFinalRxCount,
    internalNoteCount,
    vaInferred,
  }
}

/* ------------------------------------------------------------------ */
/* Khúc xạ                                                             */
/* ------------------------------------------------------------------ */

interface RefractionDocPlan {
  doc: PlannedDoc
  legacyId: string
  recordType: 'old' | 'objective' | 'final'
  encounterLegacyId: string
}

interface AddAudit {
  legacyId: string
  recordType: string
  raw: string
  addOd: number | null
  addOs: number | null
  note: string
}

function parseAddValue(
  value: Cell,
  legacyId: string,
  field: string,
  exceptions: ExceptionRow[],
): { addOd: number | null; addOs: number | null } {
  if (isEmptyCell(value)) return { addOd: null, addOs: null }
  const text = cellText(value)

  const numbers = text.match(/[-+]?\d+(?:[.,]\d+)?/g) ?? []
  const leftover = text.replace(/[-+]?\d+(?:[.,]\d+)?/g, '').replace(/[\s,;/]/g, '')

  if (numbers.length > 1 || leftover.length > 0) {
    exceptions.push({
      collection: 'refractions',
      legacyId,
      field,
      issue: 'add_complex_value',
      detail: text,
      action: 'Bác sĩ tách addOd/addOs tay; không tự suy đoán',
    })
    return { addOd: null, addOs: null }
  }

  const num = parseNumber(text)
  if (num === null || num === 0) return { addOd: null, addOs: null }
  if (num < 0.5 || num > 4) {
    exceptions.push({
      collection: 'refractions',
      legacyId,
      field,
      issue: 'add_out_of_range',
      detail: text,
      action: 'Đối chiếu ADD 0.50–4.00; không tự sửa',
    })
    return { addOd: null, addOs: null }
  }
  return { addOd: num, addOs: num }
}

function eyeRx(
  row: Record<string, Cell>,
  prefix: 'OD' | 'OS',
  legacyId: string,
  exceptions: ExceptionRow[],
): { sph: number | null; cyl: number | null; axis: number | null } {
  const sphRaw = getCell(row, `Sph_${prefix}`, `SPH_${prefix}`)
  const cylRaw = getCell(row, `Cyl_${prefix}`, `CYL_${prefix}`)
  const axisRaw = getCell(row, `Axis_${prefix}`, `AXIS_${prefix}`)
  const sph = parseNumber(sphRaw)
  const cyl = parseNumber(cylRaw)
  const axis = parseInteger(axisRaw)

  if (cyl !== null && (cyl < -6 || cyl > 6)) {
    exceptions.push({
      collection: 'refractions',
      legacyId,
      field: `cyl${prefix}`,
      issue: 'cyl_out_of_range',
      detail: String(cyl),
      action: 'Đối chiếu CYL; không tự sửa',
    })
  }
  if (axis !== null && (axis < 0 || axis > 180)) {
    exceptions.push({
      collection: 'refractions',
      legacyId,
      field: `axis${prefix}`,
      issue: 'axis_out_of_range',
      detail: String(axis),
      action: 'Đối chiếu AXIS; không tự sửa',
    })
  }
  return { sph, cyl, axis }
}

function emptyEye(): { sph: number | null; cyl: number | null; axis: number | null } {
  return { sph: null, cyl: null, axis: null }
}

function emptyOldRx(): Record<string, unknown> {
  return {
    od: emptyEye(),
    os: emptyEye(),
    addOd: null,
    addOs: null,
    pd: null,
    pdNear: null,
  }
}

function emptyFinalRx(): Record<string, unknown> {
  return {
    od: emptyEye(),
    os: emptyEye(),
    addOd: null,
    addOs: null,
    pdFar: null,
    pdNear: null,
    vaOd: '',
    vaOs: '',
    prism: null,
  }
}

function mapRecordType(value: Cell): 'old' | 'objective' | 'final' | null {
  const key = normKey(cellText(value))
  if (key === 'oldrx') return 'old'
  if (key === 'finalrx') return 'final'
  if (key === 'objective') return 'objective'
  return null
}

/**
 * migrate-002: MỖI DÒNG nguồn Refractions = 1 document riêng (7 dòng → 7 doc).
 * Doc chỉ chứa đúng tầng khúc xạ của dòng đó (`recordType`), không trộn 3 tầng.
 * Doc ID lấy từ ID dòng nếu nguồn có; nếu không thì encounter legacy + tầng +
 * chỉ số dòng (idempotent khi chạy lại cùng file nguồn).
 */
function buildRefractions(
  table: Table | null,
  encounters: EncounterPlan[],
  asOfTs: string,
  exceptions: ExceptionRow[],
): {
  docs: RefractionDocPlan[]
  finalVaByEncounter: Map<string, { od: string; os: string }>
  vaInferred: number
  addAudit: AddAudit[]
} {
  const finalVaByEncounter = new Map<string, { od: string; os: string }>()
  if (!table) {
    return { docs: [], finalVaByEncounter, vaInferred: 0, addAudit: [] }
  }

  const encounterByLegacy = new Map(
    encounters.map((encounter) => [encounter.legacyId, encounter]),
  )
  const hasAddOd = hasColumn(table, 'ADD_OD')
  const hasAddOs = hasColumn(table, 'ADD_OS')
  const docs: RefractionDocPlan[] = []
  let vaInferred = 0
  const addAudit: AddAudit[] = []

  for (const [index, row] of table.rows.entries()) {
    const rowNumber = index + 1
    const encounterLegacyId = cellText(getCell(row, 'Encounter_ID', 'EncounterId'))
    if (!encounterLegacyId) {
      exceptions.push({
        collection: 'refractions',
        legacyId: `(dòng ${rowNumber})`,
        field: 'Encounter_ID',
        issue: 'missing_legacy_id',
        detail: 'Dòng Refractions không có Encounter_ID',
        action: 'Bổ sung trước khi import',
      })
      continue
    }

    const encounter = encounterByLegacy.get(encounterLegacyId)
    if (!encounter) {
      exceptions.push({
        collection: 'refractions',
        legacyId: `${encounterLegacyId}#dòng-${rowNumber}`,
        field: 'Encounter_ID',
        issue: 'refraction_orphan_encounter',
        detail: `Không tìm thấy encounter ${encounterLegacyId}`,
        action: 'Ghép encounter hoặc loại khỏi import sau khi duyệt',
      })
      continue
    }

    const recordTypeRaw = cellText(getCell(row, 'Record_Type', 'RecordType', 'Type'))
    const recordType = mapRecordType(getCell(row, 'Record_Type', 'RecordType', 'Type'))
    if (!recordType) {
      exceptions.push({
        collection: 'refractions',
        legacyId: `${encounterLegacyId}#dòng-${rowNumber}`,
        field: 'Record_Type',
        issue: 'unknown_refraction_record_type',
        detail: recordTypeRaw || '(trống)',
        action: 'Bổ sung/ánh xạ Record_Type trước khi import',
      })
      continue
    }

    const rowLegacyId = cellText(getCell(row, 'Refraction_ID', 'Record_ID', 'ID'))
    const legacyId =
      rowLegacyId || `${encounterLegacyId}#${recordType}#${rowNumber}`
    const docKey = rowLegacyId
      ? `id:${rowLegacyId}`
      : `${encounterLegacyId}#${recordType}#${rowNumber}`

    const lensType = mapLensType(getCell(row, 'Lens_Type', 'LensType'))
    if (!lensType) {
      exceptions.push({
        collection: 'refractions',
        legacyId,
        field: 'Lens_Type',
        issue: 'lens_type_missing',
        detail: `Tầng ${recordType} không có Lens_Type; để null, không tự map SV_Glasses`,
        action: 'Bác sĩ xác nhận loại tròng nếu tầng này cần; không tự điền',
      })
    }

    const instructions = cellText(getCell(row, 'Instructions', 'Instruction', 'Note'))
    const rowTimestamp = isoTimestamp(
      getCell(row, 'Timestamp', 'Updated_At', 'UpdatedAt'),
      asOfTs,
    )

    const addRaw = hasAddOd || hasAddOs
      ? `ADD_OD=${cellText(getCell(row, 'ADD_OD'))}; ADD_OS=${cellText(
          getCell(row, 'ADD_OS'),
        )}`
      : cellText(getCell(row, 'ADD'))
    const addExceptionCount = exceptions.length
    const addPair = hasAddOd || hasAddOs
      ? {
          addOd: parseAddValue(getCell(row, 'ADD_OD'), legacyId, 'ADD_OD', exceptions).addOd,
          addOs: parseAddValue(getCell(row, 'ADD_OS'), legacyId, 'ADD_OS', exceptions).addOs,
        }
      : parseAddValue(getCell(row, 'ADD'), legacyId, 'ADD', exceptions)
    const addNote =
      exceptions.length > addExceptionCount
        ? 'exception — cần tách tay'
        : addPair.addOd === null
          ? 'rỗng/0 → null hai mắt'
          : `map addOd=addOs=${addPair.addOd}`
    addAudit.push({
      legacyId,
      recordType: recordTypeRaw || '(trống)',
      raw: addRaw || '(rỗng)',
      addOd: addPair.addOd,
      addOs: addPair.addOs,
      note: addNote,
    })

    let oldRx = emptyOldRx()
    let finalRx = emptyFinalRx()
    let objective: Record<string, unknown> | null = null
    const flags: string[] = []
    const rawVa: Record<string, string> = {}

    if (recordType === 'old') {
      oldRx = {
        od: eyeRx(row, 'OD', legacyId, exceptions),
        os: eyeRx(row, 'OS', legacyId, exceptions),
        addOd: addPair.addOd,
        addOs: addPair.addOs,
        pd: parseNumber(getCell(row, 'PD')),
        pdNear: null,
      }
    } else if (recordType === 'final') {
      const vaOd = recoverVa(getCell(row, 'VA_OD'), 'finalRx.vaOd', legacyId, exceptions)
      const vaOs = recoverVa(getCell(row, 'VA_OS'), 'finalRx.vaOs', legacyId, exceptions)
      if (vaOd.inferred) {
        vaInferred += 1
        flags.push('va_inferred_from_date')
        if (vaOd.raw) rawVa['finalRx.vaOd'] = vaOd.raw
      }
      if (vaOs.inferred) {
        vaInferred += 1
        flags.push('va_inferred_from_date')
        if (vaOs.raw) rawVa['finalRx.vaOs'] = vaOs.raw
      }
      finalVaByEncounter.set(encounterLegacyId, { od: vaOd.value, os: vaOs.value })
      finalRx = {
        od: eyeRx(row, 'OD', legacyId, exceptions),
        os: eyeRx(row, 'OS', legacyId, exceptions),
        addOd: addPair.addOd,
        addOs: addPair.addOs,
        pdFar: parseNumber(getCell(row, 'PD')),
        pdNear: null,
        vaOd: vaOd.value,
        vaOs: vaOs.value,
        prism: null,
      }
    } else {
      objective = {
        method: 'other',
        od: eyeRx(row, 'OD', legacyId, exceptions),
        os: eyeRx(row, 'OS', legacyId, exceptions),
      }
    }

    const data: Record<string, unknown> = {
      encounterId: encounter.doc.id,
      patientId: encounter.patientId,
      visitDate: encounter.visitDate,
      recordType,
      version: 1,
      oldRx,
      objective,
      finalRx,
      lensType,
      lensTypeNote: '',
      contactLensSpec: null,
      instructions,
      optometristUid: 'migration',
      createdAt: rowTimestamp,
      updatedAt: rowTimestamp,
      updatedBy: 'migration',
    }
    if (flags.length > 0) data.dataQualityFlags = Array.from(new Set(flags))
    if (Object.keys(rawVa).length > 0) data.legacyRawVa = rawVa

    docs.push({
      doc: { collection: 'refractions', id: hashId('rx', docKey), legacyId, data },
      legacyId,
      recordType,
      encounterLegacyId,
    })
  }

  return { docs, finalVaByEncounter, vaInferred, addAudit }
}

/* ------------------------------------------------------------------ */
/* Đơn thuốc                                                           */
/* ------------------------------------------------------------------ */

function parseEyeFromUsage(raw: string): 'OD' | 'OS' | 'OU' | 'PO' | 'OTHER' {
  const text = normalizeName(raw)
  if (/uong|toan than|duong uong/.test(text)) return 'PO'
  const right = /mat phai|mp\b/.test(text)
  const left = /mat trai|mt\b/.test(text)
  if (right && !left) return 'OD'
  if (left && !right) return 'OS'
  if (/hai mat|moi mat|ca hai|2 mat|hai ben/.test(text)) return 'OU'
  return 'OTHER'
}

function parseDurationDays(raw: string): number {
  const match = raw.match(/(?:x|×)?\s*(\d+)\s*ngày/i)
  return match ? Number(match[1]) : 0
}

function buildPrescriptions(
  table: Table | null,
  encounters: EncounterPlan[],
  medicines: MedicinePlan[],
  asOfTs: string,
  exceptions: ExceptionRow[],
): { groups: PlannedDoc[]; groupCount: number } {
  if (!table) return { groups: [], groupCount: 0 }

  const encounterByLegacy = new Map(
    encounters.map((encounter) => [encounter.legacyId, encounter]),
  )
  const medicineByLegacy = new Map<string, MedicinePlan[]>()
  for (const medicine of medicines) {
    const list = medicineByLegacy.get(medicine.legacyId) ?? []
    list.push(medicine)
    medicineByLegacy.set(medicine.legacyId, list)
  }

  const byEncounter = new Map<string, Record<string, Cell>[]>()
  for (const row of table.rows) {
    const legacyId = cellText(getCell(row, 'Encounter_ID', 'EncounterId'))
    if (!legacyId) {
      exceptions.push({
        collection: 'prescriptions',
        legacyId: '(trống)',
        field: 'Encounter_ID',
        issue: 'missing_legacy_id',
        detail: 'Dòng Prescriptions không có Encounter_ID',
        action: 'Bổ sung trước khi import',
      })
      continue
    }
    const list = byEncounter.get(legacyId) ?? []
    list.push(row)
    byEncounter.set(legacyId, list)
  }

  const groups: PlannedDoc[] = []
  for (const [legacyId, rows] of byEncounter) {
    const encounter = encounterByLegacy.get(legacyId)
    if (!encounter) {
      exceptions.push({
        collection: 'prescriptions',
        legacyId,
        field: 'Encounter_ID',
        issue: 'prescription_orphan_encounter',
        detail: `Không tìm thấy encounter ${legacyId}`,
        action: 'Ghép encounter hoặc loại khỏi import sau khi duyệt',
      })
      continue
    }

    if (encounter.patientAgeMonths < 72 && encounter.weightKg === null) {
      exceptions.push({
        collection: 'prescriptions',
        legacyId,
        field: 'weightKg',
        issue: 'prescription_child_missing_weight',
        detail: `Bệnh nhi ${encounter.patientAgeMonths} tháng, nguồn không có cân nặng`,
        action: 'Bổ sung weightKg tay trước khi import; script import sẽ từ chối',
      })
    }

    const items = rows.map((row, index) => {
      const medicineLegacyId = cellText(
        getCell(row, 'Medicine_ID', 'MedicineId'),
      )
      const candidates = medicineByLegacy.get(medicineLegacyId) ?? []
      const rowName = cellText(getCell(row, 'Medicine_Name', 'MedicineName'))
      const medicine =
        candidates.find((candidate) => candidate.name === rowName) ??
        candidates[0] ??
        null
      if (!medicine) {
        exceptions.push({
          collection: 'prescriptions',
          legacyId,
          field: 'Medicine_ID',
          issue: 'prescription_orphan_medicine',
          detail: medicineLegacyId || '(trống)',
          action: 'Ghép thuốc hoặc để medicineId = null sau khi duyệt',
        })
      }

      const usage = cellText(getCell(row, 'Usage', 'Default_Usage'))
      const split = splitDefaultUsage(usage)
      const quantity = parseNumber(getCell(row, 'Quantity', 'So_Luong'))
      if (quantity === null) {
        exceptions.push({
          collection: 'prescriptions',
          legacyId,
          field: 'Quantity',
          issue: 'invalid_quantity',
          detail: cellText(getCell(row, 'Quantity')),
          action: 'Bổ sung số lượng trước khi import',
        })
      }

      return {
        lineId: `${legacyId}:${index + 1}`,
        medicineId: medicine?.doc.id ?? null,
        name: rowName || medicine?.name || '',
        activeIngredient: medicine?.activeIngredient ?? '',
        eye: parseEyeFromUsage(usage),
        dosage: split.dosage,
        frequency: split.frequency,
        durationDays: parseDurationDays(usage),
        quantity,
        unit: medicine?.unit ?? '',
        instruction: usage,
      }
    })

    groups.push({
      collection: 'prescriptions',
      id: encounter.doc.id,
      legacyId,
      data: {
        encounterId: encounter.doc.id,
        patientId: encounter.patientId,
        visitDate: encounter.visitDate,
        doctorUid: 'migration',
        doctorName: '',
        items,
        generalAdvice: '',
        createdAt: asOfTs,
        updatedAt: asOfTs,
        updatedBy: 'migration',
      },
    })
  }

  return { groups, groupCount: groups.length }
}

/* ------------------------------------------------------------------ */
/* Lịch nghỉ                                                           */
/* ------------------------------------------------------------------ */

function buildHolidays(
  table: Table | null,
  asOf: string,
): { future: string[]; pastSkipped: number } {
  if (!table) return { future: [], pastSkipped: 0 }

  const markerIndex = table.raw.findIndex((row) =>
    row.some((cell) => /các ngày nghỉ|ngay nghi/i.test(cellText(cell))),
  )
  if (markerIndex < 0) return { future: [], pastSkipped: 0 }

  const future: string[] = []
  let pastSkipped = 0
  for (let i = markerIndex + 1; i < table.raw.length; i += 1) {
    const row = table.raw[i]
    if (!row.some((cell) => !isEmptyCell(cell))) continue
    const dateCell = row.find(
      (cell) =>
        cell instanceof Date ||
        (typeof cell === 'string' && /^\d{4}-\d{2}-\d{2}/.test(cell)),
    )
    if (!dateCell) continue
    const date = isoDateVn(dateCell)
    if (!date) continue
    if (date > asOf) {
      future.push(date)
    } else {
      pastSkipped += 1
    }
  }
  return { future, pastSkipped }
}

/* ------------------------------------------------------------------ */
/* Tổng hợp + báo cáo                                                  */
/* ------------------------------------------------------------------ */

function planFingerprint(docs: PlannedDoc[]): string {
  const payload = [...docs]
    .sort((a, b) =>
      a.collection === b.collection
        ? a.id.localeCompare(b.id)
        : a.collection.localeCompare(b.collection),
    )
    .map((doc) => ({ collection: doc.collection, id: doc.id, data: doc.data }))
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 16)
}

/* ------------------------------------------------------------------ */
/* Ghi thật (migrate-003)                                              */
/* ------------------------------------------------------------------ */

/** Tối thiểu của firebase-admin Timestamp để không phụ thuộc type ở top-level. */
interface TimestampLike {
  fromDate(date: Date): unknown
}

/**
 * Convert plan dry-run → giá trị Firestore.
 * - Chuỗi ISO datetime đầy đủ (…Z) → Timestamp.
 * - Chuỗi ngày thuần YYYY-MM-DD, số, boolean, null giữ nguyên.
 * - Object/array duyệt đệ quy (đơn thuốc items, exam, va...).
 */
function toFirestoreValue(value: unknown, Timestamp: TimestampLike): unknown {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return Timestamp.fromDate(value)
  if (typeof value === 'string' && ISO_TIMESTAMP_RE.test(value)) {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : Timestamp.fromDate(date)
  }
  if (Array.isArray(value)) {
    return value.map((item) => toFirestoreValue(item, Timestamp))
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = toFirestoreValue(item, Timestamp)
    }
    return out
  }
  return value
}

function resolveKeyPath(cli: Cli): string {
  return cli.keyPath ?? process.env.GOOGLE_APPLICATION_CREDENTIALS ?? DEFAULT_KEY_PATH
}

/**
 * Ghi toàn bộ plan vào Firestore bằng batch ≤ 500 op.
 * Mọi kiểm tra (key, collection whitelist, convert) chạy TRƯỚC batch đầu tiên;
 * thiếu key/convert lỗi thì không ghi doc nào.
 */
async function writeToFirestore(
  docs: PlannedDoc[],
  keyPath: string,
  fingerprint: string,
): Promise<{ written: number; batches: number; byCollection: Record<string, number> }> {
  const keyAbs = resolve(keyPath)
  if (!existsSync(keyAbs)) {
    fail(
      `--write cần service account key nhưng không thấy: ${keyAbs}. ` +
        'Đặt GOOGLE_APPLICATION_CREDENTIALS hoặc --key <path>. Không ghi gì cả.',
    )
  }
  if (keyAbs === REPO_ROOT || keyAbs.startsWith(`${REPO_ROOT}${sep}`)) {
    fail(`Service account key phải nằm NGOÀI repo: ${keyAbs}`)
  }

  // Chuẩn bị + kiểm tra trước khi mở batch.
  const byCollection: Record<string, number> = {}
  for (const doc of docs) {
    if (!ALLOWED_WRITE_COLLECTIONS.has(doc.collection)) {
      fail(`Từ chối ghi collection ngoài phạm vi migrate: ${doc.collection}`)
    }
    byCollection[doc.collection] = (byCollection[doc.collection] ?? 0) + 1
  }

  const { cert, initializeApp } = await import('firebase-admin/app')
  const { getFirestore, Timestamp } = await import('firebase-admin/firestore')

  const prepared = docs.map((doc) => ({
    collection: doc.collection,
    id: doc.id,
    data: toFirestoreValue(doc.data, Timestamp) as Record<string, unknown>,
  }))

  const app = initializeApp({ credential: cert(keyAbs), projectId: DEFAULT_PROJECT })
  const db = getFirestore(app, DEFAULT_DATABASE)

  console.log(
    `[write] ${DEFAULT_PROJECT}/${DEFAULT_DATABASE} — fingerprint ${fingerprint}, ` +
      `${prepared.length} doc, batch tối đa ${BATCH_WRITE_LIMIT}`,
  )

  let written = 0
  let batches = 0
  for (let i = 0; i < prepared.length; i += BATCH_WRITE_LIMIT) {
    const chunk = prepared.slice(i, i + BATCH_WRITE_LIMIT)
    const batch = db.batch()
    for (const doc of chunk) {
      batch.set(db.collection(doc.collection).doc(doc.id), doc.data)
    }
    await batch.commit()
    batches += 1
    written += chunk.length
    console.log(`[write] batch ${batches}: ${chunk.length} doc (tổng ${written}/${prepared.length})`)
  }

  return { written, batches, byCollection }
}

function csvEscape(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function writeExceptionsCsv(path: string, rows: ExceptionRow[]): void {
  const header = ['collection', 'legacy_id', 'field', 'issue', 'detail', 'action']
  const lines = [header.join(',')]
  for (const row of rows) {
    lines.push(
      [
        row.collection,
        row.legacyId,
        row.field,
        row.issue,
        row.detail,
        row.action,
      ]
        .map(csvEscape)
        .join(','),
    )
  }
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8')
}

function writeMedicinesReviewCsv(path: string, medicines: MedicinePlan[]): void {
  const header = [
    'legacy_medicine_id',
    'planned_doc_id',
    'medicine_name',
    'unit',
    'default_usage_raw',
    'default_dosage',
    'default_frequency',
    'default_instruction',
    'needs_review',
    'review_reason',
  ]
  const lines = [header.join(',')]
  for (const medicine of medicines) {
    lines.push(
      [
        medicine.legacyId,
        medicine.doc.id,
        medicine.name,
        medicine.unit,
        medicine.rawUsage,
        medicine.defaultDosage,
        medicine.defaultFrequency,
        medicine.defaultInstruction,
        medicine.needsReview ? 'YES' : 'NO',
        medicine.reviewReason,
      ]
        .map(csvEscape)
        .join(','),
    )
  }
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8')
}

function markdownSafe(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\n/g, ' ')
}

function writeReport(
  path: string,
  args: {
    sourceLabel: string
    outDir: string
    asOf: string
    fingerprint: string
    stats: RunStats
    counts: Array<{ label: string; source: number | string; expected?: number; docs: number }>
    medicineReviewCount: number
    phase2BlockedCount: number
  },
): void {
  const { stats, counts, medicineReviewCount, phase2BlockedCount } = args
  const issueCounts = new Map<string, number>()
  for (const exception of stats.exceptions) {
    issueCounts.set(exception.issue, (issueCounts.get(exception.issue) ?? 0) + 1)
  }

  const encounterDocs = stats.docs.filter((doc) => doc.collection === 'encounters')
  const otherFindingsLengths = encounterDocs.map((doc) => {
    const exam = doc.data.exam as { otherFindings?: string } | undefined
    return (exam?.otherFindings ?? '').length
  })
  const otherFindingsFilled = otherFindingsLengths.filter((length) => length > 0).length
  const otherFindingsMax = otherFindingsLengths.reduce(
    (max, length) => Math.max(max, length),
    0,
  )
  const inProgressCount = encounterDocs.filter(
    (doc) => doc.data.status === 'in_progress',
  ).length

  const lines: string[] = []
  lines.push('# Migration dry-run report — migrate-002')
  lines.push('')
  lines.push(`- Thời điểm: ${new Date().toISOString()}`)
  lines.push(`- Nguồn: ${args.sourceLabel}`)
  lines.push(`- Đầu ra: ${args.outDir}`)
  lines.push(`- Mốc tuổi/ngày: ${args.asOf}`)
  lines.push(`- Chế độ: **DRY-RUN**, không ghi Firestore`)
  lines.push(`- Fingerprint plan: \`${args.fingerprint}\``)
  lines.push('')
  lines.push('## Số lượng')
  lines.push('')
  lines.push('| Hạng mục | Dòng nguồn | Kỳ vọng | Doc dự kiến |')
  lines.push('|---|---:|---:|---:|')
  for (const item of counts) {
    lines.push(
      `| ${markdownSafe(item.label)} | ${item.source} | ${
        item.expected === undefined ? '—' : item.expected
      } | ${item.docs} |`,
    )
  }
  lines.push('')
  lines.push(`## Delta so với migrate-001 (\`${BASELINE_MIGRATE_001.commit}\`)`)
  lines.push('')
  lines.push('| Hạng mục | migrate-001 | migrate-002 | Δ |')
  lines.push('|---|---:|---:|---:|')
  const deltaRows: Array<[string, number, number]> = [
    ['patients', BASELINE_MIGRATE_001.patients, stats.docs.filter((d) => d.collection === 'patients').length],
    ['encounters', BASELINE_MIGRATE_001.encounters, stats.docs.filter((d) => d.collection === 'encounters').length],
    ['refractions (doc)', BASELINE_MIGRATE_001.refractions, stats.refractionDocCount],
    ['medicines', BASELINE_MIGRATE_001.medicines, stats.medicines.length],
    ['prescription groups', BASELINE_MIGRATE_001.prescriptionGroups, stats.prescriptionGroupCount],
    ['appointments', BASELINE_MIGRATE_001.appointments, stats.appointmentCount],
    ['slot_counters', BASELINE_MIGRATE_001.slotCounters, stats.slotCounterCount],
    ['exceptions', BASELINE_MIGRATE_001.exceptions, stats.exceptions.length],
    [
      'appointment ghép tên+SĐT',
      BASELINE_MIGRATE_001.appointmentMatchedByNamePhone,
      stats.appointmentMatchedByNamePhone,
    ],
    [
      'appointment patientId=null',
      BASELINE_MIGRATE_001.appointmentNull,
      stats.appointmentsWithoutPatientLink,
    ],
    ['VA khôi phục từ Date', BASELINE_MIGRATE_001.vaInferred, stats.vaInferred],
  ]
  for (const [label, before, after] of deltaRows) {
    const delta = after - before
    lines.push(
      `| ${markdownSafe(label)} | ${before} | ${after} | ${delta > 0 ? '+' : ''}${delta} |`,
    )
  }
  lines.push('')
  lines.push('## Đối chiếu kỳ vọng')
  lines.push('')
  lines.push(
    `- Patients: ${stats.sourceRows.patients ?? 0}/8; Encounters: ${
      stats.sourceRows.encounters ?? 0
    }/10; Refraction rows: ${stats.refractionRowCount}/7; Medicines: ${
      stats.sourceRows.medicines ?? 0
    }/61; Prescription groups: ${stats.prescriptionGroupCount}/2.`,
  )
  lines.push(
    `- Refractions: ${stats.refractionRowCount} dòng nguồn -> ${stats.refractionDocCount} document ` +
      '(migrate-002: mỗi dòng nguồn = 1 doc, không gộp theo encounter; doc id = legacy row id hoặc encounter+tầng+chỉ số dòng).',
  )
  lines.push(
    `- Appointments: ${stats.appointmentCount} doc; slot_counters: ${stats.slotCounterCount} ` +
      '(chỉ tính lịch tương lai còn hiệu lực; toàn bộ lịch nguồn là quá khứ).',
  )
  lines.push(
    `- Ghép bệnh nhân theo tên không dấu + SĐT chuẩn hóa: ${stats.appointmentMatchedByNamePhone} khớp duy nhất; ` +
      `${stats.appointmentPatientAmbiguous} mơ hồ; ${stats.appointmentPatientNotFound} không khớp. ` +
      `patientId=null: ${stats.appointmentsWithoutPatientLink}.`,
  )
  lines.push(
    `- Lịch nghỉ: ${stats.holidaysFuture.length} ngày tương lai; ${stats.holidaysPastSkipped} ngày quá khứ bỏ qua.`,
  )
  lines.push(
    `- VA: ${stats.vaInferred} trường khôi phục từ Date (gắn dataQualityFlags/legacyRawVa); ${stats.vaAmbiguous} ca mơ hồ.`,
  )
  lines.push(
    `- Ghi chú cũ -> internalDoctorNote: ${stats.internalNoteCount} encounter; BCVA chép từ Final_Rx: ${stats.bcvaFromFinalRxCount}.`,
  )
  lines.push(
    `- Khám thực thể: ${otherFindingsFilled}/${encounterDocs.length} encounter có Physical_Examination trong exam.otherFindings (max ${otherFindingsMax} ký tự); 9 bộ phận cấu trúc để "".`,
  )
  lines.push(`- Encounter in_progress: ${inProgressCount} (ca Examining sáng 6/12).`)
  lines.push('')
  lines.push('## Lịch hẹn — ghép theo tên + SĐT')
  lines.push('')
  lines.push('| Legacy Appointment ID | Kết quả | patientId (doc id) |')
  lines.push('|---|---|---|')
  for (const appointment of stats.appointmentMatches) {
    lines.push(
      `| ${markdownSafe(appointment.legacyId)} | ${appointment.patientMatch} | ${
        appointment.patientMatch === 'matched'
          ? String(appointment.doc.data.patientId)
          : 'null'
      } |`,
    )
  }
  lines.push('')
  lines.push('## dataQualityFlags đã gắn')
  lines.push('')
  if (stats.dataQualityFlagUsage.length === 0) {
    lines.push('Không có cờ nào.')
  } else {
    lines.push('| Collection | Cờ | Số doc |')
    lines.push('|---|---|---:|')
    for (const item of stats.dataQualityFlagUsage) {
      lines.push(`| ${item.collection} | ${item.flag} | ${item.docs} |`)
    }
  }
  lines.push('')
  lines.push('## Đã đổi từ "tự điền" sang "null + exception"')
  lines.push('')
  lines.push(
    `- Lens_Type thiếu: trước đây map SV_Glasses; nay lensType = null + \`lens_type_missing\` (${countRows(
      stats.exceptions,
      'lens_type_missing',
    )} doc).`,
  )
  lines.push(
    `- SĐT bẩn không chuẩn hóa được: trước để chuỗi rỗng; nay null + \`invalid_phone\` (${countRows(
      stats.exceptions,
      'invalid_phone',
    )} ca).`,
  )
  lines.push(
    `- Giới tính không nhận diện/trống: trước map O; nay null + \`unknown_gender\` (${countRows(
      stats.exceptions,
      'unknown_gender',
    )} ca).`,
  )
  lines.push(
    `- Trạng thái encounter lạ: trước map in_progress; nay null + \`unknown_encounter_status\` (${countRows(
      stats.exceptions,
      'unknown_encounter_status',
    )} ca).`,
  )
  lines.push(
    `- Quantity thiếu: trước điền 0; nay null + \`invalid_quantity\` (${countRows(
      stats.exceptions,
      'invalid_quantity',
    )} ca).`,
  )
  lines.push(
    '- Guardian thiếu và trùng tên+DOB: vốn đã để null/giữ nguyên cả hồ sơ + exception, không đổi hành vi.',
  )
  lines.push('')
  lines.push('## ADD — đối chiếu 100% dòng Refractions')
  lines.push('')
  lines.push('| Legacy encounter | Record | ADD raw | addOd | addOs | Ghi chú |')
  lines.push('|---|---|---|---:|---:|---|')
  for (const row of stats.addAudit) {
    lines.push(
      `| ${markdownSafe(row.legacyId)} | ${markdownSafe(row.recordType || '(trống)')} | ${markdownSafe(
        row.raw,
      )} | ${row.addOd === null ? 'null' : row.addOd} | ${
        row.addOs === null ? 'null' : row.addOs
      } | ${markdownSafe(row.note)} |`,
    )
  }
  lines.push('')
  lines.push('## Thuốc — Pha 1')
  lines.push('')
  lines.push(
    `- Tổng: ${stats.medicines.length} thuốc; NEEDS_REVIEW: ${medicineReviewCount}.`,
  )
  lines.push(
    `- Cổng Pha 2 (thiếu unit/defaultDosage/defaultFrequency): ${phase2BlockedCount} — ` +
      'quyết định 7A: KHÔNG chặn import; mọi thuốc ghi thẳng với needsReview:true + legacyRawUsage và rà trên app.',
  )
  lines.push('- File rà tay: `medicines_mapping_review.csv` (ngoài repo).')
  lines.push('')
  lines.push(`## Exceptions (${stats.exceptions.length})`)
  lines.push('')
  if (issueCounts.size === 0) {
    lines.push('Không có exception.')
  } else {
    lines.push('| Loại | Số lượng |')
    lines.push('|---|---:|')
    for (const [issue, count] of [...issueCounts.entries()].sort()) {
      lines.push(`| ${markdownSafe(issue)} | ${count} |`)
    }
    lines.push('')
    lines.push('| Collection | Legacy ID | Field | Issue |')
    lines.push('|---|---|---|---|')
    for (const exception of stats.exceptions) {
      if (exception.issue === 'va_inferred_summary') continue
      lines.push(
        `| ${markdownSafe(exception.collection)} | ${markdownSafe(
          exception.legacyId,
        )} | ${markdownSafe(exception.field)} | ${markdownSafe(exception.issue)} |`,
      )
    }
  }
  lines.push('')
  lines.push('## Giới hạn của task này')
  lines.push('')
  lines.push(
    '- Chưa có service account Firebase và chưa được duyệt báo cáo dry-run, nên script KHÔNG ghi Firestore.',
  )
  lines.push('- Không có cờ `--write`; import thật là task sau khi user duyệt file này.')
  lines.push(
    '- Dữ liệu nguồn và các file CSV/report nằm ngoài repo; repo không chứa .xlsx/.csv/PII.',
  )
  lines.push(
    '- Plan dry-run dùng chuỗi ISO cho mốc thời gian; lớp ghi thật (task sau) phải convert sang Firestore Timestamp.',
  )
  lines.push(
    '- `dataQualityFlags` + `legacyRawVa` đã có trong interface TypeScript + validator; Rules chặn 2 field này trong share_tokens.payload.',
  )
  lines.push(
    '- Doc refractions migrate-002 dùng id riêng (không trùng encounterId) và lensType có thể null; Rules/app hiện vẫn giả định 1-1 theo encounter nên cần chốt trước khi ghi thật.',
  )
  lines.push('')
  writeFileSync(path, `${lines.join('\n')}\n`, 'utf8')
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */

function ensureOutsideRepo(target: string, label: string): void {
  const abs = resolve(target)
  if (abs === REPO_ROOT || abs.startsWith(`${REPO_ROOT}${sep}`)) {
    fail(`${label} phải nằm ngoài repo: ${abs}`)
  }
}

async function main(): Promise<void> {
  const cli = parseCli(process.argv.slice(2))

  // TZ quyết định Date do SheetJS parse → recoverVa → plan/fingerprint.
  if (process.env.TZ !== 'Asia/Ho_Chi_Minh') {
    console.warn(
      'CẢNH BÁO: chưa đặt TZ=Asia/Ho_Chi_Minh. recoverVa đọc getUTCDate/' +
        'getUTCMonth nên plan/fingerprint có thể LỆCH báo cáo đã duyệt. ' +
        'Chạy lại với TZ=Asia/Ho_Chi_Minh.',
    )
  }

  const sourceAbs = resolve(cli.source)
  ensureOutsideRepo(sourceAbs, 'Nguồn (chứa PII)')

  const sourceStat = existsSync(sourceAbs) ? statSync(sourceAbs) : null
  const sourceDir = sourceStat?.isDirectory() ? sourceAbs : dirname(sourceAbs)
  const outArg = cli.out ?? join(sourceDir, '..', 'out')
  const outDir = resolve(outArg)
  ensureOutsideRepo(outDir, 'Thư mục đầu ra')
  mkdirSync(outDir, { recursive: true })

  const { tables, sourceLabel } = loadTables(sourceAbs)
  const asOf = cli.asOf
  const asOfTs = `${asOf}T00:00:00.000Z`

  const patientsTable = findTable(tables, ['Patients'])
  const encountersTable = findTable(tables, ['Encounters'])
  const medicinesTable = findTable(tables, ['Medicines'])
  const prescriptionsTable = findTable(tables, ['Prescriptions'])
  const refractionsTable = findTable(tables, ['Refractions'])
  const appointmentsTable = findTable(tables, ['Appointments'])
  const scheduleTable = findTable(tables, ['Lịch bs khám', 'Lich bs kham', 'Schedule'])

  for (const [label, table] of [
    ['Patients', patientsTable],
    ['Encounters', encountersTable],
    ['Medicines', medicinesTable],
    ['Prescriptions', prescriptionsTable],
  ] as const) {
    if (!table) fail(`Thiếu sheet bắt buộc: ${label}`)
  }
  if (!refractionsTable) {
    console.warn('CẢNH BÁO: không thấy sheet Refractions')
  }
  if (!appointmentsTable) {
    console.warn('CẢNH BÁO: không thấy sheet Appointments')
  }
  if (!scheduleTable) {
    console.warn('CẢNH BÁO: không thấy sheet Lịch bs khám/Schedule')
  }

  const exceptions: ExceptionRow[] = []
  const patients = buildPatients(patientsTable!, asOf, asOfTs, exceptions)
  const medicines = buildMedicines(medicinesTable!, asOfTs, exceptions)
  const appointments = buildRawAppointments(appointmentsTable, asOfTs, exceptions)

  const refractionEncounterIds = new Set<string>()
  if (refractionsTable) {
    for (const row of refractionsTable.rows) {
      const id = cellText(getCell(row, 'Encounter_ID', 'EncounterId'))
      if (id) refractionEncounterIds.add(id)
    }
  }
  const prescriptionEncounterIds = new Set<string>()
  if (prescriptionsTable) {
    for (const row of prescriptionsTable.rows) {
      const id = cellText(getCell(row, 'Encounter_ID', 'EncounterId'))
      if (id) prescriptionEncounterIds.add(id)
    }
  }

  // Final VA cần cho BCVA fallback (chỉ khi Encounters không có cột BCVA).
  // Dùng sink rỗng: vòng buildRefractions sau mới ghi exception/flags thật.
  const finalVaByEncounter = new Map<string, { od: string; os: string }>()
  if (refractionsTable) {
    const sink: ExceptionRow[] = []
    for (const row of refractionsTable.rows) {
      const id = cellText(getCell(row, 'Encounter_ID', 'EncounterId'))
      const recordType = normKey(cellText(getCell(row, 'Record_Type')))
      if (!id || recordType !== 'finalrx') continue
      finalVaByEncounter.set(id, {
        od: recoverVa(getCell(row, 'VA_OD'), 'finalRx.vaOd', id, sink).value,
        os: recoverVa(getCell(row, 'VA_OS'), 'finalRx.vaOs', id, sink).value,
      })
    }
  }

  const encounterResult = buildEncounters(
    encountersTable!,
    patients,
    appointments,
    refractionEncounterIds,
    prescriptionEncounterIds,
    finalVaByEncounter,
    asOfTs,
    exceptions,
  )
  const { encounters, appointmentLinks } = encounterResult

  // Chốt trạng thái + liên kết appointment sau khi biết tất cả encounter.
  // migrate-002: ghép bệnh nhân theo tên không dấu + SĐT đã chuẩn hóa,
  // CHỈ khi khớp duy nhất 1 hồ sơ. Nhiều/không khớp → patientId = null + exception.
  const patientsByPhoneAndName = new Map<string, PatientPlan[]>()
  for (const patient of patients) {
    if (!patient.phone || !patient.fullName) continue
    const key = `${patient.phone}#${normalizeName(patient.fullName)}`
    const list = patientsByPhoneAndName.get(key) ?? []
    list.push(patient)
    patientsByPhoneAndName.set(key, list)
  }
  const appointmentPlans: AppointmentPlan[] = []
  for (const raw of appointments) {
    const links = appointmentLinks.get(raw.legacyId) ?? []
    const link = links.length === 1 ? links[0] : null
    if (links.length > 1) {
      exceptions.push({
        collection: 'appointments',
        legacyId: raw.legacyId,
        field: 'encounterId',
        issue: 'appointment_multiple_encounters',
        detail: `${links.length} encounter cùng trỏ tới lịch hẹn`,
        action: 'Bác sĩ chọn encounter đúng; tạm để encounterId = null',
      })
    }
    if (links.length === 0 && raw.scheduledDate < asOf) {
      exceptions.push({
        collection: 'appointments',
        legacyId: raw.legacyId,
        field: 'encounterId',
        issue: 'appointment_without_encounter',
        detail: `Lịch quá khứ ${raw.scheduledDate} ${raw.scheduledSlot}`,
        action: 'Xác nhận completed/no_show; tạm giữ booked',
      })
    }

    // Ghép bệnh nhân: tên không dấu + SĐT chuẩn hóa, chỉ nhận khớp duy nhất.
    let patientMatch: AppointmentPlan['patientMatch'] = 'not_found'
    let patientId: string | null = null
    const matchKey =
      raw.guestPhone && raw.guestName
        ? `${raw.guestPhone}#${normalizeName(raw.guestName)}`
        : null
    const candidates = matchKey
      ? (patientsByPhoneAndName.get(matchKey) ?? [])
      : []
    const flags: string[] = []
    if (candidates.length === 1) {
      patientMatch = 'matched'
      patientId = candidates[0].doc.id
      flags.push('appointment_matched_by_name_phone')
    } else if (candidates.length > 1) {
      patientMatch = 'ambiguous'
      exceptions.push({
        collection: 'appointments',
        legacyId: raw.legacyId,
        field: 'patientId',
        issue: 'appointment_patient_ambiguous',
        detail: `${candidates.length} hồ sơ cùng tên không dấu + SĐT`,
        action: 'Bác sĩ chọn hồ sơ đúng; để patientId = null, không tự chọn',
      })
    } else {
      exceptions.push({
        collection: 'appointments',
        legacyId: raw.legacyId,
        field: 'patientId',
        issue: 'appointment_patient_not_found',
        detail: raw.guestPhone
          ? 'Không khớp duy nhất tên không dấu + SĐT'
          : 'Thiếu/không chuẩn hóa được SĐT để ghép',
        action: 'Bác sĩ ghép tay; để patientId = null',
      })
    }

    let status: 'booked' | 'checked_in' | 'completed' | 'cancelled' | 'no_show' = 'booked'
    if (link) {
      const encounter = encounters.find((item) => item.doc.id === link)
      if (encounter?.status === 'completed') status = 'completed'
      else if (encounter?.status === 'in_progress') status = 'checked_in'
      else if (encounter?.status === 'cancelled') status = 'cancelled'
    }

    const slotStartAt = new Date(
      `${raw.scheduledDate}T${raw.scheduledSlot}:00+07:00`,
    ).toISOString()

    const appointmentData: Record<string, unknown> = {
      guestName: raw.guestName,
      guestPhone: raw.guestPhone,
      guestDob: null,
      scheduledDate: raw.scheduledDate,
      scheduledSlot: raw.scheduledSlot,
      slotStartAt,
      notes: raw.notes,
      status,
      bookedByUid: 'migration',
      patientId,
      encounterId: link,
      cancelledAt: status === 'cancelled' ? asOfTs : null,
      cancelledBy: status === 'cancelled' ? 'migration' : null,
      createdAt: raw.createdAt,
      updatedAt: raw.createdAt,
    }
    if (flags.length > 0) appointmentData.dataQualityFlags = flags

    appointmentPlans.push({
      doc: {
        collection: 'appointments',
        id: raw.docId,
        legacyId: raw.legacyId,
        data: appointmentData,
      },
      legacyId: raw.legacyId,
      scheduledDate: raw.scheduledDate,
      scheduledSlot: raw.scheduledSlot,
      encounterIds: links,
      patientMatch,
    })
  }

  const refractions = buildRefractions(refractionsTable, encounters, asOfTs, exceptions)
  const prescriptions = buildPrescriptions(
    prescriptionsTable,
    encounters,
    medicines,
    asOfTs,
    exceptions,
  )
  const holidays = buildHolidays(scheduleTable, asOf)

  // slot_counters chỉ cho lịch tương lai còn hiệu lực.
  const counterGroups = new Map<string, { date: string; slot: string; ids: string[] }>()
  for (const appointment of appointmentPlans) {
    const status = String(appointment.doc.data.status)
    if (appointment.scheduledDate < asOf) continue
    if (status !== 'booked' && status !== 'checked_in') continue
    const key = `${appointment.scheduledDate}_${appointment.scheduledSlot}`
    const group = counterGroups.get(key) ?? {
      date: appointment.scheduledDate,
      slot: appointment.scheduledSlot,
      ids: [],
    }
    group.ids.push(appointment.doc.id)
    counterGroups.set(key, group)
  }
  const slotCounters: PlannedDoc[] = [...counterGroups.values()].map((group) => ({
    collection: 'slot_counters',
    id: `${group.date}_${group.slot.replace(':', '')}`,
    legacyId: `${group.date}_${group.slot}`,
    data: {
      date: group.date,
      slotTime: group.slot,
      count: group.ids.length,
      lastApptId: group.ids[group.ids.length - 1],
      updatedAt: asOfTs,
    },
  }))

  const allDocs: PlannedDoc[] = [
    ...patients.map((item) => item.doc),
    ...appointmentPlans.map((item) => item.doc),
    ...encounters.map((item) => item.doc),
    ...refractions.docs.map((item) => item.doc),
    ...medicines.map((item) => item.doc),
    ...prescriptions.groups,
    ...slotCounters,
  ]

  // Kiểm tra toàn vẹn cơ bản.
  const seen = new Set<string>()
  for (const doc of allDocs) {
    const key = `${doc.collection}/${doc.id}`
    if (doc.id.includes('/')) fail(`Doc ID chứa '/': ${key}`)
    if (seen.has(key)) fail(`Trùng doc ID: ${key}`)
    seen.add(key)
  }
  const patientIds = new Set(patients.map((item) => item.doc.id))
  const encounterIds = new Set(encounters.map((item) => item.doc.id))
  for (const encounter of encounters) {
    if (!patientIds.has(encounter.patientId)) {
      fail(`Encounter ${encounter.legacyId} trỏ patient không tồn tại`)
    }
  }
  for (const refraction of refractions.docs) {
    if (!encounterIds.has(String(refraction.doc.data.encounterId))) {
      fail(`Refraction ${refraction.legacyId} trỏ encounter không tồn tại`)
    }
  }
  for (const prescription of prescriptions.groups) {
    if (!encounterIds.has(prescription.id)) {
      fail(`Prescription ${prescription.legacyId} trỏ encounter không tồn tại`)
    }
  }

  const medicineReviewCount = medicines.filter((medicine) => medicine.needsReview).length
  const phase2BlockedCount = medicines.filter(
    (medicine) =>
      !medicine.unit || !medicine.defaultDosage || !medicine.defaultFrequency,
  ).length

  const appointmentMatchedByNamePhone = appointmentPlans.filter(
    (item) => item.patientMatch === 'matched',
  ).length
  const appointmentPatientAmbiguous = appointmentPlans.filter(
    (item) => item.patientMatch === 'ambiguous',
  ).length
  const appointmentPatientNotFound = appointmentPlans.filter(
    (item) => item.patientMatch === 'not_found',
  ).length
  const appointmentsWithoutPatientLink =
    appointmentPatientAmbiguous + appointmentPatientNotFound

  const flagUsage = new Map<string, { collection: string; flag: string; docs: number }>()
  for (const doc of allDocs) {
    const flags = doc.data.dataQualityFlags
    if (!Array.isArray(flags)) continue
    for (const flag of flags) {
      const key = `${doc.collection}|${String(flag)}`
      const item = flagUsage.get(key) ?? {
        collection: doc.collection,
        flag: String(flag),
        docs: 0,
      }
      item.docs += 1
      flagUsage.set(key, item)
    }
  }
  const dataQualityFlagUsage = [...flagUsage.values()].sort((a, b) =>
    a.collection === b.collection
      ? a.flag.localeCompare(b.flag)
      : a.collection.localeCompare(b.collection),
  )
  for (const item of dataQualityFlagUsage) {
    if (!KNOWN_DATA_QUALITY_FLAGS.includes(item.flag as never)) {
      fail(`Cờ dataQualityFlags chưa khai báo: ${item.flag}`)
    }
  }

  const stats: RunStats = {
    sourceRows: {
      patients: patientsTable!.rows.length,
      encounters: encountersTable!.rows.length,
      medicines: medicinesTable!.rows.length,
      prescriptions: prescriptionsTable!.rows.length,
      refractions: refractionsTable?.rows.length ?? 0,
      appointments: appointmentsTable?.rows.length ?? 0,
    },
    docs: allDocs,
    exceptions,
    medicines,
    refractionRowCount: refractionsTable?.rows.length ?? 0,
    refractionDocCount: refractions.docs.length,
    prescriptionGroupCount: prescriptions.groups.length,
    appointmentCount: appointmentPlans.length,
    slotCounterCount: slotCounters.length,
    holidaysFuture: holidays.future,
    holidaysPastSkipped: holidays.pastSkipped,
    vaInferred: encounterResult.vaInferred + refractions.vaInferred,
    vaAmbiguous: countRows(exceptions, 'va_ambiguous_date'),
    addAudit: refractions.addAudit,
    internalNoteCount: encounterResult.internalNoteCount,
    bcvaFromFinalRxCount: encounterResult.bcvaFromFinalRxCount,
    appointmentsWithoutPatientLink,
    appointmentMatches: appointmentPlans,
    appointmentMatchedByNamePhone,
    appointmentPatientAmbiguous,
    appointmentPatientNotFound,
    dataQualityFlagUsage,
  }

  const fingerprint = planFingerprint(allDocs)
  const reportPath = join(outDir, 'migration_dryrun_report.md')
  const exceptionsPath = join(outDir, 'migration_exceptions.csv')
  const reviewPath = join(outDir, 'medicines_mapping_review.csv')

  writeExceptionsCsv(exceptionsPath, exceptions)
  writeMedicinesReviewCsv(reviewPath, medicines)
  writeReport(reportPath, {
    sourceLabel,
    outDir,
    asOf,
    fingerprint,
    stats,
    counts: [
      {
        label: 'patients',
        source: patientsTable!.rows.length,
        expected: EXPECTED.patients,
        docs: patients.length,
      },
      {
        label: 'appointments',
        source: appointmentsTable?.rows.length ?? 0,
        docs: appointmentPlans.length,
      },
      {
        label: 'encounters',
        source: encountersTable!.rows.length,
        expected: EXPECTED.encounters,
        docs: encounters.length,
      },
      {
        label: 'refractions (dòng nguồn / doc)',
        source: refractionsTable?.rows.length ?? 0,
        expected: EXPECTED.refractionRows,
        docs: refractions.docs.length,
      },
      {
        label: 'medicines',
        source: medicinesTable!.rows.length,
        expected: EXPECTED.medicines,
        docs: medicines.length,
      },
      {
        label: 'prescriptions (nhóm)',
        source: prescriptionsTable!.rows.length,
        expected: EXPECTED.prescriptionGroups,
        docs: prescriptions.groups.length,
      },
      {
        label: 'slot_counters',
        source: '—',
        docs: slotCounters.length,
      },
    ],
    medicineReviewCount,
    phase2BlockedCount,
  })

  console.log(cli.write ? 'Migration WRITE — ghi Firestore' : 'Migration DRY-RUN — không ghi Firestore')
  console.log(`Nguồn: ${sourceLabel}`)
  console.log(`Đầu ra: ${outDir}`)
  console.log('')
  console.log(`patients: ${patients.length} doc (nguồn ${patientsTable!.rows.length}, kỳ vọng 8)`)
  console.log(
    `encounters: ${encounters.length} doc (nguồn ${encountersTable!.rows.length}, kỳ vọng 10)`,
  )
  console.log(
    `refractions: ${refractions.docs.length} doc từ ${refractionsTable?.rows.length ?? 0} dòng (kỳ vọng 7 dòng)`,
  )
  console.log(`medicines: ${medicines.length} doc (kỳ vọng 61)`)
  console.log(
    `prescriptions: ${prescriptions.groups.length} nhóm (nguồn ${prescriptionsTable!.rows.length}, kỳ vọng 2)`,
  )
  console.log(
    `appointments: ${appointmentPlans.length} doc; slot_counters: ${slotCounters.length}`,
  )
  console.log(
    `appointment ghép tên+SĐT: ${appointmentMatchedByNamePhone} khớp; ` +
      `${appointmentPatientAmbiguous} mơ hồ; ${appointmentPatientNotFound} không khớp; ` +
      `patientId=null: ${appointmentsWithoutPatientLink}`,
  )
  console.log(
    `holidays tương lai: ${holidays.future.length}; holidays quá khứ bỏ qua: ${holidays.pastSkipped}`,
  )
  console.log(
    `VA khôi phục từ Date: ${stats.vaInferred}; VA mơ hồ: ${stats.vaAmbiguous}`,
  )
  console.log(`ADD đối chiếu: ${stats.addAudit.length} dòng Refractions`)
  console.log(
    `dataQualityFlags: ${stats.dataQualityFlagUsage
      .map((item) => `${item.collection}.${item.flag}=${item.docs}`)
      .join(', ') || '(không có)'}`,
  )
  console.log(
    `thuốc NEEDS_REVIEW: ${medicineReviewCount}/61; thiếu default (không chặn import): ${phase2BlockedCount}`,
  )
  console.log(`exceptions: ${exceptions.length} -> ${exceptionsPath}`)
  console.log(`report: ${reportPath}`)
  console.log(`medicines review: ${reviewPath}`)
  console.log(`fingerprint: ${fingerprint}`)
  console.log('')
  if (cli.write) {
    const result = await writeToFirestore(allDocs, resolveKeyPath(cli), fingerprint)
    const breakdown = Object.entries(result.byCollection)
      .map(([collection, count]) => `${collection}=${count}`)
      .join(', ')
    console.log(
      `[write] hoàn tất: ${result.written} doc / ${result.batches} batch (${breakdown})`,
    )
    console.log('Kết thúc --write. Kiểm tra lại dữ liệu trên Firestore trước khi dùng.')
  } else {
    console.log('Kết thúc dry-run. Không có lệnh ghi Firestore nào được chạy.')
  }
}

function countRows(rows: ExceptionRow[], issue: string): number {
  return rows.filter((item) => item.issue === issue).length
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  fail(message)
})
