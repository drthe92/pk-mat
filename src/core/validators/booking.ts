/**
 * Validators thuần TypeScript cho module Đặt lịch.
 *
 * Không phụ thuộc Firestore/React/Zod — chạy được trong unit test không cần
 * Emulator. Mọi ngày thuần là chuỗi ISO "YYYY-MM-DD"; giờ slot là "HH:mm";
 * múi giờ phòng khám cố định Asia/Ho_Chi_Minh (UTC+7, không có DST).
 */

import type { DayHours, IsoDate, IsoTime, Weekday } from '../../types/firestore'

export const CLINIC_TIMEZONE = 'Asia/Ho_Chi_Minh'
export const SLOT_DURATION_MIN = 30
export const MAX_PER_SLOT = 3
export const MAX_ADVANCE_DAYS = 7
export const MAX_GUEST_NAME_LENGTH = 120
export const MAX_NOTE_LENGTH = 500

/** UTC+7, Việt Nam không có giờ mùa hè. */
const CLINIC_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const SLOT_TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const PHONE_RE = /^0\d{9}$/

const WEEKDAY_HOURS: Record<Weekday, DayHours[]> = {
  0: [
    { start: '08:00', end: '11:00' },
    { start: '14:00', end: '17:00' },
  ],
  1: [{ start: '18:00', end: '21:00' }],
  2: [{ start: '18:00', end: '21:00' }],
  3: [{ start: '18:00', end: '21:00' }],
  4: [{ start: '18:00', end: '21:00' }],
  5: [{ start: '18:00', end: '21:00' }],
  6: [
    { start: '08:00', end: '11:00' },
    { start: '14:00', end: '17:00' },
  ],
}

/**
 * Khung giờ mặc định khi `clinic_config/schedule` chưa có document.
 * T2–T6 18:00–21:00; T7–CN 08:00–11:00 và 14:00–17:00.
 */
export const DEFAULT_WEEKLY_HOURS: Record<Weekday, DayHours[]> = WEEKDAY_HOURS

/** Trả bản sao để caller không mutate hằng số dùng chung. */
export function cloneWeeklyHours(
  hours: Record<Weekday, DayHours[]> = DEFAULT_WEEKLY_HOURS,
): Record<Weekday, DayHours[]> {
  return {
    0: hours[0].map((h) => ({ ...h })),
    1: hours[1].map((h) => ({ ...h })),
    2: hours[2].map((h) => ({ ...h })),
    3: hours[3].map((h) => ({ ...h })),
    4: hours[4].map((h) => ({ ...h })),
    5: hours[5].map((h) => ({ ...h })),
    6: hours[6].map((h) => ({ ...h })),
  }
}

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function parseIsoDateParts(
  value: unknown,
): { year: number; month: number; day: number } | null {
  if (typeof value !== 'string') return null
  const match = ISO_DATE_RE.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return { year, month, day }
}

export function isIsoDate(value: unknown): value is IsoDate {
  return parseIsoDateParts(value) !== null
}

/** "HH:mm" đúng bước 30 phút (phút 00 hoặc 30). */
export function isSlotTime(value: unknown): value is IsoTime {
  if (typeof value !== 'string') return false
  const match = SLOT_TIME_RE.exec(value)
  if (!match) return false
  return match[2] === '00' || match[2] === '30'
}

/** Chuẩn hóa SĐT: bỏ khoảng trắng, dấu chấm, gạch, ngoặc. */
export function normalizePhone(value: string): string {
  return value.replace(/[\s.\-()]/g, '')
}

/** SĐT Việt Nam: đúng 10 chữ số, bắt đầu bằng 0. */
export function isValidPhone(value: unknown): value is string {
  return typeof value === 'string' && PHONE_RE.test(value)
}

/** Họ tên sau khi trim: 1–120 ký tự. */
export function isValidGuestName(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  return trimmed.length >= 1 && trimmed.length <= MAX_GUEST_NAME_LENGTH
}

/** "Ngày" theo đồng hồ phòng khám (Asia/Ho_Chi_Minh). */
export function clinicDate(now: Date = new Date()): IsoDate {
  const shifted = new Date(now.getTime() + CLINIC_OFFSET_MS)
  return `${shifted.getUTCFullYear()}-${pad2(shifted.getUTCMonth() + 1)}-${pad2(
    shifted.getUTCDate(),
  )}`
}

/** "HH:mm" theo đồng hồ phòng khám. */
export function clinicTime(now: Date = new Date()): IsoTime {
  const shifted = new Date(now.getTime() + CLINIC_OFFSET_MS)
  return `${pad2(shifted.getUTCHours())}:${pad2(shifted.getUTCMinutes())}`
}

/** @deprecated dùng clinicDate — giữ alias để đọc dễ hơn ở UI. */
export const todayIso = clinicDate

export function dayOfWeek(date: IsoDate): Weekday | null {
  const parts = parseIsoDateParts(date)
  if (!parts) return null
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day),
  ).getUTCDay() as Weekday
}

export function addDaysIso(date: IsoDate, days: number): IsoDate | null {
  const parts = parseIsoDateParts(date)
  if (!parts) return null
  const next = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day) + days * DAY_MS,
  )
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(
    next.getUTCDate(),
  )}`
}

/** Số ngày từ hôm nay tới ngày hẹn (âm nếu đã qua). */
export function daysFromToday(
  date: IsoDate,
  now: Date = new Date(),
): number | null {
  const parts = parseIsoDateParts(date)
  if (!parts) return null
  const target = Date.UTC(parts.year, parts.month - 1, parts.day)
  const today = clinicDate(now)
  const todayParts = parseIsoDateParts(today)
  if (!todayParts) return null
  const base = Date.UTC(
    todayParts.year,
    todayParts.month - 1,
    todayParts.day,
  )
  return Math.round((target - base) / DAY_MS)
}

/** Chỉ nhận hôm nay..+7 ngày (tính theo ngày phòng khám). */
export function isWithinBookingWindow(
  date: IsoDate,
  now: Date = new Date(),
): boolean {
  const diff = daysFromToday(date, now)
  return diff !== null && diff >= 0 && diff <= MAX_ADVANCE_DAYS
}

/** Thời điểm bắt đầu slot dưới dạng Date (UTC instant). */
export function slotStartAt(
  date: IsoDate,
  slot: IsoTime,
): Date | null {
  const parts = parseIsoDateParts(date)
  if (!parts || !isSlotTime(slot)) return null
  const [hour, minute] = slot.split(':').map(Number)
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, hour, minute) -
      CLINIC_OFFSET_MS,
  )
}

/** Slot đã qua giờ hay chưa (bắt đầu <= hiện tại coi như đã qua). */
export function isSlotInPast(
  date: IsoDate,
  slot: IsoTime,
  now: Date = new Date(),
): boolean {
  const start = slotStartAt(date, slot)
  if (!start) return true
  return start.getTime() <= now.getTime()
}

/**
 * Slot vượt quá mốc now + 7 ngày (Rules kiểm tra theo timestamp, không theo
 * ngày). Ngày +7 vẫn hợp lệ nhưng các slot muộn hơn đúng 7*24h bị chặn.
 */
export function isSlotBeyondBookingWindow(
  date: IsoDate,
  slot: IsoTime,
  now: Date = new Date(),
): boolean {
  const start = slotStartAt(date, slot)
  if (!start) return true
  return start.getTime() > now.getTime() + MAX_ADVANCE_DAYS * DAY_MS
}

/** Sinh danh sách slot "HH:mm" từ các khung giờ, bước 30 phút. */
export function generateSlots(hours: readonly DayHours[]): IsoTime[] {
  const slots: IsoTime[] = []
  for (const range of hours) {
    if (!isSlotTime(range.start) || !isSlotTime(range.end)) continue
    const [startHour, startMinute] = range.start.split(':').map(Number)
    const [endHour, endMinute] = range.end.split(':').map(Number)
    let cursor = startHour * 60 + startMinute
    const end = endHour * 60 + endMinute
    while (cursor < end) {
      slots.push(`${pad2(Math.floor(cursor / 60))}:${pad2(cursor % 60)}`)
      cursor += SLOT_DURATION_MIN
    }
  }
  return slots
}

/** Slot theo thứ trong tuần của ngày; [] nếu ngày không hợp lệ. */
export function slotsForDate(
  date: IsoDate,
  weeklyHours: Record<Weekday, DayHours[]> = DEFAULT_WEEKLY_HOURS,
): IsoTime[] {
  const weekday = dayOfWeek(date)
  if (weekday === null) return []
  return generateSlots(weeklyHours[weekday] ?? [])
}

/**
 * Bung `weeklyHours` thành map phẳng cho Rules.
 * Key "1".."7" theo quy ước Rules `dayOfWeek()`: 1 = Thứ Hai … 7 = Chủ nhật.
 * Đây là nguồn `allowedSlotsByWeekday` của `clinic_config/schedule`.
 */
export function buildAllowedSlotsByWeekday(
  hours: Record<Weekday, DayHours[]> = DEFAULT_WEEKLY_HOURS,
): Record<string, IsoTime[]> {
  const result: Record<string, IsoTime[]> = {}
  for (const weekday of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    const rulesKey = weekday === 0 ? '7' : String(weekday)
    result[rulesKey] = generateSlots(hours[weekday] ?? [])
  }
  return result
}

/** Mảng phẳng slot đặc biệt cho `schedule_overrides/{date}.customSlotTimes`. */
export function buildCustomSlotTimes(hours: readonly DayHours[]): IsoTime[] {
  const seen = new Set<IsoTime>()
  for (const slot of generateSlots(hours)) seen.add(slot)
  return [...seen]
}

/** Danh sách 8 ngày được phép đặt (hôm nay..+7). */
export function bookableDates(now: Date = new Date()): IsoDate[] {
  const today = clinicDate(now)
  const dates: IsoDate[] = []
  for (let offset = 0; offset <= MAX_ADVANCE_DAYS; offset += 1) {
    const date = addDaysIso(today, offset)
    if (date) dates.push(date)
  }
  return dates
}

export interface BookingFormValues {
  guestName: string
  guestPhone: string
  /** Rỗng nếu không nhập. */
  dob: string
  scheduledDate: IsoDate
  scheduledSlot: IsoTime
  note: string
  consentGiven: boolean
}

export type BookingField =
  | 'guestName'
  | 'guestPhone'
  | 'dob'
  | 'scheduledDate'
  | 'scheduledSlot'
  | 'note'
  | 'consentGiven'

export type BookingErrors = Partial<Record<BookingField, string>>

export interface ValidateBookingOptions {
  now?: Date
  weeklyHours?: Record<Weekday, DayHours[]>
}

/**
 * Kiểm tra toàn bộ form đặt lịch. Trả object lỗi rỗng nếu hợp lệ.
 * Đây là kiểm tra phía client; transaction + Rules vẫn kiểm tra lại.
 */
export function validateBookingInput(
  values: BookingFormValues,
  options: ValidateBookingOptions = {},
): BookingErrors {
  const now = options.now ?? new Date()
  const weeklyHours = options.weeklyHours ?? DEFAULT_WEEKLY_HOURS
  const errors: BookingErrors = {}

  if (!isValidGuestName(values.guestName)) {
    errors.guestName = `Họ tên cần 1–${MAX_GUEST_NAME_LENGTH} ký tự.`
  }

  const phone = normalizePhone(values.guestPhone)
  if (!isValidPhone(phone)) {
    errors.guestPhone = 'Số điện thoại cần đúng 10 số và bắt đầu bằng 0.'
  }

  if (values.dob.trim() !== '') {
    if (!isIsoDate(values.dob)) {
      errors.dob = 'Ngày sinh cần đúng định dạng YYYY-MM-DD.'
    } else if ((daysFromToday(values.dob, now) ?? 0) > 0) {
      errors.dob = 'Ngày sinh không được ở tương lai.'
    }
  }

  const dateValid = isIsoDate(values.scheduledDate)
  if (!dateValid) {
    errors.scheduledDate = 'Ngày hẹn cần đúng định dạng YYYY-MM-DD.'
  } else if (!isWithinBookingWindow(values.scheduledDate, now)) {
    errors.scheduledDate = 'Chỉ nhận đặt lịch từ hôm nay đến 7 ngày tới.'
  }

  if (!isSlotTime(values.scheduledSlot)) {
    errors.scheduledSlot = 'Khung giờ cần đúng dạng HH:mm và bước 30 phút.'
  } else if (dateValid) {
    const slots = slotsForDate(values.scheduledDate, weeklyHours)
    if (!slots.includes(values.scheduledSlot)) {
      errors.scheduledSlot = 'Khung giờ không thuộc lịch làm việc của ngày này.'
    } else if (isSlotInPast(values.scheduledDate, values.scheduledSlot, now)) {
      errors.scheduledSlot = 'Khung giờ này đã qua, vui lòng chọn giờ khác.'
    } else if (
      isSlotBeyondBookingWindow(
        values.scheduledDate,
        values.scheduledSlot,
        now,
      )
    ) {
      errors.scheduledSlot =
        'Khung giờ này vượt quá 7 ngày, vui lòng chọn giờ sớm hơn.'
    }
  }

  if (values.note.length > MAX_NOTE_LENGTH) {
    errors.note = `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`
  }

  if (values.consentGiven !== true) {
    errors.consentGiven =
      'Cần đồng ý xử lý dữ liệu cá nhân (Nghị định 13/2023) để đặt lịch.'
  }

  return errors
}

export function isValidBookingInput(
  values: BookingFormValues,
  options: ValidateBookingOptions = {},
): boolean {
  return Object.keys(validateBookingInput(values, options)).length === 0
}
