/**
 * Validators — Phase 1 scaffold, chưa có logic nghiệp vụ.
 *
 * TODO (một nguồn chân lý, dự kiến dùng Zod):
 * - VA: regex nhãn khoa hợp lệ, tối đa 20 ký tự, luôn là string.
 * - Phone: 10 số VN bắt đầu bằng 0.
 * - DOB / ngày hẹn: ISO "YYYY-MM-DD", giờ Asia/Ho_Chi_Minh.
 * - Giám hộ: bắt buộc khi trẻ < 72 tháng (tính chính xác theo tháng).
 * - Rx: dải SPH/CYL/AXIS, PD, ADD; lensType thuộc enum.
 * - IOP: dải hợp lý; Appointment: slotStartAt <= 7 ngày.
 * - ShareToken: tokenId >= 32 ký tự base64url, hạn 30 ngày mặc định.
 */

export {}
