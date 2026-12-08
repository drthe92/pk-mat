/**
 * Repository layer — mọi query/transaction Firestore nằm ở đây; UI không gọi
 * thẳng SDK.
 *
 * Phase 1:
 * - `booking.ts`: đặt/hủy lịch + lịch của phiên.
 * - `clinic.ts`: tiếp nhận walk-in, hàng đợi hôm nay, lưu khám lâm sàng
 *   (optimistic locking mềm), đơn thuốc, danh mục thuốc, lịch hẹn hôm nay.
 * - `refraction.ts`: Old Rx, lưu khúc xạ (optimistic locking), share token QR.
 * - `lookup.ts`: Cổng tra cứu chỉ-đọc (get đúng token) + danh sách token
 *   đang hoạt động của lượt khám (staff).
 *
 * TODO các module sau: schedule (ghi ngày nghỉ), print bệnh án/đơn thuốc.
 */

export * from './booking'
export * from './clinic'
export * from './medicines'
export * from './refraction'
export * from './lookup'
