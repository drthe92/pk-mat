/**
 * Print engine — in client-side (HTML + @media print), khổ A4 cho mọi giấy in.
 *
 * Đã có:
 * - QR sinh 100% tại trình duyệt bằng `qrcode` → SVG sắc nét, không gọi
 *   api.qrserver.com.
 * - Đơn kính A4 (GlassesRxPrint) + dòng hiệu lực QR.
 *
 * TODO task in sau: bệnh án, đơn thuốc.
 */

import QRCode from 'qrcode'
import type {
  ClinicInfo,
  FinalRefraction,
  LensType,
} from '../../types/firestore'
import { LENS_TYPE_LABELS, lensFieldVisibility } from '../validators/refraction'

export const PRINT_PAGE = {
  size: 'A4',
  widthMm: 210,
  heightMm: 297,
  marginMm: 12,
} as const

export const DEFAULT_PUBLIC_ORIGIN = 'https://pk.matcauvong.com'

/**
 * URL trong QR chỉ gồm domain + `#/lookup?t=<tokenId>`.
 * Tuyệt đối không chứa Encounter_ID / Patient_ID / SĐT / tên.
 */
export function buildLookupUrl(tokenId: string): string {
  const configured = (
    import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined
  )?.trim()
  const browserOrigin =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? window.location.origin
      : DEFAULT_PUBLIC_ORIGIN
  const origin = configured || browserOrigin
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function fmt(value: number | null, signed = false): string {
  if (value === null || value === undefined) return '—'
  const text = value.toFixed(2)
  if (!signed) return text
  return value > 0 ? `+${text}` : text
}

export interface GlassesRxPrintData {
  clinicInfo: ClinicInfo | null
  patientName: string
  patientCode: string
  dob: string
  phone: string
  visitDate: string
  finalRx: FinalRefraction
  lensType: LensType
  instructions: string
  /** null khi offline: ẩn QR, vẫn in đơn giấy. */
  tokenId: string | null
  expiresAt: Date | null
  offline: boolean
}

function buildTable(data: GlassesRxPrintData): string {
  const rx = data.finalRx
  const visibility = lensFieldVisibility(data.lensType)
  const rows: Array<[string, string, string]> = [
    ['Cầu (SPH)', fmt(rx.od.sph, true), fmt(rx.os.sph, true)],
    ['Trụ (CYL)', fmt(rx.od.cyl, true), fmt(rx.os.cyl, true)],
    ['Trục (AXIS)', fmt(rx.od.axis), fmt(rx.os.axis)],
  ]
  if (visibility.add !== 'hidden') {
    rows.push(['Cộng (ADD)', fmt(rx.addOd, true), fmt(rx.addOs, true)])
  }
  if (visibility.pd !== 'hidden') {
    rows.push(['PD xa (mm)', fmt(rx.pdFar), fmt(rx.pdFar)])
  }
  if (visibility.pd === 'both') {
    rows.push(['PD gần (mm)', fmt(rx.pdNear), fmt(rx.pdNear)])
  }
  rows.push(['Thị lực (VA)', rx.vaOd || '—', rx.vaOs || '—'])

  const body = rows
    .map(
      ([label, od, os]) =>
        `<tr><td class="label">${escapeHtml(label)}</td><td>${escapeHtml(
          od,
        )}</td><td>${escapeHtml(os)}</td></tr>`,
    )
    .join('')

  return `<table class="rx"><thead><tr><th></th><th>OD (mắt phải)</th><th>OS (mắt trái)</th></tr></thead><tbody>${body}</tbody></table>`
}

function buildHtml(data: GlassesRxPrintData, qrSvg: string | null): string {
  const clinic = data.clinicInfo
  const title = clinic?.name || 'PHÒNG KHÁM MẮT CẦU VỒNG'
  const address = clinic?.address || ''
  const phone = clinic?.phone || ''
  const doctor = clinic?.doctorName || ''
  const qrBlock = qrSvg
    ? `<div class="qr">${qrSvg}<p class="qr-note">Quét mã để xem bệnh án/đơn kính — Hiệu lực đến ${
        data.expiresAt ? formatVietnamDate(data.expiresAt) : '—'
      }</p></div>`
    : `<div class="qr-offline">Chưa có mạng để kích hoạt QR — vẫn in đơn giấy bình thường.</div>`

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8" />
<title>Đơn kính — ${escapeHtml(data.patientName)}</title>
<style>
  @page { size: A4; margin: ${PRINT_PAGE.marginMm}mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #0f172a; font-family: "Times New Roman", "DejaVu Serif", serif; font-size: 13px; line-height: 1.35; }
  .sheet { width: 186mm; margin: 0 auto; }
  .clinic { text-align: center; border-bottom: 1.5px solid #0f172a; padding-bottom: 6px; }
  .clinic h1 { font-size: 18px; margin: 0; letter-spacing: .04em; text-transform: uppercase; }
  .clinic p { margin: 2px 0 0; font-size: 12px; }
  h2 { text-align: center; font-size: 20px; margin: 14px 0 2px; letter-spacing: .08em; }
  .visit { text-align: center; font-size: 12px; margin-bottom: 12px; }
  .patient { display: grid; grid-template-columns: 1fr 1fr; gap: 2px 16px; font-size: 13px; margin-bottom: 10px; }
  .patient span b { display: inline-block; min-width: 78px; }
  table.rx { width: 100%; border-collapse: collapse; margin-top: 6px; }
  table.rx th, table.rx td { border: 1px solid #334155; padding: 5px 7px; text-align: center; font-size: 13px; }
  table.rx th { background: #f1f5f9; font-weight: 700; }
  table.rx td.label { text-align: left; font-weight: 600; }
  .lens { margin-top: 10px; font-size: 14px; }
  .instructions { margin-top: 8px; font-size: 13px; min-height: 34px; white-space: pre-wrap; }
  .footer { margin-top: 16px; display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .qr { text-align: center; max-width: 52mm; }
  .qr svg { width: 34mm; height: 34mm; }
  .qr-note { font-size: 10.5px; margin: 3px 0 0; }
  .qr-offline { font-size: 11.5px; font-style: italic; border: 1px dashed #64748b; padding: 8px; max-width: 62mm; }
  .sign { text-align: center; min-width: 62mm; }
  .sign .role { font-size: 12px; }
  .sign .name { margin-top: 42px; font-weight: 700; }
  .muted { color: #475569; }
  @media print { body { -webkit-print-color-adjust: exact; print-color-adjust: exact; } .sheet { width: auto; } }
</style>
</head>
<body>
  <div class="sheet">
    <header class="clinic">
      <h1>${escapeHtml(title)}</h1>
      ${address ? `<p>${escapeHtml(address)}</p>` : ''}
      ${phone ? `<p>ĐT: ${escapeHtml(phone)}</p>` : ''}
    </header>
    <h2>ĐƠN KÍNH</h2>
    <p class="visit">Ngày khám: ${escapeHtml(data.visitDate)}</p>
    <div class="patient">
      <span><b>Họ tên:</b> ${escapeHtml(data.patientName)}</span>
      <span><b>Mã BN:</b> ${escapeHtml(data.patientCode)}</span>
      <span><b>Ngày sinh:</b> ${escapeHtml(data.dob)}</span>
      <span><b>SĐT:</b> ${escapeHtml(data.phone)}</span>
    </div>
    ${buildTable(data)}
    <p class="lens"><b>Loại tròng:</b> ${escapeHtml(
      LENS_TYPE_LABELS[data.lensType] ?? data.lensType,
    )}</p>
    <div class="instructions"><b>Hướng dẫn sử dụng kính:</b> ${
      data.instructions ? escapeHtml(data.instructions) : '—'
    }</div>
    <div class="footer">
      ${qrBlock}
      <div class="sign">
        <p class="role">Bác sĩ khám</p>
        <p class="name">${escapeHtml(doctor || '..............................')}</p>
      </div>
    </div>
    <p class="muted" style="margin-top:10px;font-size:10.5px">
      Đơn kính chỉ dùng để cắt kính; không thay thế đơn thuốc. Vui lòng tái khám đúng hẹn.
    </p>
  </div>
</body>
</html>`
}

/**
 * Mở khung in A4 của trình duyệt với đơn kính. QR được sinh local nếu có token.
 * Trả về false nếu trình duyệt chặn popup.
 */
export async function printGlassesRx(
  data: GlassesRxPrintData,
): Promise<boolean> {
  const qrSvg =
    data.tokenId && !data.offline
      ? await renderQrSvg(buildLookupUrl(data.tokenId))
      : null
  const html = buildHtml(data, qrSvg)
  const win = window.open('', '_blank', 'width=920,height=1200')
  if (!win) return false
  win.document.open()
  win.document.write(html)
  win.document.close()
  win.focus()
  // Đợi SVG/CSS vào DOM rồi mới mở hộp thoại in.
  win.setTimeout(() => {
    win.print()
  }, 250)
  return true
}
