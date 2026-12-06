/**
 * Repository layer — mọi query/transaction Firestore nằm ở đây; UI không gọi
 * thẳng SDK.
 *
 * Phase 1:
 * - `booking.ts`: đặt/hủy lịch + lịch của phiên.
 * - `clinic.ts`: tiếp nhận walk-in, hàng đợi hôm nay, lưu khám lâm sàng
 *   (optimistic locking mềm), đơn thuốc, danh mục thuốc, lịch hẹn hôm nay.
 *
 * TODO các module sau: refractions, share_tokens, schedule (ghi ngày nghỉ),
 * printEngine.
 */

export * from './booking'
export * from './clinic'
