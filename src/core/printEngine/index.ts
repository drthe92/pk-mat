/**
 * Print engine — Phase 1 scaffold.
 *
 * Quyết định đã chốt: tất cả giấy in dùng khổ A4; in client-side
 * (HTML + @media print), QR sinh tại trình duyệt, không gọi dịch vụ ngoài.
 *
 * TODO:
 * - MedicalRecordPrint (bệnh án)
 * - PrescriptionPrint (đơn thuốc)
 * - GlassesRxPrint (đơn kính)
 * - QR local (qrcode -> SVG), URL `#/lookup?t=...`
 * - CSS @page A4, break-inside: avoid, font tiếng Việt
 */

export const PRINT_PAGE = {
  size: 'A4',
  widthMm: 210,
  heightMm: 297,
  marginMm: 12,
} as const
