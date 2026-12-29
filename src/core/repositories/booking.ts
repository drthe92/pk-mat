/**
 * Repository Đặt lịch — toàn bộ truy cập Firestore của module nằm ở đây.
 * UI không gọi thẳng SDK.
 *
 * Ghi chú quan trọng:
 * - ID document counter do Rules quy định: `date + '_' + HHmm`, tức
 *   `2026-12-08_1800` (bỏ dấu hai chấm khỏi giờ) — plan-neon-gap §7(a).
 * - `schedule_overrides.isClosed` / `closedSlots` là nguồn sự thật duy nhất
 *   cho ngày nghỉ; không đọc `reason` để quyết định.
 * - `appointments` cấm anonymous `list`; vì vậy "Lịch của tôi" dùng chỉ mục ID
 *   lưu trong phiên (localStorage) + `get` từng lịch của chủ sở hữu, không
 *   query cả collection.
 */

import type { DocumentData, DocumentSnapshot } from 'firebase/firestore'
import {
  collection,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore'
import { ensureAnonymousAuth, getFirebaseClient } from '../firebaseClient'
import {
  DEFAULT_WEEKLY_HOURS,
  MAX_PER_SLOT,
  buildAllowedSlotsByWeekday,
  buildCustomSlotTimes,
  cloneWeeklyHours,
  isIsoDate,
  isSlotBeyondBookingWindow,
  isSlotInPast,
  isSlotTime,
  normalizePhone,
  slotStartAt,
  slotsForDate,
  validateBookingInput,
  type BookingErrors,
  type BookingFormValues,
} from '../validators/booking'
import type {
  Appointment,
  DayHours,
  IsoDate,
  IsoTime,
  SlotCounter,
  Weekday,
  WithId,
} from '../../types/firestore'

export const SLOT_FULL_MESSAGE = 'Khung giờ vừa đầy, vui lòng chọn giờ khác'
export const OFFLINE_MESSAGE =
  'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại'
export const CLOSED_MESSAGE = 'Ngày hoặc khung giờ này phòng khám nghỉ'

export type BookingErrorCode =
  | 'offline'
  | 'invalid_input'
  | 'closed'
  | 'slot_full'
  | 'not_owner'
  | 'already_cancelled'
  | 'cancel_too_late'
  | 'counter_missing'
  | 'permission_denied'
  | 'unknown'

export class BookingError extends Error {
  readonly code: BookingErrorCode
  readonly fieldErrors?: BookingErrors

  constructor(
    code: BookingErrorCode,
    message: string,
    fieldErrors?: BookingErrors,
  ) {
    super(message)
    this.name = 'BookingError'
    this.code = code
    this.fieldErrors = fieldErrors
  }
}

export type SlotStatus = 'mo' | 'da_day' | 'het_cho' | 'nghi'

export interface AvailabilitySlot {
  slot: IsoTime
  status: SlotStatus
  count: number
  remaining: number
  max: number
  /** Đã qua giờ theo đồng hồ phòng khám; UI hiển thị riêng. */
  isPast: boolean
  /** Vượt mốc now + 7 ngày (Rules chặn theo timestamp). */
  isBeyondWindow: boolean
}

export interface AvailabilityDay {
  date: IsoDate
  isClosed: boolean
  closedSlots: IsoTime[]
  maxPerSlot: number
  slots: AvailabilitySlot[]
}

export interface BookAppointmentInput {
  guestName: string
  guestPhone: string
  /** Rỗng/null nếu không nhập. */
  dob?: string | null
  scheduledDate: IsoDate
  scheduledSlot: IsoTime
  note?: string
  consentGiven: boolean
}

export interface BookedAppointment {
  appointmentId: string
  scheduledDate: IsoDate
  scheduledSlot: IsoTime
  count: number
}

export type AppointmentWithId = WithId<Appointment>

interface BookingSettings {
  weeklyHours: Record<Weekday, DayHours[]>
  maxPatientsPerSlot: number
  maxAdvanceDays: number
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function minutesOf(value: string): number | null {
  if (!isSlotTime(value)) return null
  const [hour, minute] = value.split(':').map(Number)
  return hour * 60 + minute
}

function asDayHours(value: unknown): DayHours[] | null {
  if (!Array.isArray(value)) return null
  const ranges: DayHours[] = []
  for (const entry of value) {
    if (!isRecord(entry)) continue
    const start = entry.start
    const end = entry.end
    if (typeof start !== 'string' || typeof end !== 'string') continue
    const startMin = minutesOf(start)
    const endMin = minutesOf(end)
    if (startMin === null || endMin === null || startMin >= endMin) continue
    ranges.push({ start, end })
  }
  return ranges
}

function resolveWeeklyHours(raw: unknown): Record<Weekday, DayHours[]> {
  const fallback = cloneWeeklyHours()
  if (!isRecord(raw)) return fallback

  const result = cloneWeeklyHours()
  for (const weekday of [0, 1, 2, 3, 4, 5, 6] as Weekday[]) {
    const ranges = asDayHours(raw[String(weekday)])
    if (ranges) result[weekday] = ranges
  }
  return result
}

function clampMaxPerSlot(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return MAX_PER_SLOT
  const whole = Math.trunc(value)
  if (whole < 0) return 0
  // Rules cứng <= 3; cấu hình lớn hơn cũng không qua được.
  return Math.min(whole, MAX_PER_SLOT)
}

async function readSettings(): Promise<BookingSettings> {
  const { db } = getFirebaseClient()
  const snapshot = await getDoc(doc(db, 'clinic_config', 'schedule'))
  if (!snapshot.exists()) {
    return {
      weeklyHours: cloneWeeklyHours(DEFAULT_WEEKLY_HOURS),
      maxPatientsPerSlot: MAX_PER_SLOT,
      maxAdvanceDays: 7,
    }
  }

  const data = snapshot.data()
  return {
    weeklyHours: resolveWeeklyHours(data.weeklyHours),
    maxPatientsPerSlot: clampMaxPerSlot(data.maxPatientsPerSlot),
    maxAdvanceDays:
      typeof data.maxAdvanceDays === 'number' && data.maxAdvanceDays > 0
        ? Math.min(Math.trunc(data.maxAdvanceDays), 7)
        : 7,
  }
}

/** ID counter đúng như Rules: `YYYY-MM-DD_HHmm` (không dấu hai chấm). */
export function slotCounterId(date: IsoDate, slot: IsoTime): string {
  return `${date}_${slot.replace(':', '')}`
}

function readOverride(data: DocumentData): {
  isClosed: boolean
  closedSlots: IsoTime[]
  customSlotTimes: IsoTime[]
  maxPerSlot: number | null
} {
  const closedSlots = Array.isArray(data.closedSlots)
    ? (data.closedSlots as unknown[]).filter(
        (slot): slot is IsoTime => typeof slot === 'string' && isSlotTime(slot),
      )
    : []
  const rawCustomSlotTimes = Array.isArray(data.customSlotTimes)
    ? (data.customSlotTimes as unknown[]).filter(
        (slot): slot is IsoTime => typeof slot === 'string' && isSlotTime(slot),
      )
    : []
  const derivedCustomSlotTimes =
    rawCustomSlotTimes.length > 0
      ? rawCustomSlotTimes
      : buildCustomSlotTimes(asDayHours(data.customSlots) ?? [])
  return {
    isClosed: data.isClosed === true,
    closedSlots,
    customSlotTimes: derivedCustomSlotTimes,
    maxPerSlot:
      typeof data.maxPatientsPerSlot === 'number'
        ? clampMaxPerSlot(data.maxPatientsPerSlot)
        : null,
  }
}

function counterCount(snapshot: DocumentSnapshot<DocumentData>): number {
  if (!snapshot.exists()) return 0
  const value = snapshot.data().count
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.trunc(value)
}

function isPermissionDenied(error: unknown): boolean {
  return (
    isRecord(error) && (error as { code?: unknown }).code === 'permission-denied'
  )
}

function isOfflineError(error: unknown): boolean {
  if (!isRecord(error)) return false
  const code = (error as { code?: unknown }).code
  return code === 'unavailable' || code === 'deadline-exceeded'
}

function ensureOnline(): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new BookingError('offline', OFFLINE_MESSAGE)
  }
}

/* ------------------------------------------------------------------ */
/* Đọc lịch                                                            */
/* ------------------------------------------------------------------ */

/** Khung giờ tuần; dùng DEFAULT_WEEKLY_HOURS nếu chưa có document. */
export async function getWeeklyHours(): Promise<Record<Weekday, DayHours[]>> {
  const settings = await readSettings()
  return cloneWeeklyHours(settings.weeklyHours)
}

/**
 * Staff lưu lịch mở cửa. Luôn ghi kèm `allowedSlotsByWeekday` đã bung sẵn để
 * Rules kiểm tra slot ngoài giờ mà không phải vòng lặp.
 */
export async function saveWeeklyHours(
  weeklyHours: Record<Weekday, DayHours[]>,
  updatedBy: string,
): Promise<void> {
  ensureOnline()
  const clean = cloneWeeklyHours(weeklyHours)
  const { db } = getFirebaseClient()
  await setDoc(
    doc(db, 'clinic_config', 'schedule'),
    {
      weeklyHours: clean,
      allowedSlotsByWeekday: buildAllowedSlotsByWeekday(clean),
      updatedAt: serverTimestamp(),
      updatedBy,
    },
    { merge: true },
  )
}

export interface ScheduleOverrideInput {
  isClosed: boolean
  closedSlots?: IsoTime[]
  customSlots?: DayHours[] | null
  /** Bỏ trống thì tự sinh từ `customSlots`. */
  customSlotTimes?: IsoTime[]
  maxPatientsPerSlot?: number | null
  reason?: string | null
}

/**
 * Staff lưu ngày nghỉ / slot đặc biệt. Luôn ghi mảng phẳng `customSlotTimes`
 * để Rules đối chiếu trực tiếp.
 */
export async function saveScheduleOverride(
  date: IsoDate,
  input: ScheduleOverrideInput,
  updatedBy: string,
): Promise<void> {
  ensureOnline()
  if (!isIsoDate(date)) {
    throw new BookingError('invalid_input', 'Ngày không hợp lệ.')
  }
  const customSlots = input.customSlots ?? []
  const customSlotTimes =
    input.customSlotTimes ?? buildCustomSlotTimes(customSlots)
  const { db } = getFirebaseClient()
  await setDoc(doc(db, 'schedule_overrides', date), {
    isClosed: input.isClosed === true,
    closedSlots: input.closedSlots ?? [],
    customSlots: input.customSlots ?? null,
    customSlotTimes,
    maxPatientsPerSlot: input.maxPatientsPerSlot ?? null,
    reason: input.reason ?? null,
    updatedAt: serverTimestamp(),
    updatedBy,
  })
}

/**
 * Tình trạng từng slot của một ngày: override (nghỉ) + slot_counters (đếm).
 * Ngày đóng cả ngày -> mọi slot `nghi`. Capacity 0 -> `het_cho`.
 */
export async function getAvailability(
  date: IsoDate,
): Promise<AvailabilityDay> {
  if (!isIsoDate(date)) {
    throw new BookingError('invalid_input', 'Ngày không hợp lệ.')
  }

  const { db } = getFirebaseClient()
  const settings = await readSettings()

  const overrideSnap = await getDoc(doc(db, 'schedule_overrides', date))
  const override = overrideSnap.exists()
    ? readOverride(overrideSnap.data())
    : {
        isClosed: false,
        closedSlots: [] as IsoTime[],
        customSlotTimes: [] as IsoTime[],
        maxPerSlot: null,
      }

  const baseMax = override.maxPerSlot ?? settings.maxPatientsPerSlot
  const baseSlots = slotsForDate(date, settings.weeklyHours)
  const slots = [...new Set([...baseSlots, ...override.customSlotTimes])].sort()

  const counters = await Promise.all(
    slots.map((slot) =>
      getDoc(doc(db, 'slot_counters', slotCounterId(date, slot))),
    ),
  )

  const now = new Date()
  const availabilitySlots = slots.map((slot, index): AvailabilitySlot => {
    const count = counterCount(counters[index])
    const isClosedSlot =
      override.isClosed || override.closedSlots.includes(slot)

    let status: SlotStatus
    if (isClosedSlot) status = 'nghi'
    else if (baseMax <= 0) status = 'het_cho'
    else if (count >= baseMax) status = 'da_day'
    else status = 'mo'

    return {
      slot,
      status,
      count,
      remaining: Math.max(0, baseMax - count),
      max: baseMax,
      isPast: isSlotInPast(date, slot, now),
      isBeyondWindow: isSlotBeyondBookingWindow(date, slot, now),
    }
  })

  return {
    date,
    isClosed: override.isClosed,
    closedSlots: override.closedSlots,
    maxPerSlot: baseMax,
    slots: availabilitySlots,
  }
}

/* ------------------------------------------------------------------ */
/* Đặt lịch                                                            */
/* ------------------------------------------------------------------ */

/**
 * Đặt lịch: 1 transaction đọc override + counter, tạo appointment và
 * tăng counter đúng +1 (hoặc tạo mới count = 1) để qua Rules.
 */
export async function bookAppointment(
  input: BookAppointmentInput,
): Promise<BookedAppointment> {
  ensureOnline()

  const values: BookingFormValues = {
    guestName: input.guestName.trim(),
    guestPhone: normalizePhone(input.guestPhone),
    dob: input.dob?.trim() ?? '',
    scheduledDate: input.scheduledDate,
    scheduledSlot: input.scheduledSlot,
    note: input.note?.trim() ?? '',
    consentGiven: input.consentGiven,
  }

  const fieldErrors = validateBookingInput(values)
  if (Object.keys(fieldErrors).length > 0) {
    const firstMessage =
      Object.values(fieldErrors)[0] ?? 'Thông tin đặt lịch chưa hợp lệ.'
    throw new BookingError('invalid_input', firstMessage, fieldErrors)
  }

  const user = await ensureAnonymousAuth()
  const { db } = getFirebaseClient()
  const settings = await readSettings()

  const start = slotStartAt(values.scheduledDate, values.scheduledSlot)
  if (!start) {
    throw new BookingError('invalid_input', 'Ngày hoặc giờ hẹn không hợp lệ.')
  }

  const overrideRef = doc(
    db,
    'schedule_overrides',
    values.scheduledDate,
  )
  const counterRef = doc(
    db,
    'slot_counters',
    slotCounterId(values.scheduledDate, values.scheduledSlot),
  )
  const appointmentsRef = collection(db, 'appointments')

  const fallbackMax = Math.min(settings.maxPatientsPerSlot, MAX_PER_SLOT)

  try {
    const booked = await runTransaction(db, async (transaction) => {
      const overrideSnap = await transaction.get(overrideRef)
      let maxPerSlot = fallbackMax

      if (overrideSnap.exists()) {
        const override = readOverride(overrideSnap.data())
        if (override.isClosed) {
          throw new BookingError('closed', CLOSED_MESSAGE)
        }
        if (override.closedSlots.includes(values.scheduledSlot)) {
          throw new BookingError('closed', CLOSED_MESSAGE)
        }
        if (override.maxPerSlot !== null) maxPerSlot = override.maxPerSlot
      }

      const counterSnap = await transaction.get(counterRef)
      const currentCount = counterCount(counterSnap)
      const effectiveMax = Math.min(maxPerSlot, MAX_PER_SLOT)

      if (effectiveMax <= 0 || currentCount >= effectiveMax) {
        throw new BookingError('slot_full', SLOT_FULL_MESSAGE)
      }

      const nextCount = currentCount + 1
      const appointmentRef = doc(appointmentsRef)

      transaction.set(appointmentRef, {
        guestName: values.guestName,
        guestPhone: values.guestPhone,
        guestDob: values.dob === '' ? null : values.dob,
        scheduledDate: values.scheduledDate,
        scheduledSlot: values.scheduledSlot,
        slotStartAt: Timestamp.fromDate(start),
        notes: values.note,
        status: 'booked',
        bookedByUid: user.uid,
        patientId: null,
        encounterId: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } satisfies Omit<Appointment, 'createdAt' | 'updatedAt'> & {
        createdAt: unknown
        updatedAt: unknown
      })

      transaction.set(counterRef, {
        date: values.scheduledDate,
        slotTime: values.scheduledSlot,
        count: nextCount,
        lastApptId: appointmentRef.id,
        updatedAt: serverTimestamp(),
      } satisfies Omit<SlotCounter, 'updatedAt'> & { updatedAt: unknown })

      return {
        appointmentId: appointmentRef.id,
        scheduledDate: values.scheduledDate,
        scheduledSlot: values.scheduledSlot,
        count: nextCount,
      }
    })

    rememberAppointmentId(user.uid, booked.appointmentId)
    return booked
  } catch (error) {
    if (error instanceof BookingError) throw error
    if (isOfflineError(error)) {
      throw new BookingError('offline', OFFLINE_MESSAGE)
    }
    if (isPermissionDenied(error)) {
      throw new BookingError(
        'permission_denied',
        'Không đặt được lịch do bị từ chối. Vui lòng tải lại trang và thử lại.',
      )
    }
    throw new BookingError(
      'unknown',
      'Không đặt được lịch. Vui lòng kiểm tra kết nối và thử lại.',
    )
  }
}

/* ------------------------------------------------------------------ */
/* Hủy lịch                                                            */
/* ------------------------------------------------------------------ */

function assertOwnerBookable(
  snapshot: DocumentSnapshot<DocumentData>,
  uid: string,
): Appointment {
  if (!snapshot.exists()) {
    throw new BookingError('unknown', 'Không tìm thấy lịch hẹn.')
  }
  const data = snapshot.data() as Appointment
  if (data.bookedByUid !== uid) {
    throw new BookingError('not_owner', 'Bạn không thể hủy lịch này.')
  }
  if (data.status !== 'booked') {
    throw new BookingError(
      'already_cancelled',
      'Lịch này không còn ở trạng thái có thể hủy.',
    )
  }
  const startMillis =
    data.slotStartAt instanceof Timestamp ? data.slotStartAt.toMillis() : 0
  if (startMillis <= Date.now()) {
    throw new BookingError(
      'cancel_too_late',
      'Chỉ có thể hủy trước giờ hẹn.',
    )
  }
  return data
}

/**
 * Khách tự hủy lịch của mình trước giờ hẹn: 1 transaction đổi appointment
 * sang cancelled và giảm counter đúng 1, kèm cancelledApptId (theo Rules).
 */
export async function cancelMyAppointment(
  appointmentId: string,
): Promise<void> {
  ensureOnline()

  if (!appointmentId) {
    throw new BookingError('invalid_input', 'Thiếu mã lịch hẹn.')
  }

  const user = await ensureAnonymousAuth()
  const { db } = getFirebaseClient()
  const appointmentRef = doc(db, 'appointments', appointmentId)

  try {
    await runTransaction(db, async (transaction) => {
      const appointmentSnap = await transaction.get(appointmentRef)
      const data = assertOwnerBookable(appointmentSnap, user.uid)

      const counterRef = doc(
        db,
        'slot_counters',
        slotCounterId(data.scheduledDate, data.scheduledSlot),
      )
      const counterSnap = await transaction.get(counterRef)
      if (!counterSnap.exists() || counterCount(counterSnap) < 1) {
        throw new BookingError(
          'counter_missing',
          'Không thể hủy lúc này vì bộ đếm slot không khớp. Vui lòng liên hệ phòng khám.',
        )
      }

      transaction.update(appointmentRef, {
        status: 'cancelled',
        cancelledAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })

      transaction.update(counterRef, {
        count: counterCount(counterSnap) - 1,
        cancelledApptId: appointmentId,
        updatedAt: serverTimestamp(),
      })
    })
  } catch (error) {
    if (error instanceof BookingError) throw error
    if (isOfflineError(error)) {
      throw new BookingError('offline', OFFLINE_MESSAGE)
    }
    if (isPermissionDenied(error)) {
      throw new BookingError(
        'permission_denied',
        'Không hủy được lịch do bị từ chối. Vui lòng tải lại trang và thử lại.',
      )
    }
    throw new BookingError(
      'unknown',
      'Không hủy được lịch. Vui lòng kiểm tra kết nối và thử lại.',
    )
  }
}

/* ------------------------------------------------------------------ */
/* Lịch của tôi (theo phiên)                                           */
/* ------------------------------------------------------------------ */

/*
 * Rules cấm anonymous `list` appointments (đúng yêu cầu bảo mật), nên không
 * thể query `where bookedByUid == uid`. Giải pháp trong giới hạn Rules:
 * lưu ID lịch đã đặt của phiên vào localStorage theo UID, rồi `get` từng
 * document (owner được get). Không đọc/không list lịch của người khác.
 */

const MEMORY_IDS = new Map<string, Set<string>>()
const STORAGE_PREFIX = 'pk-mat.my-appointments.'

function storageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid}`
}

function readStoredIds(uid: string): string[] {
  const memory = MEMORY_IDS.get(uid)
  const ids = new Set<string>(memory ?? [])

  if (typeof localStorage !== 'undefined') {
    try {
      const raw = localStorage.getItem(storageKey(uid))
      if (raw) {
        const parsed: unknown = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          for (const value of parsed) {
            if (typeof value === 'string' && value) ids.add(value)
          }
        }
      }
    } catch {
      // localStorage bị chặn/hỏng: vẫn dùng bộ nhớ phiên.
    }
  }

  return [...ids]
}

function rememberAppointmentId(uid: string, appointmentId: string): void {
  const ids = MEMORY_IDS.get(uid) ?? new Set<string>()
  ids.add(appointmentId)
  MEMORY_IDS.set(uid, ids)

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(storageKey(uid), JSON.stringify([...ids]))
    } catch {
      // Không lưu được localStorage thì chỉ nhớ trong phiên hiện tại.
    }
  }
}

function createdAtMillis(data: Appointment): number {
  const value: unknown = data.createdAt
  if (value instanceof Timestamp) return value.toMillis()
  if (isRecord(value) && typeof value.seconds === 'number') {
    return value.seconds * 1000
  }
  return 0
}

/**
 * Xóa danh sách lịch đã nhớ trên máy này (chỉ localStorage + bộ nhớ phiên).
 * Không gọi Firestore, không hủy lịch thật.
 */
export function clearMyAppointmentsLocal(): void {
  MEMORY_IDS.clear()
  if (typeof localStorage === 'undefined') return
  try {
    const keys: string[] = []
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key && key.startsWith(STORAGE_PREFIX)) keys.push(key)
    }
    for (const key of keys) localStorage.removeItem(key)
  } catch {
    // localStorage bị chặn: bộ nhớ phiên đã xóa ở trên là đủ.
  }
}

/**
 * Lịch của phiên hiện tại, mới nhất trước. Chỉ đọc đúng các ID đã đặt trong
 * phiên (localStorage) — không list toàn bộ collection.
 */
export async function listMyAppointments(): Promise<AppointmentWithId[]> {
  const user = await ensureAnonymousAuth()
  const { db } = getFirebaseClient()
  const ids = readStoredIds(user.uid)
  if (ids.length === 0) return []

  const results = await Promise.all(
    ids.map(async (id): Promise<AppointmentWithId | null> => {
      try {
        const snapshot = await getDoc(doc(db, 'appointments', id))
        if (!snapshot.exists()) return null
        const data = snapshot.data() as Appointment
        if (data.bookedByUid !== user.uid) return null
        return { ...data, id }
      } catch {
        // Lịch đã bị xóa/không còn quyền đọc: bỏ qua, không làm hỏng danh sách.
        return null
      }
    }),
  )

  return results
    .filter((item): item is AppointmentWithId => item !== null)
    .sort((a, b) => createdAtMillis(b) - createdAtMillis(a))
}
