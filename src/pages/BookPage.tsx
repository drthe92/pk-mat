import { useEffect, useRef, useState, type FormEvent } from 'react'
import { KbdHint } from '../components/KbdHint'
import { isFirebaseConfigured } from '../core/firebaseClient'
import { useShortcuts } from '../core/shortcuts'
import {
  BookingError,
  bookAppointment,
  cancelMyAppointment,
  clearMyAppointmentsLocal,
  getAvailability,
  listMyAppointments,
  type AppointmentWithId,
  type AvailabilityDay,
  type BookedAppointment,
} from '../core/repositories'
import {
  bookableDates,
  isSlotBeyondBookingWindow,
  isSlotInPast,
  normalizePhone,
  validateBookingInput,
  type BookingErrors,
  type BookingFormValues,
} from '../core/validators'
import type { IsoTime } from '../types/firestore'

const FIELD_CLASS =
  'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-50 disabled:text-slate-400'

const COMBO_BOOK_SUBMIT = { code: 'Enter', ctrl: true } as const

function formatDateVi(dateIso: string): string {
  const date = new Date(`${dateIso}T12:00:00+07:00`)
  return new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date)
}

function formatTimestampVi(value: AppointmentWithId['slotStartAt']): string {
  return new Intl.DateTimeFormat('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(value.toDate())
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof BookingError ? error.message : fallback
}

/** 0912345678 -> 0912***678 (che mờ SĐT ở "Lịch của tôi"). */
function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, '')
  if (digits.length <= 6) return phone
  return `${digits.slice(0, 4)}***${digits.slice(-3)}`
}

function FieldError({ message }: { message?: string }) {
  if (!message) return null
  return <p className="mt-1 text-xs text-red-600">{message}</p>
}

function StatusBadge({ children }: { children: string }) {
  return (
    <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      {children}
    </span>
  )
}

function appointmentStatusLabel(
  appointment: AppointmentWithId,
  nowMs: number,
): string {
  switch (appointment.status) {
    case 'booked':
      return appointment.slotStartAt.toMillis() > nowMs
        ? 'Đã đặt'
        : 'Đã qua giờ hẹn'
    case 'checked_in':
      return 'Đã tiếp nhận'
    case 'completed':
      return 'Đã khám'
    case 'cancelled':
      return 'Đã hủy'
    case 'no_show':
      return 'Không đến'
    default:
      return appointment.status
  }
}

interface BookingFormState {
  guestName: string
  guestPhone: string
  dob: string
  note: string
  consentGiven: boolean
}

interface SuccessInfo {
  appointmentId: string
  scheduledDate: string
  scheduledSlot: IsoTime
  guestName: string
  guestPhone: string
  note: string
}

interface SlotsState {
  date: string | null
  day: AvailabilityDay | null
  error: string | null
}

export function BookPage() {
  const configured = isFirebaseConfigured()
  const [dates] = useState(() => bookableDates())
  const [selectedDate, setSelectedDate] = useState(dates[0])
  const [slotsState, setSlotsState] = useState<SlotsState>({
    date: null,
    day: null,
    error: null,
  })
  const [selectedSlot, setSelectedSlot] = useState<IsoTime | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const [clock, setClock] = useState(() => new Date())

  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [form, setForm] = useState<BookingFormState>({
    guestName: '',
    guestPhone: '',
    dob: '',
    note: '',
    consentGiven: false,
  })
  const [formErrors, setFormErrors] = useState<BookingErrors>({})
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [success, setSuccess] = useState<SuccessInfo | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [myAppointments, setMyAppointments] = useState<AppointmentWithId[]>([])
  const [mineLoading, setMineLoading] = useState(true)
  const [mineError, setMineError] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)

  const formRef = useRef<HTMLFormElement>(null)

  const availability =
    slotsState.date === selectedDate ? slotsState.day : null
  const slotsError = slotsState.date === selectedDate ? slotsState.error : null
  const loadingSlots =
    configured && online && slotsState.date !== selectedDate
  const loadingMine = configured && mineLoading

  const today = dates[0]
  const tomorrow = dates[1]

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    function goOnline() {
      setOnline(true)
      setRefreshKey((value) => value + 1)
    }
    function goOffline() {
      setOnline(false)
    }
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  useEffect(() => {
    if (!configured || !online) return

    let cancelled = false

    getAvailability(selectedDate)
      .then((day) => {
        if (!cancelled) {
          setSlotsState({ date: selectedDate, day, error: null })
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSlotsState({
            date: selectedDate,
            day: null,
            error: errorMessage(
              error,
              'Không tải được chỗ trống. Vui lòng thử lại.',
            ),
          })
        }
      })

    return () => {
      cancelled = true
    }
  }, [configured, online, refreshKey, selectedDate])

  useEffect(() => {
    if (!configured) return

    let cancelled = false

    listMyAppointments()
      .then((items) => {
        if (!cancelled) {
          setMyAppointments(items)
          setMineError(null)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setMineError(
            errorMessage(error, 'Không tải được lịch của bạn. Vui lòng thử lại.'),
          )
        }
      })
      .finally(() => {
        if (!cancelled) setMineLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [configured, refreshKey])

  function chooseDate(date: string) {
    if (!dates.includes(date)) return
    setSelectedDate(date)
    setSelectedSlot(null)
    setSubmitError(null)
    setFormErrors({})
  }

  function updateField<K extends keyof BookingFormState>(
    key: K,
    value: BookingFormState[K],
  ) {
    setForm((current) => ({ ...current, [key]: value }))
    setFormErrors((current) => ({ ...current, [key]: undefined }))
  }

  function resetForm() {
    setForm({
      guestName: '',
      guestPhone: '',
      dob: '',
      note: '',
      consentGiven: false,
    })
    setFormErrors({})
    setSubmitError(null)
    setSelectedSlot(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitError(null)
    setNotice(null)

    if (!selectedSlot) {
      setSubmitError('Vui lòng chọn một khung giờ còn chỗ.')
      return
    }
    if (!online) {
      setSubmitError(
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
      )
      return
    }

    const values: BookingFormValues = {
      guestName: form.guestName,
      guestPhone: form.guestPhone,
      dob: form.dob,
      scheduledDate: selectedDate,
      scheduledSlot: selectedSlot,
      note: form.note,
      consentGiven: form.consentGiven,
    }

    const errors = validateBookingInput(values)
    setFormErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSubmitting(true)
    try {
      const booked: BookedAppointment = await bookAppointment({
        guestName: values.guestName,
        guestPhone: values.guestPhone,
        dob: values.dob,
        scheduledDate: values.scheduledDate,
        scheduledSlot: values.scheduledSlot,
        note: values.note,
        consentGiven: values.consentGiven,
      })

      setSuccess({
        appointmentId: booked.appointmentId,
        scheduledDate: booked.scheduledDate,
        scheduledSlot: booked.scheduledSlot,
        guestName: values.guestName.trim(),
        guestPhone: normalizePhone(values.guestPhone),
        note: values.note.trim(),
      })
      resetForm()
      setRefreshKey((value) => value + 1)
    } catch (error) {
      if (error instanceof BookingError && error.fieldErrors) {
        setFormErrors(error.fieldErrors)
      }
      setSubmitError(
        errorMessage(error, 'Không đặt được lịch. Vui lòng thử lại.'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancel(appointmentId: string) {
    if (!online) {
      setMineError(
        'Mất kết nối mạng — hệ thống tạm dừng, vui lòng kết nối lại.',
      )
      return
    }
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Bạn chắc chắn muốn hủy lịch hẹn này?')
    ) {
      return
    }

    setCancellingId(appointmentId)
    setMineError(null)
    setSubmitError(null)
    setNotice(null)

    try {
      await cancelMyAppointment(appointmentId)
      setNotice('Đã hủy lịch hẹn.')
      if (success?.appointmentId === appointmentId) setSuccess(null)
      setRefreshKey((value) => value + 1)
    } catch (error) {
      setMineError(
        errorMessage(error, 'Không hủy được lịch. Vui lòng thử lại.'),
      )
    } finally {
      setCancellingId(null)
    }
  }

  const bookingDisabled =
    !configured || !online || submitting || !selectedSlot || !form.consentGiven

  useShortcuts('book', {
    'book.submit': () => {
      if (bookingDisabled) return
      formRef.current?.requestSubmit()
    },
  })

  function handleClearList() {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        'Xóa danh sách lịch đã lưu trên máy này? Lịch thật vẫn được giữ, chỉ danh sách trên trình duyệt bị xóa.',
      )
    ) {
      return
    }
    clearMyAppointmentsLocal()
    setMyAppointments([])
    setMineError(null)
    setNotice('Đã xóa danh sách lịch đã lưu trên máy này.')
  }

  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
          Cổng công khai
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Đặt lịch khám
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Chọn ngày và khung giờ còn chỗ. Mỗi slot 30 phút, tối đa 3 bệnh nhân.
          Chỉ nhận đặt trước tối đa 7 ngày.
        </p>
      </div>

      {!online && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p className="font-semibold">Mất kết nối mạng</p>
          <p className="mt-1">
            Hệ thống tạm dừng, vui lòng kết nối lại. Nút đặt/hủy lịch đang bị
            khóa.
          </p>
        </div>
      )}

      {!configured && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Chưa cấu hình Firebase. Chạy Emulator rồi `npm run dev`, hoặc điền
          `.env.local` từ `.env.example`.
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
        >
          {notice}
        </div>
      )}

      {success ? (
        <div className="space-y-4 rounded-2xl border border-teal-200 bg-teal-50/60 p-5">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
              Đặt lịch thành công
            </p>
            <h2 className="mt-1 text-xl font-bold text-slate-900">
              {formatDateVi(success.scheduledDate)} · {success.scheduledSlot}
            </h2>
          </div>

          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Họ tên</dt>
              <dd className="font-medium text-slate-900">{success.guestName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Số điện thoại</dt>
              <dd className="font-medium text-slate-900">{success.guestPhone}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Ghi chú</dt>
              <dd className="text-slate-900">
                {success.note || 'Không có'}
              </dd>
            </div>
          </dl>

          <p className="text-sm text-slate-600">
            Vui lòng đến trước giờ hẹn 5–10 phút. Bạn có thể tự hủy trước giờ
            hẹn.
          </p>

          <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Nếu mở từ Zalo/Facebook hoặc đổi thiết bị không thấy nút hủy, vui
            lòng gọi/nhắn Zalo{' '}
            <a href="tel:0973792103" className="font-semibold underline">
              0973792103
            </a>{' '}
            để phòng khám hỗ trợ hủy lịch.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCancel(success.appointmentId)}
              disabled={!online || cancellingId === success.appointmentId}
              className="rounded-lg border border-red-300 bg-white px-4 py-2 text-sm font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cancellingId === success.appointmentId
                ? 'Đang hủy…'
                : 'Hủy lịch này'}
            </button>
            <button
              type="button"
              onClick={() => {
                setSuccess(null)
                setNotice(null)
              }}
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-teal-800"
            >
              Đặt lịch khác
            </button>
          </div>
        </div>
      ) : (
        <form ref={formRef} onSubmit={handleSubmit} className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div className="flex-1">
                <label
                  htmlFor="booking-date"
                  className="text-sm font-semibold text-slate-800"
                >
                  Ngày khám
                </label>
                <input
                  id="booking-date"
                  type="date"
                  value={selectedDate}
                  min={today}
                  max={dates[dates.length - 1]}
                  onChange={(event) => chooseDate(event.target.value)}
                  className={FIELD_CLASS}
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => chooseDate(today)}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    selectedDate === today
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Hôm nay
                </button>
                <button
                  type="button"
                  onClick={() => chooseDate(tomorrow)}
                  className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                    selectedDate === tomorrow
                      ? 'border-teal-600 bg-teal-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  Ngày mai
                </button>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-slate-800">
                {formatDateVi(selectedDate)}
              </p>
              <button
                type="button"
                onClick={() => setRefreshKey((value) => value + 1)}
                disabled={!online || loadingSlots}
                className="text-xs font-medium text-teal-700 hover:underline disabled:text-slate-400"
              >
                Tải lại chỗ trống
              </button>
            </div>

            {loadingSlots && (
              <p className="mt-3 text-sm text-slate-500">
                Đang tải khung giờ…
              </p>
            )}

            {slotsError && (
              <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {slotsError}
              </p>
            )}

            {!loadingSlots && !slotsError && availability && (
              <>
                {availability.isClosed && (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                    Ngày này phòng khám nghỉ, vui lòng chọn ngày khác.
                  </p>
                )}
                {availability.slots.length === 0 ? (
                  <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
                    Ngày này không có khung giờ làm việc.
                  </p>
                ) : (
                  <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {availability.slots.map((slot) => {
                      const past = isSlotInPast(
                        availability.date,
                        slot.slot,
                        clock,
                      )
                      const beyondWindow = isSlotBeyondBookingWindow(
                        availability.date,
                        slot.slot,
                        clock,
                      )
                      const disabled =
                        !online ||
                        past ||
                        beyondWindow ||
                        slot.status !== 'mo' ||
                        slot.remaining <= 0
                      const selected = selectedSlot === slot.slot

                      let label: string
                      if (slot.status === 'nghi') label = 'Nghỉ'
                      else if (past) label = 'Đã qua giờ'
                      else if (beyondWindow) label = 'Ngoài 7 ngày'
                      else if (slot.status === 'het_cho') label = 'Hết chỗ'
                      else if (slot.status === 'da_day') label = 'Đã đầy'
                      else label = `Còn ${slot.remaining}/${slot.max}`

                      return (
                        <button
                          key={slot.slot}
                          type="button"
                          disabled={disabled}
                          aria-pressed={selected}
                          onClick={() => {
                            setSelectedSlot(slot.slot)
                            setFormErrors((current) => ({
                              ...current,
                              scheduledSlot: undefined,
                            }))
                            setSubmitError(null)
                          }}
                          className={`rounded-xl border px-3 py-2 text-left transition ${
                            selected
                              ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                              : disabled
                                ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-400'
                                : 'border-slate-300 bg-white text-slate-800 hover:border-teal-400 hover:bg-teal-50'
                          }`}
                        >
                          <span className="block text-sm font-semibold">
                            {slot.slot}
                          </span>
                          <span
                            className={`block text-xs ${
                              selected ? 'text-teal-50' : 'text-slate-500'
                            }`}
                          >
                            {label}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </>
            )}

            <FieldError message={formErrors.scheduledSlot} />
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <h2 className="text-base font-semibold text-slate-900">
              Thông tin người khám
            </h2>

            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="guest-name"
                  className="text-sm font-medium text-slate-700"
                >
                  Họ tên <span className="text-red-600">*</span>
                </label>
                <input
                  id="guest-name"
                  type="text"
                  value={form.guestName}
                  maxLength={120}
                  autoComplete="name"
                  onChange={(event) =>
                    updateField('guestName', event.target.value)
                  }
                  className={FIELD_CLASS}
                  aria-invalid={Boolean(formErrors.guestName)}
                />
                <FieldError message={formErrors.guestName} />
              </div>

              <div>
                <label
                  htmlFor="guest-phone"
                  className="text-sm font-medium text-slate-700"
                >
                  Số điện thoại <span className="text-red-600">*</span>
                </label>
                <input
                  id="guest-phone"
                  type="tel"
                  inputMode="numeric"
                  value={form.guestPhone}
                  maxLength={15}
                  autoComplete="tel"
                  placeholder="0912345678"
                  onChange={(event) =>
                    updateField('guestPhone', event.target.value)
                  }
                  className={FIELD_CLASS}
                  aria-invalid={Boolean(formErrors.guestPhone)}
                />
                <FieldError message={formErrors.guestPhone} />
              </div>

              <div>
                <label
                  htmlFor="guest-dob"
                  className="text-sm font-medium text-slate-700"
                >
                  Ngày sinh (tùy chọn)
                </label>
                <input
                  id="guest-dob"
                  type="date"
                  value={form.dob}
                  max={today}
                  onChange={(event) => updateField('dob', event.target.value)}
                  className={FIELD_CLASS}
                  aria-invalid={Boolean(formErrors.dob)}
                />
                <FieldError message={formErrors.dob} />
              </div>
            </div>

            <div className="mt-4">
              <label
                htmlFor="guest-note"
                className="text-sm font-medium text-slate-700"
              >
                Ghi chú
              </label>
              <textarea
                id="guest-note"
                value={form.note}
                maxLength={500}
                rows={3}
                placeholder="Ví dụ: tái khám, đo kính, bé 5 tuổi…"
                onChange={(event) => updateField('note', event.target.value)}
                className={FIELD_CLASS}
              />
              <FieldError message={formErrors.note} />
            </div>

            <label className="mt-4 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.consentGiven}
                onChange={(event) =>
                  updateField('consentGiven', event.target.checked)
                }
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              <span>
                Tôi đồng ý cho phòng khám xử lý dữ liệu cá nhân của tôi để đặt
                lịch và phục vụ khám bệnh, theo Nghị định 13/2023/NĐ-CP.
              </span>
            </label>
            <FieldError message={formErrors.consentGiven} />
          </div>

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {submitError}
            </div>
          )}

          <button
            type="submit"
            disabled={bookingDisabled}
            title="Đặt lịch (Ctrl+Enter)"
            aria-keyshortcuts="Control+Enter"
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 sm:w-auto sm:px-6"
          >
            {submitting ? 'Đang đặt lịch…' : 'Đặt lịch'}
            <KbdHint combo={COMBO_BOOK_SUBMIT} />
          </button>
          {!form.consentGiven && (
            <p className="text-xs text-slate-500">
              Cần tick đồng ý xử lý dữ liệu cá nhân để bật nút đặt lịch.
            </p>
          )}
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Lịch của tôi
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">
              Lưu trên thiết bị này
            </span>
            <button
              type="button"
              onClick={handleClearList}
              disabled={myAppointments.length === 0}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Xóa danh sách trên máy này
            </button>
          </div>
        </div>

        <p className="mt-2 text-xs text-slate-500">
          Nếu mở từ Zalo/Facebook hoặc đổi thiết bị không thấy lịch cũ, liên hệ
          hotline/Zalo{' '}
          <a href="tel:0973792103" className="font-semibold text-teal-700 hover:underline">
            0973792103
          </a>{' '}
          để phòng khám hỗ trợ hủy lịch.
        </p>

        {loadingMine && (
          <p className="mt-3 text-sm text-slate-500">Đang tải lịch…</p>
        )}

        {mineError && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {mineError}
          </p>
        )}

        {!loadingMine && myAppointments.length === 0 && !mineError && (
          <p className="mt-3 text-sm text-slate-500">
            Chưa có lịch nào lưu trên máy này.
          </p>
        )}

        <ul className="mt-3 space-y-2">
          {myAppointments.map((appointment) => {
            const canCancel =
              appointment.status === 'booked' &&
              appointment.slotStartAt.toMillis() > clock.getTime() &&
              online
            return (
              <li
                key={appointment.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-3"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {formatTimestampVi(appointment.slotStartAt)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {appointment.guestName} · {maskPhone(appointment.guestPhone)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge>
                    {appointmentStatusLabel(appointment, clock.getTime())}
                  </StatusBadge>
                  {canCancel && (
                    <button
                      type="button"
                      onClick={() => void handleCancel(appointment.id)}
                      disabled={cancellingId === appointment.id}
                      className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {cancellingId === appointment.id
                        ? 'Đang hủy…'
                        : 'Hủy lịch'}
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">
        <p className="font-medium text-slate-800">Khung giờ làm việc</p>
        <p className="mt-1">Thứ 2 – Thứ 6: 18:00–21:00</p>
        <p>Thứ 7 – Chủ nhật: 08:00–11:00 và 14:00–17:00</p>
      </div>
    </section>
  )
}
