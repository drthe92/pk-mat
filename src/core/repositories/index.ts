/**
 * Repository layer — mọi query/transaction Firestore nằm ở đây; UI không gọi
 * thẳng SDK.
 *
 * Phase 1 hiện có module Đặt lịch (`booking.ts`):
 * - getWeeklyHours / getAvailability (override + slot_counters)
 * - bookAppointment (transaction tạo appointment + tăng counter)
 * - cancelMyAppointment (transaction hủy + giảm counter)
 * - listMyAppointments (theo phiên, get từng lịch — Rules cấm anonymous list)
 *
 * TODO các module sau: patients, encounters, refractions/prescriptions,
 * medicines, share_tokens, schedule (ghi ngày nghỉ), printEngine.
 */

export * from './booking'
