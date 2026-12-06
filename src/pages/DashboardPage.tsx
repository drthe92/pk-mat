import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  ClinicError,
  getTodayQueue,
  listTodayAppointments,
  markAppointmentNoShow,
  type AppointmentWithId,
  type EncounterWithId,
} from '../core/repositories'

const THIRTY_MINUTES_MS = 30 * 60 * 1000

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ClinicError ? error.message : fallback
}

function appointmentStatusLabel(status: AppointmentWithId['status']): string {
  switch (status) {
    case 'booked':
      return 'Đã đặt'
    case 'checked_in':
      return 'Đã tiếp nhận'
    case 'completed':
      return 'Đã khám'
    case 'cancelled':
      return 'Đã hủy'
    case 'no_show':
      return 'Không đến'
    default:
      return status
  }
}

function statusClass(status: AppointmentWithId['status']): string {
  switch (status) {
    case 'booked':
      return 'bg-sky-50 text-sky-700'
    case 'checked_in':
      return 'bg-teal-50 text-teal-700'
    case 'completed':
      return 'bg-emerald-50 text-emerald-700'
    case 'cancelled':
      return 'bg-slate-100 text-slate-500'
    case 'no_show':
      return 'bg-amber-50 text-amber-800'
    default:
      return 'bg-slate-100 text-slate-600'
  }
}

function ConnectionBadge({ online }: { online: boolean }) {
  const label = online ? 'Online' : 'Mất kết nối'
  const classes = online
    ? 'bg-emerald-50 text-emerald-700'
    : 'bg-red-50 text-red-700'
  const dot = online ? 'bg-emerald-500' : 'bg-red-500'

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${classes}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
      {label}
    </span>
  )
}

export function DashboardPage() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [queue, setQueue] = useState<EncounterWithId[]>([])
  const [queueLoading, setQueueLoading] = useState(true)
  const [queueError, setQueueError] = useState<string | null>(null)

  const [appointments, setAppointments] = useState<AppointmentWithId[]>([])
  const [apptLoading, setApptLoading] = useState(true)
  const [apptError, setApptError] = useState<string | null>(null)
  const [markingId, setMarkingId] = useState<string | null>(null)

  const [clock, setClock] = useState(() => new Date())

  const loadAppointments = useCallback(() => {
    setApptLoading(true)
    listTodayAppointments()
      .then((items) => {
        setAppointments(items)
        setApptError(null)
      })
      .catch((error) => {
        setApptError(
          errorMessage(error, 'Không tải được lịch hẹn hôm nay.'),
        )
      })
      .finally(() => setApptLoading(false))
  }, [])

  useEffect(() => {
    function goOnline() {
      setOnline(true)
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
    const timer = window.setInterval(() => setClock(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const unsubscribe = getTodayQueue({
      onData: (snapshot) => {
        setQueue(snapshot.encounters)
        setQueueLoading(false)
        setQueueError(null)
      },
      onError: (error) => {
        setQueueError(error.message)
        setQueueLoading(false)
      },
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(loadAppointments, 0)
    return () => window.clearTimeout(timer)
  }, [loadAppointments])

  async function handleNoShow(appointmentId: string) {
    if (
      typeof window !== 'undefined' &&
      !window.confirm('Đánh dấu khách này không đến? Không hoàn lại slot đã qua.')
    ) {
      return
    }
    setMarkingId(appointmentId)
    try {
      await markAppointmentNoShow(appointmentId)
      setAppointments((current) =>
        current.map((item) =>
          item.id === appointmentId ? { ...item, status: 'no_show' } : item,
        ),
      )
    } catch (error) {
      setApptError(errorMessage(error, 'Không đánh dấu được no-show.'))
    } finally {
      setMarkingId(null)
    }
  }

  const nowMs = clock.getTime()

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Hôm nay
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Hàng đợi khám bệnh
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Realtime lượt khám <code className="font-mono text-xs">in_progress</code>{' '}
            và lịch hẹn trong ngày.
          </p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <ConnectionBadge online={online} />
          <Link
            to="/clinic/new"
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
          >
            + Tiếp nhận trực tiếp (Walk-in)
          </Link>
        </div>
      </div>

      {!online && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p className="font-semibold">Mất kết nối mạng</p>
          <p className="mt-1">
            Hệ thống tạm dừng, vui lòng kết nối lại. Các nút lưu và tiếp nhận
            đang bị khóa.
          </p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          { label: 'Đang khám', value: String(queue.length) },
          {
            label: 'Lịch hẹn hôm nay',
            value: String(appointments.length),
          },
          {
            label: 'Chưa tiếp nhận',
            value: String(
              appointments.filter((item) => item.status === 'booked').length,
            ),
          },
        ].map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-slate-200 bg-white px-3 py-4 text-center shadow-sm"
          >
            <p className="text-2xl font-bold text-slate-900">{item.value}</p>
            <p className="mt-1 text-xs text-slate-500">{item.label}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">
            Lịch hẹn hôm nay
          </h2>
          <button
            type="button"
            onClick={loadAppointments}
            disabled={apptLoading}
            className="text-xs font-medium text-teal-700 hover:underline disabled:text-slate-400"
          >
            Tải lại
          </button>
        </div>

        {apptLoading && (
          <p className="mt-3 text-sm text-slate-500">Đang tải lịch hẹn…</p>
        )}
        {apptError && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {apptError}
          </p>
        )}
        {!apptLoading && !apptError && appointments.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">
            Hôm nay chưa có lịch hẹn đặt trước.
          </p>
        )}

        <ul className="mt-3 divide-y divide-slate-100">
          {appointments.map((appointment) => {
            const late =
              appointment.status === 'booked' &&
              appointment.slotStartAt.toMillis() + THIRTY_MINUTES_MS < nowMs
            return (
              <li
                key={appointment.id}
                className={`flex flex-wrap items-center justify-between gap-2 py-2.5 ${
                  late ? 'rounded-lg bg-amber-50/60 px-2' : ''
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    <span className="font-mono">
                      {appointment.scheduledSlot}
                    </span>{' '}
                    · {appointment.guestName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {appointment.guestPhone}
                    {appointment.notes ? ` · ${appointment.notes}` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${statusClass(
                      appointment.status,
                    )}`}
                  >
                    {appointmentStatusLabel(appointment.status)}
                  </span>
                  {late && (
                    <span className="text-xs font-medium text-amber-800">
                      Quá giờ &gt; 30 phút
                    </span>
                  )}
                  {appointment.status === 'booked' && (
                    <>
                      <Link
                        to={`/clinic/new?appointmentId=${encodeURIComponent(
                          appointment.id,
                        )}&phone=${encodeURIComponent(
                          appointment.guestPhone,
                        )}&name=${encodeURIComponent(appointment.guestName)}`}
                        className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50"
                      >
                        Tiếp nhận
                      </Link>
                      {late && (
                        <button
                          type="button"
                          onClick={() => void handleNoShow(appointment.id)}
                          disabled={!online || markingId === appointment.id}
                          className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-medium text-amber-800 transition hover:bg-amber-50 disabled:opacity-50"
                        >
                          {markingId === appointment.id
                            ? 'Đang lưu…'
                            : 'Không đến (No-show)'}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <h2 className="text-base font-semibold text-slate-900">
          Đang khám ({queue.length})
        </h2>

        {queueLoading && (
          <p className="mt-3 text-sm text-slate-500">Đang tải hàng đợi…</p>
        )}
        {queueError && (
          <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {queueError}
          </p>
        )}
        {!queueLoading && !queueError && queue.length === 0 && (
          <p className="mt-3 text-sm text-slate-500">
            Chưa có lượt khám nào đang mở. Bấm “Tiếp nhận trực tiếp” để tạo.
          </p>
        )}

        <ul className="mt-3 space-y-2">
          {queue.map((encounter) => (
            <li key={encounter.id}>
              <Link
                to={`/clinic/${encounter.id}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2.5 transition hover:border-teal-300 hover:bg-teal-50/40"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {encounter.patientSnapshot.fullName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {encounter.patientSnapshot.patientCode} ·{' '}
                    {encounter.patientSnapshot.phone} · lượt{' '}
                    <span className="font-mono">{encounter.encounterCode}</span>
                  </p>
                </div>
                <span className="inline-flex rounded-full bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-700">
                  Đang khám
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
