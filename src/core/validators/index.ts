/**
 * Validators — một nguồn chân lý cho định dạng dữ liệu.
 *
 * Phase 1:
 * - `booking.ts`: SĐT, tên, ngày ISO, slot 30 phút, cửa sổ 7 ngày.
 * - `clinical.ts`: VA string, IOP 0–80, giám hộ <72 tháng, tên không dấu.
 * - `refraction.ts`: SPH/CYL/AXIS/ADD/PD, lensType 8 giá trị, ẩn/hiện theo loại tròng.
 * - `dataQuality.ts`: cờ/dataQualityFlags + legacyRawVa của dữ liệu migrate.
 *
 * Đều là TypeScript thuần, không phụ thuộc Firestore/React/Zod.
 */

export * from './bcva'
export * from './booking'
export * from './clinical'
export * from './dataQuality'
export * from './medicine'
export * from './refraction'
