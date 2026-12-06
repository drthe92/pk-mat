import { describe, expect, it } from 'vitest'
import {
  MAX_NOTE_LENGTH,
  addDaysIso,
  bookableDates,
  clinicDate,
  clinicTime,
  dayOfWeek,
  daysFromToday,
  generateSlots,
  isIsoDate,
  isSlotBeyondBookingWindow,
  isSlotInPast,
  isSlotTime,
  isWithinBookingWindow,
  isValidGuestName,
  isValidPhone,
  normalizePhone,
  slotStartAt,
  slotsForDate,
  validateBookingInput,
  type BookingFormValues,
} from '../../src/core/validators/booking'

// Chủ nhật 2026-12-06, 10:00 giờ phòng khám (03:00 UTC).
const NOW = new Date('2026-12-06T03:00:00.000Z')

function validValues(
  overrides: Partial<BookingFormValues> = {},
): BookingFormValues {
  return {
    guestName: 'Nguyễn Văn A',
    guestPhone: '0912345678',
    dob: '1990-01-01',
    scheduledDate: '2026-12-07',
    scheduledSlot: '18:00',
    note: '',
    consentGiven: true,
    ...overrides,
  }
}

describe('SĐT / họ tên / ngày / giờ', () => {
  it('SĐT VN đúng 10 số bắt đầu 0', () => {
    expect(isValidPhone('0912345678')).toBe(true)
    expect(isValidPhone('0123456789')).toBe(true)
    expect(isValidPhone('912345678')).toBe(false)
    expect(isValidPhone('09123456789')).toBe(false)
    expect(isValidPhone('091234567a')).toBe(false)
    expect(isValidPhone('')).toBe(false)
  })

  it('chuẩn hóa SĐT bỏ khoảng trắng/dấu', () => {
    expect(normalizePhone('0912 345 678')).toBe('0912345678')
    expect(normalizePhone('0912.345.678')).toBe('0912345678')
    expect(normalizePhone('0912-345-678')).toBe('0912345678')
  })

  it('họ tên 1–120 ký tự sau trim', () => {
    expect(isValidGuestName('A')).toBe(true)
    expect(isValidGuestName('  Nguyễn Văn A  ')).toBe(true)
    expect(isValidGuestName('')).toBe(false)
    expect(isValidGuestName('   ')).toBe(false)
    expect(isValidGuestName('a'.repeat(120))).toBe(true)
    expect(isValidGuestName('a'.repeat(121))).toBe(false)
  })

  it('ngày ISO hợp lệ, chặn ngày không tồn tại', () => {
    expect(isIsoDate('2026-12-07')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('2026-13-01')).toBe(false)
    expect(isIsoDate('07/12/2026')).toBe(false)
    expect(isIsoDate('2026-2-7')).toBe(false)
  })

  it('slot HH:mm đúng bước 30 phút', () => {
    expect(isSlotTime('18:00')).toBe(true)
    expect(isSlotTime('18:30')).toBe(true)
    expect(isSlotTime('08:00')).toBe(true)
    expect(isSlotTime('18:15')).toBe(false)
    expect(isSlotTime('8:00')).toBe(false)
    expect(isSlotTime('24:00')).toBe(false)
  })
})

describe('sinh slot theo khung giờ tuần', () => {
  it('T2–T6 chỉ có 18:00–20:30', () => {
    expect(generateSlots([{ start: '18:00', end: '21:00' }])).toEqual([
      '18:00',
      '18:30',
      '19:00',
      '19:30',
      '20:00',
      '20:30',
    ])
    // 2026-12-07 là thứ Hai.
    expect(slotsForDate('2026-12-07')).toHaveLength(6)
    expect(slotsForDate('2026-12-07')[0]).toBe('18:00')
    expect(slotsForDate('2026-12-07').at(-1)).toBe('20:30')
  })

  it('T7–CN có sáng 08:00–10:30 và chiều 14:00–16:30', () => {
    // 2026-12-12 là thứ Bảy, 2026-12-06 là Chủ nhật.
    for (const date of ['2026-12-12', '2026-12-06']) {
      const slots = slotsForDate(date)
      expect(slots).toHaveLength(12)
      expect(slots.slice(0, 6)).toEqual([
        '08:00',
        '08:30',
        '09:00',
        '09:30',
        '10:00',
        '10:30',
      ])
      expect(slots.slice(6)).toEqual([
        '14:00',
        '14:30',
        '15:00',
        '15:30',
        '16:00',
        '16:30',
      ])
    }
  })

  it('ngày không hợp lệ trả danh sách rỗng', () => {
    expect(slotsForDate('2026-02-30')).toEqual([])
  })
})

describe('múi giờ Asia/Ho_Chi_Minh', () => {
  it('đọc ngày/giờ theo UTC+7', () => {
    expect(clinicDate(NOW)).toBe('2026-12-06')
    expect(clinicTime(NOW)).toBe('10:00')
    // 17:30 UTC đã là 00:30 ngày hôm sau ở Việt Nam.
    expect(clinicDate(new Date('2026-12-06T17:30:00.000Z'))).toBe('2026-12-07')
    expect(clinicTime(new Date('2026-12-06T17:30:00.000Z'))).toBe('00:30')
  })

  it('thứ trong tuần tính bằng UTC của ngày thuần', () => {
    expect(dayOfWeek('2026-12-06')).toBe(0)
    expect(dayOfWeek('2026-12-07')).toBe(1)
    expect(dayOfWeek('2026-12-12')).toBe(6)
  })

  it('slotStartAt quy đổi đúng UTC', () => {
    expect(slotStartAt('2026-12-07', '18:00')?.toISOString()).toBe(
      '2026-12-07T11:00:00.000Z',
    )
    expect(slotStartAt('2026-12-06', '08:30')?.toISOString()).toBe(
      '2026-12-06T01:30:00.000Z',
    )
  })
})

describe('cửa sổ đặt lịch 7 ngày', () => {
  it('chỉ nhận hôm nay..+7', () => {
    expect(isWithinBookingWindow('2026-12-06', NOW)).toBe(true)
    expect(isWithinBookingWindow('2026-12-13', NOW)).toBe(true)
    expect(isWithinBookingWindow('2026-12-14', NOW)).toBe(false)
    expect(isWithinBookingWindow('2026-12-05', NOW)).toBe(false)
    expect(isWithinBookingWindow('2026-02-30', NOW)).toBe(false)
  })

  it('bookableDates trả đúng 8 ngày', () => {
    expect(bookableDates(NOW)).toEqual([
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
    ])
    expect(addDaysIso('2026-12-06', 7)).toBe('2026-12-13')
    expect(daysFromToday('2026-12-13', NOW)).toBe(7)
  })

  it('slot đã qua giờ bị nhận diện (kể cả đúng phút hiện tại)', () => {
    expect(isSlotInPast('2026-12-06', '09:30', NOW)).toBe(true)
    expect(isSlotInPast('2026-12-06', '10:00', NOW)).toBe(true)
    expect(isSlotInPast('2026-12-06', '10:30', NOW)).toBe(false)
    expect(isSlotInPast('2026-12-07', '18:00', NOW)).toBe(false)
  })

  it('ngày +7 vẫn có slot vượt đúng mốc now + 7*24h (Rules chặn)', () => {
    // 2026-12-13 là Chủ nhật; 16:00 muộn hơn 10:00 cùng ngày +7 ngày.
    expect(isSlotBeyondBookingWindow('2026-12-13', '16:00', NOW)).toBe(true)
    expect(isSlotBeyondBookingWindow('2026-12-13', '08:00', NOW)).toBe(false)

    expect(
      validateBookingInput(
        validValues({
          scheduledDate: '2026-12-13',
          scheduledSlot: '16:00',
        }),
        { now: NOW },
      ).scheduledSlot,
    ).toContain('7 ngày')
    expect(
      validateBookingInput(
        validValues({
          scheduledDate: '2026-12-13',
          scheduledSlot: '08:00',
        }),
        { now: NOW },
      ).scheduledSlot,
    ).toBeUndefined()
  })
})

describe('validateBookingInput', () => {
  it('form hợp lệ không có lỗi', () => {
    expect(validateBookingInput(validValues(), { now: NOW })).toEqual({})
  })

  it('bắt buộc tick đồng ý Nghị định 13/2023', () => {
    const errors = validateBookingInput(
      validValues({ consentGiven: false }),
      { now: NOW },
    )
    expect(errors.consentGiven).toContain('Nghị định 13/2023')
  })

  it('báo lỗi SĐT và họ tên', () => {
    const errors = validateBookingInput(
      validValues({ guestName: '   ', guestPhone: '912345678' }),
      { now: NOW },
    )
    expect(errors.guestName).toBeTruthy()
    expect(errors.guestPhone).toBeTruthy()
  })

  it('chặn ngày ngoài cửa sổ và slot không thuộc lịch', () => {
    expect(
      validateBookingInput(validValues({ scheduledDate: '2026-12-14' }), {
        now: NOW,
      }).scheduledDate,
    ).toBeTruthy()

    // Thứ Hai không có slot 08:00.
    expect(
      validateBookingInput(validValues({ scheduledSlot: '08:00' }), {
        now: NOW,
      }).scheduledSlot,
    ).toBeTruthy()
  })

  it('chặn slot đã qua giờ trong hôm nay', () => {
    const errors = validateBookingInput(
      validValues({ scheduledDate: '2026-12-06', scheduledSlot: '09:00' }),
      { now: NOW },
    )
    expect(errors.scheduledSlot).toContain('đã qua')
  })

  it('ngày sinh không được ở tương lai', () => {
    expect(
      validateBookingInput(validValues({ dob: '2027-01-01' }), { now: NOW })
        .dob,
    ).toBeTruthy()
  })

  it('ghi chú quá dài bị chặn', () => {
    expect(
      validateBookingInput(
        validValues({ note: 'a'.repeat(MAX_NOTE_LENGTH + 1) }),
        { now: NOW },
      ).note,
    ).toBeTruthy()
  })
})
