/// <reference types="vite/client" />
/// <reference lib="dom" />

/**
 * Print engine — in client-side (HTML + @media print), khổ A4 cho mọi giấy in
 * (bệnh án / đơn kính / đơn thuốc). Không Cloud Function, không lưu file PDF.
 *
 * Quyết định đã chốt 6/12/2026:
 * - ONLINE-ONLY: QR chỉ sinh khi có mạng; portal không vẽ lại QR.
 * - Tiêu đề phòng khám đổ động từ `clinic_config/schedule.clinicInfo`.
 * - `mode: 'portal'` ẩn hoàn toàn SĐT/địa chỉ/CCCD/người giám hộ.
 * - `internalDoctorNote` KHÔNG in ở cả hai mode.
 */

import QRCode from 'qrcode'
import type {
  ClinicInfo,
  ContactLensSpec,
  Diagnosis,
  EncounterExam,
  EyeFindings,
  FinalRefraction,
  Gender,
  Guardian,
  IntraocularPressure,
  IsoDate,
  LensType,
  ObjectiveRefraction,
  OldRefraction,
  PrescriptionItem,
  PrescriptionRoute,
  PrismSpec,
  ShareTokenHistoryItem,
  SubjectiveRefraction,
  VisualAcuity,
} from '../../types/firestore'
import { LENS_TYPE_LABELS, lensFieldVisibility } from '../validators/refraction'

export const PRINT_PAGE = {
  size: 'A4',
  widthMm: 210,
  heightMm: 297,
  marginMm: 12,
  /** Lề in chốt 6/12/2026: trên phải dưới trái = 12/15/14/15mm. */
  margins: '12mm 15mm 14mm 15mm',
} as const

export const DEFAULT_PUBLIC_ORIGIN = 'https://pk.matcauvong.com'

export type PrintMode = 'clinic' | 'portal'

/**
 * URL trong QR chỉ gồm domain + `#/lookup?t=<tokenId>`.
 * Tuyệt đối không chứa Encounter_ID / Patient_ID / SĐT / tên.
 * Domain cố định theo `VITE_PUBLIC_ORIGIN`; mặc định domain production.
 */
export function buildLookupUrl(tokenId: string): string {
  const configured = (
    import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined
  )?.trim()
  const origin = configured || DEFAULT_PUBLIC_ORIGIN
  return `${origin.replace(/\/+$/g, '')}/#/lookup?t=${encodeURIComponent(tokenId)}`
}

/** Sinh QR dạng SVG ngay tại trình duyệt. */
export async function renderQrSvg(text: string): Promise<string> {
  return QRCode.toString(text, {
    type: 'svg',
    margin: 1,
    width: 128,
    errorCorrectionLevel: 'M',
  })
}

/** DD/MM/YYYY theo giờ Việt Nam. */
export function formatVietnamDate(value: Date): string {
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(value)
}

/** Ngày in: nhận ISO `YYYY-MM-DD` hoặc Date; luôn ra DD/MM/YYYY. */
export function formatPrintDate(value: Date | string | null | undefined): string {
  if (!value) return '—'
  if (typeof value === 'string') {
    const iso = value.trim()
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
    if (match) return `${match[3]}/${match[2]}/${match[1]}`
    const parsed = new Date(iso)
    if (!Number.isNaN(parsed.getTime())) return formatVietnamDate(parsed)
    return iso
  }
  return formatVietnamDate(value)
}

/* ------------------------------------------------------------------ */
/* Hạn dùng link tra cứu (dưới QR / badge Portal / Dashboard)         */
/* ------------------------------------------------------------------ */

const DAY_MS = 24 * 60 * 60 * 1000

/** Chỉ 3 mốc TTL được phép hiển thị; giá trị khác không đoán. */
export const TOKEN_TTL_DISPLAY_DAYS = [7, 30, 90] as const
export type TokenTtlDisplayDays = (typeof TOKEN_TTL_DISPLAY_DAYS)[number]

export function normalizeTokenTtlDays(
  value: number | null | undefined,
): TokenTtlDisplayDays | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null
  }
  const days = Math.round(value)
  return days === 7 || days === 30 || days === 90 ? days : null
}

/**
 * Suy TTL từ `expiresAt - createdAt` khi builder chỉ có 2 mốc này.
 * Làm tròn ngày nhưng chỉ nhận đúng 7/30/90; ngoài khoảng trả null.
 */
export function deriveTokenTtlDays(
  expiresAt: Date | null | undefined,
  createdAt: Date | null | undefined,
): TokenTtlDisplayDays | null {
  if (!expiresAt || !createdAt) return null
  const diff = expiresAt.getTime() - createdAt.getTime()
  if (!Number.isFinite(diff) || diff <= 0) return null
  return normalizeTokenTtlDays(diff / DAY_MS)
}

export interface TokenExpiryTextInput {
  expiresAt: Date | null | undefined
  /** `ttlDays` đã lưu trên `share_tokens`; ưu tiên hơn suy từ ngày. */
  ttlDays?: number | null
  /** Dùng khi builder chỉ nhận `expiresAt`; suy N = expiresAt - createdAt. */
  createdAt?: Date | null
  /** Truyền khi cần chặn token đã hết hạn (badge/UI); builder không truyền. */
  now?: Date | null
}

/**
 * Dòng hạn dùng link tra cứu:
 * - Biết TTL 7/30/90 → "Link hết hạn sau N ngày (đến DD/MM/YYYY)".
 * - Quá hạn (chỉ khi truyền `now`) → "Link đã hết hạn ..." / "hết hạn hôm nay".
 * - Không suy được TTL → giữ câu cũ "Hiệu lực đến DD/MM/YYYY".
 */
export function formatTokenExpiryText(input: TokenExpiryTextInput): string {
  if (!input.expiresAt) return ''
  const date = formatPrintDate(input.expiresAt)
  const now = input.now ?? null
  if (now && input.expiresAt.getTime() <= now.getTime()) {
    return formatPrintDate(input.expiresAt) === formatPrintDate(now)
      ? `Link hết hạn hôm nay (${date})`
      : `Link đã hết hạn (${date})`
  }
  const ttl =
    normalizeTokenTtlDays(input.ttlDays) ??
    deriveTokenTtlDays(input.expiresAt, input.createdAt)
  return ttl
    ? `Link hết hạn sau ${ttl} ngày (đến ${date})`
    : `Hiệu lực đến ${date}`
}

/**
 * Nhãn NGẮN dưới QR trên bản in (chốt 6/12/2026): "QR hết hạn ngày DD/MM/YYYY".
 * Tách riêng khỏi `formatTokenExpiryText` để KHÔNG đổi nhãn Dashboard/Portal.
 */
export function formatPrintQrExpiryLabel(
  expiresAt: Date | null | undefined,
): string {
  if (!expiresAt) return ''
  return `QR hết hạn ngày ${formatPrintDate(expiresAt)}`
}

/** Số ngày còn lại (làm tròn lên), 0 khi đã hết hạn. */
export function remainingTokenDays(
  expiresAt: Date,
  now: Date = new Date(),
): number {
  const diff = expiresAt.getTime() - now.getTime()
  return diff <= 0 ? 0 : Math.ceil(diff / DAY_MS)
}

/** Nhãn Dashboard: "Hết hạn sau N ngày (DD/MM/YYYY)" hoặc hết hạn hôm nay. */
export function formatTokenExpiryCountdown(
  expiresAt: Date,
  now: Date = new Date(),
): string {
  const date = formatPrintDate(expiresAt)
  if (formatPrintDate(expiresAt) === formatPrintDate(now)) {
    return `Hết hạn hôm nay (${date})`
  }
  const days = remainingTokenDays(expiresAt, now)
  return days > 0 ? `Hết hạn sau ${days} ngày (${date})` : `Đã hết hạn (${date})`
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function trimText(value: string | null | undefined): string {
  return (value ?? '').trim()
}

function fmt(value: number | null, signed = false): string {
  if (value === null || value === undefined) return '—'
  const text = value.toFixed(2)
  if (!signed) return text
  return value > 0 ? `+${text}` : text
}

function fmtPrism(prism: PrismSpec | null | undefined): string {
  if (!prism) return '—'
  return `${prism.power.toFixed(2)}Δ ${prism.base}`
}

/** AXIS luôn là số nguyên kèm °; không in .00. */
export function fmtAxis(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—'
  }
  return `${Math.round(value)}°`
}

/** PD dạng "62 mm" / "62,5 mm" — không in .00, không lặp 2 cột. */
export function fmtPdMm(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—'
  }
  const rounded = Math.round(value * 10) / 10
  const text = Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(1).replace('.', ',')
  return `${text} mm`
}

/** "Ngày DD tháng MM năm YYYY" cho dòng ngày ký. */
export function formatSignatureDate(value: Date | string | null | undefined): string {
  const text = formatPrintDate(value)
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text)
  if (!match) return `Ngày ${text}`
  return `Ngày ${match[1]} tháng ${match[2]} năm ${match[3]}`
}

export function formatWeightKg(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '......... kg'
  }
  const rounded = Math.round(value * 10) / 10
  return `${
    Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',')
  } kg`
}

/** Số tháng tuổi tại ngày khám (dùng cho quy tắc trẻ < 72 tháng). */
export function ageMonthsAt(dob: IsoDate, onDate: IsoDate): number | null {
  const dobMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dob.trim())
  const onMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(onDate.trim())
  if (!dobMatch || !onMatch) return null
  const [, dy, dm, dd] = dobMatch.map(Number)
  const [, oy, om, od] = onMatch.map(Number)
  let months = (oy - dy) * 12 + (om - dm)
  if (od < dd) months -= 1
  return months < 0 ? null : months
}

const ROUTE_LABELS: Record<PrescriptionRoute, string> = {
  OD: 'Mắt phải (OD)',
  OS: 'Mắt trái (OS)',
  OU: 'Hai mắt (OU)',
  PO: 'Uống (PO)',
  OTHER: 'Khác',
}

const EXAM_PARTS: Array<{ key: keyof EyeFindings; label: string }> = [
  { key: 'eyelidLacrimal', label: 'Mi mắt & Lệ bộ' },
  { key: 'conjunctiva', label: 'Kết mạc' },
  { key: 'cornea', label: 'Giác mạc' },
  { key: 'anteriorChamber', label: 'Tiền phòng' },
  { key: 'irisPupil', label: 'Mống mắt & Đồng tử' },
  { key: 'lens', label: 'Thể thủy tinh' },
  { key: 'vitreous', label: 'Dịch kính' },
  { key: 'fundus', label: 'Đáy mắt' },
  { key: 'motilityOrbit', label: 'Vận nhãn & Hốc mắt' },
]

function isNormalFinding(value: string): boolean {
  const normalized = value.trim().toLowerCase()
  return normalized === 'bình thường' || normalized === 'bt'
}

function routeLabel(route: PrescriptionRoute): string {
  return ROUTE_LABELS[route] ?? route
}

/** Nhãn đường dùng NGẮN cho tóm tắt đơn thuốc trên bệnh án (giữ đủ nghĩa). */
function routeLabelShort(route: PrescriptionRoute): string {
  return route === 'OTHER' ? 'Khác' : route
}

export interface PrintPatient {
  fullName: string
  patientCode: string
  dob: IsoDate
  gender?: Gender
  /** Các trường dưới đây CHỈ in ở mode 'clinic'. */
  phone?: string | null
  secondaryPhone?: string | null
  nationalId?: string | null
  address?: string | null
  guardian?: Guardian | null
  allergies?: string | null
  medicalHistory?: string | null
}

export interface MedicalRecordPrintData {
  mode: PrintMode
  clinicInfo: ClinicInfo | null
  patient: PrintPatient
  encounterCode: string
  visitDate: IsoDate
  chiefComplaint: string
  hpi?: string
  history?: string
  va?: VisualAcuity | null
  iop?: IntraocularPressure | null
  exam?: EncounterExam | null
  /** Portal chỉ có tóm tắt chữ, không có đủ 9 bộ phận. */
  examSummary?: string
  /** Bản lưu nội bộ in đủ 9 bộ phận kể cả "Chưa khám"; bản giao BN ẩn. */
  examShowEmpty?: boolean
  diagnoses: Diagnosis[]
  treatmentPlan: string
  internalDoctorNote?: string
  weightKg?: number | null
  patientAgeMonths?: number | null
  followUpDate?: IsoDate | null
  followUpNote?: string
  prescription?: { items: PrescriptionItem[]; generalAdvice?: string } | null
  oldRx?: OldRefraction | null
  objective?: ObjectiveRefraction | null
  subjective?: SubjectiveRefraction | null
  contactLensSpec?: ContactLensSpec | null
  /** Lịch sử khúc xạ ≤5 lần (khác `history` tiền sử bệnh). */
  rxHistory?: ShareTokenHistoryItem[]
  glassesRx?: {
    finalRx: FinalRefraction
    lensType?: LensType | null
    lensTypeNote?: string
    instructions?: string
  } | null
  tokenId?: string | null
  expiresAt?: Date | null
  /** TTL đã lưu trên `share_tokens` (7/30/90); ưu tiên để in số ngày. */
  tokenTtlDays?: number | null
  /** Chỉ dùng khi thiếu `tokenTtlDays`: suy N từ expiresAt - createdAt. */
  tokenCreatedAt?: Date | null
  qrSvg?: string | null
}

export interface PrescriptionPrintData {
  mode: PrintMode
  clinicInfo: ClinicInfo | null
  patient: PrintPatient
  encounterCode: string
  visitDate: IsoDate
  weightKg?: number | null
  patientAgeMonths?: number | null
  diagnoses?: Diagnosis[]
  items: PrescriptionItem[]
  generalAdvice?: string
  followUpDate?: IsoDate | null
  followUpNote?: string
  /** Cố ý không in — có mặt để test khẳng định builder bỏ qua. */
  internalDoctorNote?: string
  tokenId?: string | null
  expiresAt?: Date | null
  /** TTL đã lưu trên `share_tokens` (7/30/90); ưu tiên để in số ngày. */
  tokenTtlDays?: number | null
  /** Chỉ dùng khi thiếu `tokenTtlDays`: suy N từ expiresAt - createdAt. */
  tokenCreatedAt?: Date | null
  qrSvg?: string | null
}

export interface GlassesRxPrintData {
  mode: PrintMode
  clinicInfo: ClinicInfo | null
  patientName: string
  patientCode: string
  dob: IsoDate
  gender?: Gender
  phone?: string | null
  secondaryPhone?: string | null
  nationalId?: string | null
  address?: string | null
  guardian?: Guardian | null
  /** Mã lượt khám in cạnh ngày khám (P1 review). */
  encounterCode?: string
  patientAgeMonths?: number | null
  visitDate: IsoDate
  finalRx: FinalRefraction
  /** null = doc migrate chưa có Lens_Type; in "Chưa xác định", không suy đoán. */
  lensType: LensType | null
  lensTypeNote?: string
  instructions: string
  /** Tầng tham chiếu gọn, chỉ in khi có dữ liệu. */
  oldRx?: OldRefraction | null
  contactLensSpec?: ContactLensSpec | null
  /** Thị lực không kính UC (từ encounter.va). */
  va?: VisualAcuity | null
  followUpDate?: IsoDate | null
  followUpNote?: string
  history?: ShareTokenHistoryItem[]
  /** Cố ý không in — có mặt để test khẳng định builder bỏ qua. */
  internalDoctorNote?: string
  tokenId?: string | null
  expiresAt?: Date | null
  /** TTL đã lưu trên `share_tokens` (7/30/90); ưu tiên để in số ngày. */
  tokenTtlDays?: number | null
  /** Chỉ dùng khi thiếu `tokenTtlDays`: suy N từ expiresAt - createdAt. */
  tokenCreatedAt?: Date | null
  qrSvg?: string | null
}

export type PrintSection =
  | { type: 'medical'; data: MedicalRecordPrintData }
  | { type: 'prescription'; data: PrescriptionPrintData }
  | { type: 'glasses'; data: GlassesRxPrintData }

const PRINT_STYLE = `
  @page { size: A4; margin: ${PRINT_PAGE.margins}; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    color: #0f172a;
    font-family: "Times New Roman", "Liberation Serif", "DejaVu Serif", serif;
    font-size: 13px;
    line-height: 1.38;
    background: #f8fafc;
  }
  .toolbar {
    position: sticky; top: 0; z-index: 2;
    display: flex; justify-content: center; gap: 8px;
    padding: 10px; background: #e2e8f0; border-bottom: 1px solid #cbd5e1;
  }
  .toolbar button {
    font: 600 14px/1.2 system-ui, sans-serif;
    padding: 9px 18px; border: 0; border-radius: 8px;
    background: #0f766e; color: #fff; cursor: pointer;
  }
  .sheet { width: 186mm; margin: 0 auto; padding: 8mm 0; }
  .clinic { text-align: center; }
  .doc-head {
    display: grid; grid-template-columns: 1fr auto; gap: 8px;
    align-items: flex-start; border-bottom: 1.5px solid #0f172a;
    padding-bottom: 6px;
  }
  .clinic h1 { font-size: 18px; margin: 0; letter-spacing: .04em; text-transform: uppercase; }
  .clinic p { margin: 2px 0 0; font-size: 12px; }
  .head-qr { text-align: center; width: 30mm; }
  .head-qr svg { width: 22mm; height: 22mm; }
  .head-qr .qr-note { font-size: 10px; margin: 2px 0 0; }
  h2 { text-align: center; font-size: 20px; margin: 14px 0 2px; letter-spacing: .08em; }
  .visit { text-align: center; font-size: 12px; margin: 0 0 10px; }
  .patient { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 16px; font-size: 13px; margin: 8px 0; }
  .patient span b { display: inline-block; min-width: 84px; }
  .guardian { margin: 2px 0 8px; font-size: 12.5px; }
  .meta { margin: 2px 0 6px; font-size: 13px; }
  section { margin-top: 10px; }
  section h3 { font-size: 14px; margin: 0 0 4px; padding-bottom: 2px; border-bottom: 1px solid #cbd5e1; }
  section p { margin: 3px 0; }
  .prewrap { white-space: pre-wrap; }
  .muted { color: #475569; }
  table.rx, table.exam, table.rx-list { width: 100%; border-collapse: collapse; margin-top: 5px; }
  table.rx th, table.rx td,
  table.exam th, table.exam td,
  table.rx-list th, table.rx-list td {
    border: 1px solid #334155; padding: 5px 7px; text-align: center; font-size: 12.5px;
  }
  table.rx th, table.exam th, table.rx-list th { background: #f1f5f9; font-weight: 700; }
  table.rx td.label, table.exam td.label, table.rx-list td.label { text-align: left; font-weight: 600; }
  table.rx-list td.left { text-align: left; }
  .sub { display: block; font-size: 11.5px; color: #475569; font-weight: 400; }
  .lens { margin-top: 8px; font-size: 13.5px; }
  .instructions { margin-top: 8px; font-size: 13px; min-height: 28px; white-space: pre-wrap; }
  .footer { margin-top: 16px; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  /* Đơn kính sát giới hạn 1 trang: thu gọn đệm + bảng lịch sử (print-fix-003). */
  .glasses-rx .footer { margin-top: 8px; }
  .glasses-rx .instructions { margin-top: 5px; min-height: 0; }
  .glasses-rx section { margin-top: 7px; }
  .glasses-rx table.rx-list th,
  .glasses-rx table.rx-list td { padding: 3px 6px; font-size: 11.5px; line-height: 1.3; }
  .qr { text-align: center; max-width: 56mm; }
  .qr svg { width: 22mm; height: 22mm; }
  .qr-note { font-size: 10.5px; margin: 3px 0 0; }
  .portal-qr { margin-left: 0; text-align: left; }
  .portal-qr .qr-note { font-size: 11px; }
  .sign { text-align: center; min-width: 62mm; margin-left: auto; }
  .sign .role { font-size: 12px; margin: 0; }
  .sign .date { font-size: 12.5px; margin: 0 0 2px; font-style: italic; }
  .sign .name { margin-top: 22mm; font-weight: 700; }
  .allergy-box {
    border: 1.5px solid #0f172a; padding: 4px 8px; margin: 6px 0;
    font-weight: 600;
  }
  .legal { margin-top: 10px; font-size: 10.5px; color: #475569; }
  /* Bệnh án co gọn (print-fix-004): giảm đệm dọc, KHÔNG bỏ trường nào;
     body 13,3px = 10pt, khoảng trống chữ ký vẫn 22mm. */
  .medical-record { font-size: 13.3px; line-height: 1.13; }
  .medical-record .doc-head { padding-bottom: 3px; }
  .medical-record .clinic h1 { font-size: 15px; }
  .medical-record .clinic p { font-size: 11px; margin-top: 1px; }
  .medical-record .head-qr {
    display: flex; align-items: center; gap: 1.5mm; width: 58mm;
  }
  .medical-record .head-qr .qr-text { flex: 1; text-align: left; }
  .medical-record .head-qr .qr-note { font-size: 9.5px; line-height: 1.12; margin-top: 1px; }
  .medical-record h2 { font-size: 16px; margin: 4px 0 0; }
  .medical-record .visit { font-size: 11.5px; margin: 0 0 2px; }
  .medical-record .patient { gap: 0 12px; font-size: 13.3px; line-height: 1.2; margin: 3px 0; }
  .medical-record .patient span b { min-width: 70px; }
  .medical-record .guardian { margin: 1px 0 3px; font-size: 12px; }
  .medical-record .meta { margin: 1px 0 3px; font-size: 12.5px; }
  .medical-record .allergy-box { padding: 2px 6px; margin: 3px 0; }
  .medical-record section { margin-top: 1px; }
  .medical-record section h3 { font-size: 12px; margin: 0; padding-bottom: 0; }
  .medical-record section p { margin: 0; }
  .medical-record ul { margin: 1px 0; padding-left: 16px; }
  .medical-record li { margin: 0; }
  .medical-record .diagnoses { margin: 0.5px 0; }
  .medical-record table.rx th, .medical-record table.rx td,
  .medical-record table.exam th, .medical-record table.exam td,
  .medical-record table.rx-list th, .medical-record table.rx-list td {
    padding: 0.5px 5px; font-size: 12px; line-height: 1.08;
  }
  .medical-record .rx-items {
    columns: 2; column-gap: 8mm; font-size: 11px; line-height: 1.12;
  }
  .medical-record .rx-items li { break-inside: avoid; margin: 0 0 1px; }
  .medical-record .med-end {
    display: grid; grid-template-columns: 1fr 1fr; gap: 0 8mm;
    margin-top: 1px;
  }
  .medical-record .med-end section { margin-top: 2px; }
  .medical-record .footer { margin-top: 4px; }
  .medical-record .sign .role, .medical-record .sign .date { font-size: 11.5px; }
  .print-doc + .print-doc { break-before: page; page-break-before: always; }
  @media print {
    body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .toolbar, .no-print { display: none !important; }
    .sheet { width: auto; margin: 0; padding: 0; }
    tr, .patient, .sign, .qr, .head-qr, .allergy-box {
      break-inside: avoid; page-break-inside: avoid;
    }
    /* Footer không còn bị đẩy nguyên cục: giữ chữ ký liền mạch nhưng nếu phải
       ngắt trang thì kéo theo ít nhất khối nội dung ngay trước nó. */
    .footer { break-before: avoid; page-break-before: avoid; }
    /* Chỉ khối "Khúc xạ (tóm tắt)" ngắn (không Old/Objective/Subjective/CL,
       không lịch sử) mới giữ liền; section dài vẫn được ngắt tự nhiên. */
    .rx-summary-keep { break-inside: avoid; page-break-inside: avoid; }
    thead { display: table-header-group; }
    tfoot { display: table-footer-group; }
    h2, h3 { break-after: avoid; page-break-after: avoid; }
  }
`

interface HeaderQrInput {
  mode: PrintMode
  qrSvg?: string | null
  expiresAt?: Date | null
  tokenTtlDays?: number | null
  tokenCreatedAt?: Date | null
}

function clinicHeader(
  clinic: ClinicInfo | null,
  qr?: HeaderQrInput,
): string {
  const title = clinic?.name || 'PHÒNG KHÁM MẮT CẦU VỒNG'
  const address = trimText(clinic?.address)
  const phone = trimText(clinic?.phone)
  const hours = trimText(clinic?.hours)
  const contact = [phone ? `ĐT: ${phone}` : '', hours].filter(Boolean).join(' · ')
  const showQr =
    qr?.mode === 'clinic' && Boolean(qr.qrSvg) && Boolean(qr.expiresAt)
  const expiryText = qr ? formatPrintQrExpiryLabel(qr.expiresAt) : ''
  const qrHtml = showQr
    ? `<div class="qr head-qr">${qr?.qrSvg}<div class="qr-text"><p class="qr-note">Quét mã để xem bệnh án/đơn kính</p><p class="qr-note">${escapeHtml(
        expiryText,
      )}</p></div></div>`
    : ''
  return `<header class="doc-head">
    <div class="clinic">
      <h1>${escapeHtml(title)}</h1>
      ${address ? `<p>${escapeHtml(address)}</p>` : ''}
      ${contact ? `<p>${escapeHtml(contact)}</p>` : ''}
    </div>
    ${qrHtml}
  </header>`
}

function genderLabel(value: Gender | undefined): string {
  if (value === 'M') return 'Nam'
  if (value === 'F') return 'Nữ'
  if (value === 'O') return 'Khác'
  return '—'
}

/** Khối định danh: PII liên hệ chỉ in ở mode 'clinic'. */
function patientBlock(
  patient: PrintPatient,
  mode: PrintMode,
  visitDate?: IsoDate | null,
  patientAgeMonths?: number | null,
): string {
  const computedAge = visitDate ? ageMonthsAt(patient.dob, visitDate) : null
  const ageMonths = computedAge ?? patientAgeMonths ?? null
  const ageText =
    ageMonths === null
      ? ''
      : ageMonths < 72
        ? `${ageMonths} tháng`
        : `${Math.floor(ageMonths / 12)} tuổi`
  const dobLine = `${formatPrintDate(patient.dob)}${
    ageText ? ` (${ageText})` : ''
  }`
  const rows = [
    `<span><b>Họ tên:</b> ${escapeHtml(patient.fullName)}</span>`,
    `<span><b>Mã BN:</b> ${escapeHtml(patient.patientCode)}</span>`,
    `<span><b>Ngày sinh:</b> ${escapeHtml(dobLine)}</span>`,
    `<span><b>Giới tính:</b> ${genderLabel(patient.gender)}</span>`,
  ]
  if (mode === 'clinic') {
    const phone = trimText(patient.phone)
    const secondaryPhone = trimText(patient.secondaryPhone)
    const nationalId = trimText(patient.nationalId)
    const address = trimText(patient.address)
    if (phone) rows.push(`<span><b>SĐT:</b> ${escapeHtml(phone)}</span>`)
    if (secondaryPhone) {
      rows.push(`<span><b>SĐT phụ:</b> ${escapeHtml(secondaryPhone)}</span>`)
    }
    if (nationalId) {
      rows.push(`<span><b>CCCD/Định danh:</b> ${escapeHtml(nationalId)}</span>`)
    }
    if (address) {
      rows.push(`<span style="grid-column:1/-1"><b>Địa chỉ:</b> ${escapeHtml(address)}</span>`)
    }
  }
  let guardianLine = ''
  if (mode === 'clinic' && patient.guardian) {
    const g = patient.guardian
    const parts = [
      trimText(g.name),
      trimText(g.relation) ? `(${trimText(g.relation)})` : '',
      trimText(g.phone) ? `SĐT: ${trimText(g.phone)}` : '',
      trimText(g.nationalId) ? `CCCD: ${trimText(g.nationalId)}` : '',
    ].filter(Boolean)
    if (parts.length > 0) {
      guardianLine = `<p class="guardian"><b>Người giám hộ:</b> ${escapeHtml(
        parts.join(' · '),
      )}</p>`
    }
  }
  const allergy = trimText(patient.allergies)
  return `<div class="patient">${rows.join('')}</div>${guardianLine}${
    allergy
      ? `<p class="meta allergy-box"><b>Dị ứng:</b> ${escapeHtml(allergy)}</p>`
      : ''
  }`
}

function qrBlock(
  mode: PrintMode,
  _qrSvg: string | null | undefined,
  expiresAt: Date | null | undefined,
  _tokenTtlDays?: number | null,
  _tokenCreatedAt?: Date | null,
): string {
  if (mode !== 'portal') return ''
  // print-fix-005 (7/12/2026): Portal không in QR nhưng dùng đúng nhãn ngắn,
  // đồng nhất với dòng dưới QR của bản clinic.
  const expiryLabel =
    formatPrintQrExpiryLabel(expiresAt) || 'Bản in từ Cổng tra cứu'
  return `<div class="qr portal-qr"><p class="qr-note">${escapeHtml(
    expiryLabel,
  )}</p></div>`
}

function signatureBlock(
  clinic: ClinicInfo | null,
  role: string,
  visitDate?: IsoDate | null,
): string {
  const doctor = trimText(clinic?.doctorName)
  const title = trimText(clinic?.doctorTitle) || role
  return `<div class="sign">
    <p class="date">${escapeHtml(formatSignatureDate(visitDate))}</p>
    <p class="role">${escapeHtml(title)}</p>
    <p class="name">${escapeHtml(doctor || '..............................')}</p>
  </div>`
}

function footerBlock(
  data: {
    mode: PrintMode
    clinicInfo: ClinicInfo | null
    qrSvg?: string | null
    expiresAt?: Date | null
    tokenTtlDays?: number | null
    tokenCreatedAt?: Date | null
  },
  role: string,
  visitDate?: IsoDate | null,
): string {
  return `<div class="footer">
    ${qrBlock(
      data.mode,
      data.qrSvg,
      data.expiresAt,
      data.tokenTtlDays,
      data.tokenCreatedAt,
    )}
    ${signatureBlock(data.clinicInfo, role, visitDate)}
  </div>`
}

function vaBlock(va: VisualAcuity | null | undefined): string {
  if (!va) return '<p class="muted">Chưa ghi nhận thị lực.</p>'
  const rows: Array<[string, string, string]> = [
    ['Không kính (UC)', trimText(va.ucOd), trimText(va.ucOs)],
    ['Có kính cũ (CC)', trimText(va.ccOd), trimText(va.ccOs)],
    ['Kính lỗ (PH)', trimText(va.phOd), trimText(va.phOs)],
    ['Tốt nhất (BCVA)', trimText(va.bcOd), trimText(va.bcOs)],
  ].filter(([, od, os]) => od !== '' || os !== '') as Array<
    [string, string, string]
  >
  if (rows.length === 0) {
    return '<p class="muted">Chưa ghi nhận thị lực.</p>'
  }
  const body = rows
    .map(
      ([label, od, os]) =>
        `<tr><td class="label">${escapeHtml(label)}</td><td>${escapeHtml(
          od || '—',
        )}</td><td>${escapeHtml(os || '—')}</td></tr>`,
    )
    .join('')
  return `<table class="rx"><thead><tr><th>Thị lực</th><th>OD (mắt phải)</th><th>OS (mắt trái)</th></tr></thead><tbody>${body}</tbody></table>`
}

function iopValue(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  const text = `${value} mmHg`
  if (value > 21) return `<strong>${text} (Cao)</strong>`
  if (value < 6) return `<strong>${text} (Thấp)</strong>`
  return text
}

function iopBlock(iop: IntraocularPressure | null | undefined): string {
  if (!iop) return ''
  if (
    (iop.od === null || iop.od === undefined) &&
    (iop.os === null || iop.os === undefined)
  ) {
    return ''
  }
  const method = trimText(iop.method)
  return `<p><b>Nhãn áp:</b> OD ${iopValue(iop.od)} · OS ${iopValue(
    iop.os,
  )}${method ? ` (${escapeHtml(method)})` : ''}</p>`
}

/** Khám thực thể: gộp "Bình thường" nhưng KHÔNG gộp bộ phận bỏ trống. */
function examBlock(
  exam: EncounterExam | null | undefined,
  summary: string | undefined,
  showEmpty = false,
): string {
  if (!exam) {
    const text = trimText(summary)
    return text
      ? `<p class="prewrap">${escapeHtml(text)}</p>`
      : '<p class="muted">Chưa ghi nhận khám thực thể.</p>'
  }

  const rows = EXAM_PARTS.map(({ key, label }) => ({
    label,
    od: trimText(exam.od[key]),
    os: trimText(exam.os[key]),
  }))
  const entered = rows.filter((row) => row.od !== '' || row.os !== '')
  const other = trimText(exam.otherFindings)
  const abnormal = entered.filter(
    (row) => !(isNormalFinding(row.od) && isNormalFinding(row.os)),
  )
  const normalBoth = rows.filter(
    (row) => isNormalFinding(row.od) && isNormalFinding(row.os),
  )
  const emptyRows = rows.filter((row) => row.od === '' && row.os === '')

  if (entered.length > 0 && abnormal.length === 0 && other === '') {
    const normalNames = normalBoth.map((row) => row.label).join(', ')
    const emptyNames = emptyRows.map((row) => row.label).join(', ')
    return `<p><b>Bình thường:</b> ${escapeHtml(normalNames)}.</p>${
      showEmpty && emptyNames
        ? `<p class="muted"><b>Chưa khám:</b> ${escapeHtml(emptyNames)}.</p>`
        : ''
    }`
  }

  const tableRows = abnormal
    .map(
      (row) =>
        `<tr><td class="label">${escapeHtml(row.label)}</td><td>${escapeHtml(
          row.od || '—',
        )}</td><td>${escapeHtml(row.os || '—')}</td></tr>`,
    )
    .join('')
  const table = abnormal.length
    ? `<table class="exam"><thead><tr><th>Bộ phận</th><th>OD</th><th>OS</th></tr></thead><tbody>${tableRows}</tbody></table>`
    : ''
  const normalLine = normalBoth.length
    ? `<p><b>Các bộ phận bình thường cả 2 mắt:</b> ${escapeHtml(
        normalBoth.map((row) => row.label).join(', '),
      )}.</p>`
    : ''
  const emptyLine = showEmpty && emptyRows.length
    ? `<p class="muted"><b>Chưa khám:</b> ${escapeHtml(
        emptyRows.map((row) => row.label).join(', '),
      )}.</p>`
    : ''
  const otherLine = other
    ? `<p class="prewrap"><b>Phát hiện khác:</b> ${escapeHtml(other)}</p>`
    : ''
  const orPlaceholder = (body: string) =>
    body || '<p class="muted">Chưa ghi nhận.</p>'
  return orPlaceholder(table + normalLine + emptyLine + otherLine)
}

function diagnosisBlock(diagnoses: Diagnosis[]): string {
  const list = diagnoses.filter((item) => trimText(item.name) !== '')
  if (list.length === 0) {
    return '<p class="muted">Không ghi chẩn đoán.</p>'
  }
  const eyeLabel = (eye: Diagnosis['eye']) => {
    if (eye === 'OD') return '(OD)'
    if (eye === 'OS') return '(OS)'
    return '(Hai mắt)'
  }
  return `<p class="diagnoses">${list
    .map(
      (item) =>
        `<b>${escapeHtml(item.name)}</b> ${escapeHtml(
          eyeLabel(item.eye),
        )}${trimText(item.code) ? ` — ${escapeHtml(item.code)}` : ''}`,
    )
    .join('; ')}</p>`
}

function eyeSummary(eye: FinalRefraction['od'] | null | undefined): string {
  if (!eye) return '—'
  return `SPH ${fmt(eye.sph, true)} / CYL ${fmt(
    eye.cyl,
    true,
  )} / AXIS ${fmtAxis(eye.axis)}`
}

function historyBlock(
  history: ShareTokenHistoryItem[] | undefined,
  limit = 5,
): string {
  const items = (history ?? []).slice(0, limit)
  if (items.length === 0) return ''
  const rows = items
    .map(
      (item) =>
        `<tr><td class="left">${escapeHtml(formatPrintDate(item.visitDate))}</td><td class="left">${escapeHtml(
          item.diagnoses.length > 0
            ? item.diagnoses.join('; ')
            : '—',
        )}</td><td class="left">${escapeHtml(
          item.finalRx
            ? `OD ${eyeSummary(item.finalRx.od)} · OS ${eyeSummary(item.finalRx.os)}`
            : '—',
        )}</td></tr>`,
    )
    .join('')
  return `<h3>Lịch sử khúc xạ (${items.length} lần gần nhất)</h3>
    <table class="rx-list"><thead><tr><th>Ngày</th><th>Chẩn đoán</th><th>Độ kính</th></tr></thead><tbody>${rows}</tbody></table>`
}

function contactLensBlock(spec: ContactLensSpec | null | undefined): string {
  if (!spec) return ''
  const hasData =
    spec.bcOd !== null ||
    spec.bcOs !== null ||
    spec.diaOd !== null ||
    spec.diaOs !== null ||
    trimText(spec.brand) !== '' ||
    trimText(spec.wearSchedule) !== ''
  if (!hasData) return ''
  const num = (value: number | null) =>
    value === null || value === undefined ? '—' : String(value)
  return `<h3>Thông số kính áp tròng / Ortho-K</h3>
    <table class="rx"><thead><tr><th></th><th>OD (mắt phải)</th><th>OS (mắt trái)</th></tr></thead><tbody>
      <tr><td class="label">BC (mm)</td><td>${escapeHtml(num(spec.bcOd))}</td><td>${escapeHtml(num(spec.bcOs))}</td></tr>
      <tr><td class="label">DIA (mm)</td><td>${escapeHtml(num(spec.diaOd))}</td><td>${escapeHtml(num(spec.diaOs))}</td></tr>
    </tbody></table>
    ${
      trimText(spec.brand)
        ? `<p><b>Hãng:</b> ${escapeHtml(trimText(spec.brand))}</p>`
        : ''
    }
    ${
      trimText(spec.wearSchedule)
        ? `<p><b>Lịch đeo:</b> ${escapeHtml(trimText(spec.wearSchedule))}</p>`
        : ''
    }`
}

function oldRxExtraBlock(oldRx: OldRefraction): string {
  const metaParts: string[] = []
  if (oldRx.addOd != null || oldRx.addOs != null) {
    metaParts.push(
      `ADD OD ${fmt(oldRx.addOd, true)} / OS ${fmt(oldRx.addOs, true)}`,
    )
  }
  if (oldRx.pd != null) metaParts.push(`PD xa ${fmtPdMm(oldRx.pd)}`)
  if (oldRx.pdNear != null) metaParts.push(`PD gần ${fmtPdMm(oldRx.pdNear)}`)
  const metaLine =
    metaParts.length > 0 ? `<p>${escapeHtml(metaParts.join(' · '))}</p>` : ''
  const vaOd = trimText(oldRx.vaOd)
  const vaOs = trimText(oldRx.vaOs)
  const vaLine =
    vaOd || vaOs
      ? `<p><b>Thị lực với kính cũ:</b> OD ${escapeHtml(
          vaOd || '—',
        )} · OS ${escapeHtml(vaOs || '—')}</p>`
      : ''
  const prismLine =
    oldRx.prism?.od != null || oldRx.prism?.os != null
      ? `<p><b>Lăng kính kính cũ:</b> OD ${escapeHtml(
          fmtPrism(oldRx.prism?.od),
        )} / OS ${escapeHtml(fmtPrism(oldRx.prism?.os))}</p>`
      : ''
  const note = trimText(oldRx.note)
  const noteLine = note
    ? `<p class="prewrap"><b>Ghi chú kính cũ:</b> ${escapeHtml(note)}</p>`
    : ''
  return `${metaLine}${vaLine}${prismLine}${noteLine}`
}

function rxSummaryBlock(data: MedicalRecordPrintData): string {
  const glasses = data.glassesRx
  const oldRx = data.oldRx
  const objective = data.objective
  const subjective = data.subjective
  if (!glasses && !oldRx && !objective && !subjective) return ''
  const rx = glasses?.finalRx
  const lens = glasses?.lensType
    ? LENS_TYPE_LABELS[glasses.lensType] ?? glasses.lensType
    : 'Chưa xác định'
  const addLine =
    rx && (rx.addOd !== null || rx.addOs !== null)
      ? ` · ADD OD ${fmt(rx.addOd, true)} / OS ${fmt(rx.addOs, true)}`
      : ''
  const pdParts: string[] = []
  if (rx?.pdFar != null) pdParts.push(`PD xa ${fmtPdMm(rx.pdFar)}`)
  if (rx?.pdNear != null) pdParts.push(`PD gần ${fmtPdMm(rx.pdNear)}`)
  const pdLine = pdParts.length > 0 ? ` · ${pdParts.join(' · ')}` : ''
  const prismLine =
    rx && (rx.prism?.od != null || rx.prism?.os != null)
      ? ` · Lăng kính OD ${fmtPrism(rx.prism?.od)} / OS ${fmtPrism(
          rx.prism?.os,
        )}`
      : ''
  const oldLine = oldRx
    ? `<p><b>Kính cũ (Old Rx):</b> OD ${escapeHtml(
        eyeSummary(oldRx.od),
      )} · OS ${escapeHtml(eyeSummary(oldRx.os))}</p>${oldRxExtraBlock(oldRx)}`
    : ''
  const objectiveLine = objective
    ? `<p><b>Khúc xạ khách quan:</b> OD ${escapeHtml(
        eyeSummary(objective.od),
      )} · OS ${escapeHtml(eyeSummary(objective.os))} (${escapeHtml(
        objective.method === 'cycloplegic'
          ? `Cycloplegic${
              trimText(objective.cycloplegicAgent)
                ? ` — ${trimText(objective.cycloplegicAgent)}`
                : ''
            }`
          : objective.method,
      )})</p>`
    : ''
  const subjectiveLine = subjective
    ? `<table class="rx"><thead><tr><th>Thử kính (Subjective)</th><th>SPH</th><th>CYL</th><th>AXIS</th><th>VA</th></tr></thead><tbody>
        <tr><td class="label">OD (mắt phải)</td><td>${escapeHtml(
          fmt(subjective.od.sph, true),
        )}</td><td>${escapeHtml(fmt(subjective.od.cyl, true))}</td><td>${escapeHtml(
          fmtAxis(subjective.od.axis),
        )}</td><td>${escapeHtml(trimText(subjective.vaOd) || '—')}</td></tr>
        <tr><td class="label">OS (mắt trái)</td><td>${escapeHtml(
          fmt(subjective.os.sph, true),
        )}</td><td>${escapeHtml(fmt(subjective.os.cyl, true))}</td><td>${escapeHtml(
          fmtAxis(subjective.os.axis),
        )}</td><td>${escapeHtml(trimText(subjective.vaOs) || '—')}</td></tr>
      </tbody></table>${
        trimText(subjective.trialNote)
          ? `<p class="prewrap"><b>Ghi chú thử kính:</b> ${escapeHtml(
              trimText(subjective.trialNote),
            )}</p>`
          : ''
      }`
    : ''
  const keepSummaryTogether =
    !oldRx &&
    !objective &&
    !subjective &&
    !data.contactLensSpec &&
    (data.rxHistory?.length ?? 0) === 0
  return `<section${
    keepSummaryTogether ? ' class="rx-summary-keep"' : ''
  }>
    <h3>Khúc xạ (tóm tắt)</h3>
    ${oldLine}
    ${objectiveLine}
    ${subjectiveLine}
    ${
      rx
        ? `<p><b>Đơn kính cuối (Final Rx):</b> OD ${escapeHtml(
            eyeSummary(rx.od),
          )} · OS ${escapeHtml(eyeSummary(rx.os))}${escapeHtml(
            addLine + pdLine + prismLine,
          )}</p>
        <p><b>Thị lực sau kính:</b> OD ${escapeHtml(
          trimText(rx.vaOd) || '—',
        )} · OS ${escapeHtml(trimText(rx.vaOs) || '—')}</p>`
        : ''
    }
    ${
      rx && lens
        ? `<p><b>Loại tròng:</b> ${escapeHtml(lens)}${
            trimText(glasses?.lensTypeNote)
              ? ` — ${escapeHtml(trimText(glasses?.lensTypeNote))}`
              : ''
          }</p>`
        : ''
    }
    ${contactLensBlock(data.contactLensSpec)}
    ${
      trimText(glasses?.instructions)
        ? `<p class="prewrap"><b>Hướng dẫn:</b> ${escapeHtml(
            trimText(glasses?.instructions),
          )}</p>`
        : ''
    }
    ${historyBlock(data.rxHistory)}
  </section>`
}

function rxItemsSummaryBlock(
  prescription: MedicalRecordPrintData['prescription'],
): string {
  const items = (prescription?.items ?? []).filter(
    (item) => trimText(item.name) !== '',
  )
  if (items.length === 0) return ''
  return `<section>
    <h3>Đơn thuốc (tóm tắt)</h3>
    <ul class="rx-items">${items
      .map((item) => {
        const dose = [trimText(item.dosage), trimText(item.frequency)]
          .filter(Boolean)
          .join(', ')
        return `<li><b>${escapeHtml(item.name)}</b> — ${escapeHtml(
          routeLabelShort(item.eye),
        )}${dose ? `: ${escapeHtml(dose)}` : ''}${
          item.durationDays > 0
            ? `, ${escapeHtml(String(item.durationDays))} ngày`
            : ''
        }</li>`
      })
      .join('')}</ul>
  </section>`
}

function wrapDocument(title: string, body: string): string {
  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>${PRINT_STYLE}</style>
</head>
<body>
  <div class="toolbar no-print">
    <button type="button" onclick="window.print()">In / Lưu PDF</button>
  </div>
  <div class="sheet">
${body}
  </div>
  <script>
    window.addEventListener('load', function () {
      var run = function () {
        window.setTimeout(function () { window.print() }, 50)
      }
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(run, run)
      } else {
        run()
      }
    })
  </script>
</body>
</html>`
}

function renderMedicalRecord(data: MedicalRecordPrintData): string {
  const treatment = trimText(data.treatmentPlan)
  const hpi = trimText(data.hpi)
  const history = trimText(data.history)
  const patientMedicalHistory = trimText(data.patient.medicalHistory)
  const followUpNote = trimText(data.followUpNote)
  const ageMonths =
    data.patientAgeMonths ?? ageMonthsAt(data.patient.dob, data.visitDate)
  const showWeight =
    data.weightKg !== null && data.weightKg !== undefined
      ? true
      : ageMonths !== null && ageMonths < 72
  const weightLine = showWeight
    ? `<p class="meta"><b>Cân nặng:</b> ${escapeHtml(
        formatWeightKg(data.weightKg),
      )}</p>`
    : ''
  const hasFollowUp =
    trimText(data.followUpDate) !== '' || followUpNote !== ''
  return `<div class="medical-record">${clinicHeader(data.clinicInfo, data)}
    <h2>BỆNH ÁN</h2>
    <p class="visit">Ngày khám: ${escapeHtml(
      formatPrintDate(data.visitDate),
    )} · Mã lượt: ${escapeHtml(data.encounterCode)}</p>
    ${patientBlock(
      data.patient,
      data.mode,
      data.visitDate,
      data.patientAgeMonths,
    )}
    ${weightLine}
    <section>
      <h3>Lý do khám</h3>
      <p class="prewrap">${escapeHtml(
        trimText(data.chiefComplaint) || '—',
      )}</p>
      ${hpi ? `<p class="prewrap"><b>Bệnh sử:</b> ${escapeHtml(hpi)}</p>` : ''}
      ${
        patientMedicalHistory
          ? `<p class="prewrap"><b>Tiền sử bệnh nền:</b> ${escapeHtml(
              patientMedicalHistory,
            )}</p>`
          : ''
      }
      ${
        history
          ? `<p class="prewrap"><b>Tiền sử:</b> ${escapeHtml(history)}</p>`
          : ''
      }
    </section>
    <section>
      <h3>Thị lực &amp; Nhãn áp</h3>
      ${vaBlock(data.va)}
      ${iopBlock(data.iop)}
    </section>
    <section>
      <h3>Khám lâm sàng</h3>
      ${examBlock(data.exam, data.examSummary, data.examShowEmpty === true)}
    </section>
    <section>
      <h3>Chẩn đoán</h3>
      ${diagnosisBlock(data.diagnoses)}
    </section>
    ${rxSummaryBlock(data)}
    ${rxItemsSummaryBlock(data.prescription)}
    <div class="med-end">
    ${
      treatment
        ? `<section><h3>Hướng xử trí &amp; Tư vấn</h3><p class="prewrap">${escapeHtml(
            treatment,
          )}</p></section>`
        : ''
    }
    ${
      hasFollowUp
        ? `<section>
      <h3>Hẹn tái khám</h3>
      ${
        trimText(data.followUpDate)
          ? `<p><b>Ngày hẹn:</b> ${escapeHtml(
              formatPrintDate(data.followUpDate),
            )}</p>`
          : ''
      }
      ${
        followUpNote
          ? `<p class="prewrap"><b>Ghi chú:</b> ${escapeHtml(followUpNote)}</p>`
          : ''
      }
    </section>`
        : ''
    }
    </div>
    ${footerBlock(data, 'Bác sĩ điều trị', data.visitDate)}</div>`
}

function renderPrescription(data: PrescriptionPrintData): string {
  const ageMonths =
    data.patientAgeMonths ??
    ageMonthsAt(data.patient.dob, data.visitDate)
  const isChild = ageMonths !== null && ageMonths < 72
  const showWeight = isChild || data.weightKg !== null && data.weightKg !== undefined
  const weightLine = showWeight
    ? `<p class="meta"><b>Cân nặng:</b> ${escapeHtml(
        formatWeightKg(data.weightKg),
      )}</p>`
    : ''
  const items = data.items.filter((item) => trimText(item.name) !== '')
  const rows = items
    .map(
      (item, index) => `<tr>
        <td>${index + 1}</td>
        <td class="left"><b>${escapeHtml(item.name)}</b>${
          trimText(item.activeIngredient)
            ? `<span class="sub">${escapeHtml(trimText(item.activeIngredient))}</span>`
            : ''
        }${
          trimText(item.instruction)
            ? `<span class="sub">Cách dùng: ${escapeHtml(
                trimText(item.instruction),
              )}</span>`
            : ''
        }</td>
        <td>${escapeHtml(routeLabel(item.eye))}</td>
        <td>${escapeHtml(trimText(item.dosage) || '—')}</td>
        <td>${escapeHtml(trimText(item.frequency) || '—')}</td>
        <td>${item.durationDays > 0 ? escapeHtml(String(item.durationDays)) : '—'}</td>
        <td>${escapeHtml(
          Number.isInteger(item.quantity) && item.quantity >= 0 && item.quantity < 10
            ? String(item.quantity).padStart(2, '0')
            : String(item.quantity),
        )} ${escapeHtml(trimText(item.unit))}</td>
      </tr>`,
    )
    .join('')
  const table = items.length
    ? `<table class="rx-list">
        <thead><tr><th>STT</th><th>Thuốc</th><th>Đường dùng</th><th>Liều dùng</th><th>Tần suất</th><th>Số ngày</th><th>Số lượng</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>`
    : '<p class="muted">Đơn thuốc chưa có thuốc nào.</p>'
  const advice = trimText(data.generalAdvice)
  const diagnoses = (data.diagnoses ?? []).filter(
    (item) => trimText(item.name) !== '',
  )
  const followUpNote = trimText(data.followUpNote)
  const hasFollowUp =
    trimText(data.followUpDate) !== '' || followUpNote !== ''
  const diagnosisLine = diagnoses.length
    ? `<p class="meta"><b>Chẩn đoán:</b> ${escapeHtml(
        diagnoses
          .map((item) => {
            const eye =
              item.eye === 'OD'
                ? 'OD'
                : item.eye === 'OS'
                  ? 'OS'
                  : 'Hai mắt'
            return `${item.name} (${eye})${
              trimText(item.code) ? ` — ${item.code}` : ''
            }`
          })
          .join('; '),
      )}</p>`
    : ''
  return `${clinicHeader(data.clinicInfo, data)}
    <h2>ĐƠN THUỐC</h2>
    <p class="visit">Ngày kê: ${escapeHtml(
      formatPrintDate(data.visitDate),
    )} · Mã lượt: ${escapeHtml(data.encounterCode)}</p>
    ${patientBlock(
      data.patient,
      data.mode,
      data.visitDate,
      data.patientAgeMonths,
    )}
    ${weightLine}
    ${diagnosisLine}
    ${table}
    ${
      advice
        ? `<section><h3>Lời dặn chung</h3><p class="prewrap">${escapeHtml(
            advice,
          )}</p></section>`
        : ''
    }
    ${
      hasFollowUp
        ? `<section>
      <h3>Hẹn tái khám</h3>
      ${
        trimText(data.followUpDate)
          ? `<p><b>Ngày hẹn:</b> ${escapeHtml(
              formatPrintDate(data.followUpDate),
            )}</p>`
          : ''
      }
      ${
        followUpNote
          ? `<p class="prewrap">${escapeHtml(followUpNote)}</p>`
          : ''
      }
    </section>`
        : ''
    }
    ${footerBlock(data, 'Bác sĩ kê đơn', data.visitDate)}
    <p class="legal">Mang theo đơn này khi tái khám. Dùng thuốc đúng liều, đúng đường dùng; tái khám ngay nếu có dấu hiệu bất thường.</p>`
}

function glassesTable(rx: FinalRefraction, lensType: LensType | null): string {
  const visibility = lensFieldVisibility(lensType)
  const showAdd = rx.addOd !== null || rx.addOs !== null
  const showPrism = rx.prism?.od != null || rx.prism?.os != null
  const columns: string[] = ['SPH', 'CYL', 'AXIS']
  if (showAdd) columns.push('ADD')
  if (showPrism) columns.push('Lăng kính')
  columns.push('VA')

  const row = (label: string, values: string[]) =>
    `<tr><td class="label">${escapeHtml(label)}</td>${values
      .map((value) => `<td>${escapeHtml(value)}</td>`)
      .join('')}</tr>`

  const odValues = [
    fmt(rx.od.sph, true),
    fmt(rx.od.cyl, true),
    fmtAxis(rx.od.axis),
    ...(showAdd ? [fmt(rx.addOd, true)] : []),
    ...(showPrism ? [fmtPrism(rx.prism?.od)] : []),
    rx.vaOd || '—',
  ]
  const osValues = [
    fmt(rx.os.sph, true),
    fmt(rx.os.cyl, true),
    fmtAxis(rx.os.axis),
    ...(showAdd ? [fmt(rx.addOs, true)] : []),
    ...(showPrism ? [fmtPrism(rx.prism?.os)] : []),
    rx.vaOs || '—',
  ]

  const pdParts: string[] = []
  if (visibility.pd !== 'hidden') {
    if (rx.pdFar !== null) pdParts.push(`Xa ${fmtPdMm(rx.pdFar)}`)
    if (visibility.pd === 'both' && rx.pdNear !== null) {
      pdParts.push(`Gần ${fmtPdMm(rx.pdNear)}`)
    }
  }
  const pdRow =
    pdParts.length > 0
      ? `<tr><td class="label">PD</td><td colspan="${columns.length}">${escapeHtml(
          pdParts.join(' · '),
        )}</td></tr>`
      : ''

  return `<table class="rx"><thead><tr><th></th>${columns
    .map((column) => `<th>${escapeHtml(column)}</th>`)
    .join('')}</tr></thead><tbody>${row('OD (mắt phải)', odValues)}${row(
    'OS (mắt trái)',
    osValues,
  )}${pdRow}</tbody></table>`
}

function renderGlassesRx(data: GlassesRxPrintData): string {
  const lens = data.lensType
    ? LENS_TYPE_LABELS[data.lensType] ?? data.lensType
    : 'Chưa xác định'
  const ucOd = trimText(data.va?.ucOd)
  const ucOs = trimText(data.va?.ucOs)
  const ucLine =
    ucOd || ucOs
      ? `<p><b>Thị lực không kính (UC):</b> OD ${escapeHtml(
          ucOd || '—',
        )} · OS ${escapeHtml(ucOs || '—')}</p>`
      : ''
  const oldLine = data.oldRx
    ? `<p><b>Kính cũ (Old Rx):</b> OD ${escapeHtml(
        eyeSummary(data.oldRx.od),
      )} · OS ${escapeHtml(eyeSummary(data.oldRx.os))}</p>`
    : ''
  const followUpNote = trimText(data.followUpNote)
  const hasFollowUp =
    trimText(data.followUpDate) !== '' || followUpNote !== ''
  const showContact = Boolean(data.contactLensSpec)
  return `<div class="glasses-rx">${clinicHeader(data.clinicInfo, data)}
    <h2>ĐƠN KÍNH</h2>
    <p class="visit">Ngày khám: ${escapeHtml(
      formatPrintDate(data.visitDate),
    )}${data.encounterCode ? ` · Mã lượt: ${escapeHtml(data.encounterCode)}` : ''}</p>
    ${patientBlock(
      {
        fullName: data.patientName,
        patientCode: data.patientCode,
        dob: data.dob,
        gender: data.gender,
        phone: data.phone,
        secondaryPhone: data.secondaryPhone,
        nationalId: data.nationalId,
        address: data.address,
        guardian: data.guardian,
      },
      data.mode,
      data.visitDate,
      data.patientAgeMonths,
    )}
    ${glassesTable(data.finalRx, data.lensType)}
    ${showContact ? contactLensBlock(data.contactLensSpec) : ''}
    <p class="lens"><b>Loại tròng:</b> ${escapeHtml(lens)}${
      trimText(data.lensTypeNote)
        ? ` — ${escapeHtml(trimText(data.lensTypeNote))}`
        : ''
    }</p>
    <div class="instructions"><b>Hướng dẫn sử dụng kính:</b> ${
      trimText(data.instructions)
        ? escapeHtml(trimText(data.instructions))
        : '—'
    }</div>
    ${ucLine}
    ${oldLine}
    ${historyBlock(data.history)}
    ${
      hasFollowUp
        ? `<section><h3>Hẹn tái khám</h3>${
            trimText(data.followUpDate)
              ? `<p><b>Ngày hẹn:</b> ${escapeHtml(
                  formatPrintDate(data.followUpDate),
                )}</p>`
              : ''
          }${
            followUpNote
              ? `<p class="prewrap">${escapeHtml(followUpNote)}</p>`
              : ''
          }</section>`
        : ''
    }
    ${footerBlock(data, 'Bác sĩ khám', data.visitDate)}
    <p class="legal">Đơn kính chỉ dùng để cắt kính; không thay thế đơn thuốc. Vui lòng tái khám đúng hẹn.</p></div>`
}

/** HTML đơn kính (thuần, test không cần trình duyệt). */
export function buildGlassesRxHtml(data: GlassesRxPrintData): string {
  return wrapDocument(`Đơn kính — ${data.patientName}`, renderGlassesRx(data))
}

/** HTML bệnh án (thuần, test không cần trình duyệt). */
export function buildMedicalRecordHtml(data: MedicalRecordPrintData): string {
  return wrapDocument(`Bệnh án — ${data.patient.fullName}`, renderMedicalRecord(data))
}

/** HTML đơn thuốc (thuần, test không cần trình duyệt). */
export function buildPrescriptionHtml(data: PrescriptionPrintData): string {
  return wrapDocument(
    `Đơn thuốc — ${data.patient.fullName}`,
    renderPrescription(data),
  )
}

/** Gộp nhiều tờ A4 vào một lần in (dùng cho Cổng tra cứu / In trọn bộ). */
export function buildSectionsHtml(sections: PrintSection[], title: string): string {
  const body = sections
    .map((section) => {
      let inner: string
      if (section.type === 'medical') {
        inner = renderMedicalRecord(section.data)
      } else if (section.type === 'prescription') {
        inner = renderPrescription(section.data)
      } else {
        inner = renderGlassesRx(section.data)
      }
      return `<article class="print-doc">${inner}</article>`
    })
    .join('')
  return wrapDocument(title, body)
}

async function maybeQr(data: {
  mode: PrintMode
  tokenId?: string | null
  qrSvg?: string | null
}): Promise<string | null> {
  if (data.mode !== 'clinic' || !data.tokenId) return null
  if (data.qrSvg) return data.qrSvg
  return renderQrSvg(buildLookupUrl(data.tokenId))
}

export interface PrintWindowOptions {
  /**
   * Cửa sổ đã mở đồng bộ ngay lúc nhấn phím (trước mọi await) để tránh
   * popup blocker. Nếu không có, printEngine tự window.open như cũ.
   */
  preOpenedWindow?: Window | null
}

function openPrintWindow(
  html: string,
  preOpenedWindow?: Window | null,
): boolean {
  if (typeof window === 'undefined') return false
  const preOpened = preOpenedWindow ?? null
  let win: Window | null =
    preOpened && !preOpened.closed ? preOpened : null
  if (!win) {
    const opened = window.open('', '_blank', 'width=920,height=1200')
    if (!opened) return false
    win = opened
  }
  try {
    win.document.open()
    win.document.write(html)
    win.document.close()
    win.focus()
    // window.print() chỉ được trigger duy nhất trong wrapDocument (sau fonts.ready).
    return true
  } catch {
    if (win !== preOpened) win.close()
    return false
  }
}

/** In bệnh án A4. */
export async function printMedicalRecord(
  data: MedicalRecordPrintData,
  options: PrintWindowOptions = {},
): Promise<boolean> {
  const qrSvg = await maybeQr(data)
  return openPrintWindow(
    buildMedicalRecordHtml({ ...data, qrSvg: qrSvg ?? undefined }),
    options.preOpenedWindow,
  )
}

/** In đơn thuốc A4. */
export async function printPrescription(
  data: PrescriptionPrintData,
  options: PrintWindowOptions = {},
): Promise<boolean> {
  const qrSvg = await maybeQr(data)
  return openPrintWindow(
    buildPrescriptionHtml({ ...data, qrSvg: qrSvg ?? undefined }),
    options.preOpenedWindow,
  )
}

/**
 * In đơn kính A4. QR (bắt buộc online) sinh local từ tokenId; portal không QR.
 * Trả về false nếu trình duyệt chặn popup.
 */
export async function printGlassesRx(
  data: GlassesRxPrintData,
  options: PrintWindowOptions = {},
): Promise<boolean> {
  const qrSvg = await maybeQr(data)
  return openPrintWindow(
    buildGlassesRxHtml({ ...data, qrSvg: qrSvg ?? undefined }),
    options.preOpenedWindow,
  )
}

/** In gộp nhiều tờ (portal / "In trọn bộ"): QR sinh 1 lần, dùng chung tokenId. */
export async function printSections(
  sections: PrintSection[],
  title = 'Hồ sơ lượt khám',
  options: PrintWindowOptions = {},
): Promise<boolean> {
  const clinicSection = sections.find(
    (section) => section.data.mode === 'clinic' && section.data.tokenId,
  )
  let sharedQr: string | null = null
  if (clinicSection) {
    sharedQr =
      clinicSection.data.qrSvg ??
      (await renderQrSvg(buildLookupUrl(clinicSection.data.tokenId as string)))
  }
  const prepared: PrintSection[] = sections.map((section) => {
    if (section.data.mode !== 'clinic') return section
    return {
      ...section,
      data: { ...section.data, qrSvg: section.data.qrSvg ?? sharedQr },
    } as PrintSection
  })
  return openPrintWindow(
    buildSectionsHtml(prepared, title),
    options.preOpenedWindow,
  )
}
