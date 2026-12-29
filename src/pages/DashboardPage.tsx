import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { KbdHint } from '../components/KbdHint'
import { useToast } from '../components/toast-context'
import { useShortcuts } from '../core/shortcuts'
import {
  ClinicError,
  createShareLinkForEncounter,
  getTodayQueue,
  listTodayAppointments,
  listTodayCompletedEncounters,
  markAppointmentNoShow,
  type AppointmentWithId,
  type EncounterWithId,
  type TokenTtlDays,
} from '../core/repositories'
import { buildLookupUrl } from '../core/printEngine'
import { currentUserIsStaff } from '../core/auth/staffClaim'

const THIRTY_MINUTES_MS = 30 * 60 * 1000

const COMBO_NEW_VISIT = { code: 'KeyN', alt: true } as const
const COMBO_REFRESH = { code: 'KeyR', alt: true } as const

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

/** Nút nhanh trên dòng lượt khám đã hoàn tất — tạo/gia hạn link QR. */
function QuickShareButton({
  encounter,
  online,
}: {
  encounter: EncounterWithId
  online: boolean
}) {
  const [days, setDays] = useState<TokenTtlDays>(30)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function handleCopy() {
    setError(null)
    setMessage(null)
    if (!online) {
      setError('Cần kết nối mạng để tạo/gia hạn link QR.')
      return
    }
    setBusy(true)
    try {
      const token = await createShareLinkForEncounter(encounter, days)
      const url = buildLookupUrl(token.tokenId)
      let copied = false
      try {
        await navigator.clipboard.writeText(url)
        copied = true
      } catch {
        copied = false
      }
      setMessage(
        copied
          ? `Đã copy link ${days} ngày (${token.reused ? 'gia hạn token cũ' : 'token mới'}), đến ${token.expiresAt
              .toDate()
              .toLocaleDateString('vi-VN')}.`
          : `Đã tạo link ${days} ngày — copy thủ công: ${url}`,
      )
    } catch (err) {
      setError(errorMessage(err, 'Không tạo được link QR.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <select
          aria-label="Hiệu lực link QR"
          value={days}
          disabled={!online || busy}
          onChange={(event) =>
            setDays(Number(event.target.value) as TokenTtlDays)
          }
          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 disabled:opacity-50"
        >
          <option value={7}>7 ngày</option>
          <option value={30}>30 ngày</option>
          {encounter.hasRefraction && <option value={90}>90 ngày</option>}
        </select>
        <button
          type="button"
          onClick={() => void handleCopy()}
          disabled={!online || busy}
          className="rounded-lg border border-teal-300 bg-white px-2.5 py-1 text-xs font-medium text-teal-800 transition hover:bg-teal-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? 'Đang tạo…' : 'Copy link QR'}
        </button>
      </div>
      {!online && (
        <p className="mt-1 text-xs text-red-700">
          Cần kết nối mạng để tạo/gia hạn link QR.
        </p>
      )}
      {message && (
        <p className="mt-1 break-all text-xs text-teal-800">{message}</p>
      )}
      {error && <p className="mt-1 text-xs text-red-700">{error}</p>}
    </div>
  )
}

export function DashboardPage() {
  const navigate = useNavigate()
  const { showToast } = useToast()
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

  const [completed, setCompleted] = useState<EncounterWithId[]>([])
  const [completedLoading, setCompletedLoading] = useState(true)
  const [completedError, setCompletedError] = useState<string | null>(null)
  const [staffClaim, setStaffClaim] = useState(false)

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

  const loadCompleted = useCallback(() => {
    setCompletedLoading(true)
    listTodayCompletedEncounters()
      .then((items) => {
        setCompleted(items)
        setCompletedError(null)
      })
      .catch((error) => {
        setCompletedError(
          errorMessage(error, 'Không tải được lượt khám đã hoàn tất.'),
        )
      })
      .finally(() => setCompletedLoading(false))
  }, [])

  useEffect(() => {
    let cancelled = false
    currentUserIsStaff().then((value) => {
      if (!cancelled) setStaffClaim(value)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    function goOnline() {
      setOnline(true)
      loadCompleted()
      loadAppointments()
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
  }, [loadAppointments, loadCompleted])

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
    const timer = window.setTimeout(() => {
      loadAppointments()
      loadCompleted()
    }, 0)
    return () => window.clearTimeout(timer)
  }, [loadAppointments, loadCompleted])

  useShortcuts('dashboard', {
    'dashboard.new': () => {
      navigate('/clinic/new')
    },
    'dashboard.focusNew': () => {
      navigate('/clinic/new', { state: { focusSearchPhone: true } })
    },
    'dashboard.openFirst': () => {
      const first = queue[0]
      if (!first) return
      navigate(`/clinic/${first.id}`)
    },
    'dashboard.refresh': () => {
      loadAppointments()
      loadCompleted()
      showToast('Đã tải lại lịch hẹn và ca hoàn tất.', 'info')
    },
  })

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
            to={online ? '/clinic/new' : '#'}
            aria-disabled={!online}
            onClick={(event) => {
              if (!online) event.preventDefault()
            }}
            title="Tiếp nhận trực tiếp (Alt+N)"
            aria-keyshortcuts="Alt+N"
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-white shadow-sm transition ${
              online
                ? 'bg-teal-700 hover:bg-teal-800'
                : 'cursor-not-allowed bg-slate-300 text-slate-500'
            }`}
          >
            + Tiếp nhận trực tiếp (Walk-in)
            <KbdHint combo={COMBO_NEW_VISIT} />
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
            title="Tải lại lịch hẹn (Alt+R)"
            aria-keyshortcuts="Alt+R"
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline disabled:text-slate-400"
          >
            Tải lại
            <KbdHint combo={COMBO_REFRESH} />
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
                        to={
                          online
                            ? `/clinic/new?appointmentId=${encodeURIComponent(
                                appointment.id,
                              )}&phone=${encodeURIComponent(
                                appointment.guestPhone,
                              )}&name=${encodeURIComponent(
                                appointment.guestName,
                              )}`
                            : '#'
                        }
                        aria-disabled={!online}
                        onClick={(event) => {
                          if (!online) event.preventDefault()
                        }}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                          online
                            ? 'border-teal-300 bg-white text-teal-800 hover:bg-teal-50'
                            : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400'
                        }`}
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

      {staffClaim && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900">
              Lượt khám đã hoàn tất hôm nay ({completed.length})
            </h2>
            <button
              type="button"
              onClick={loadCompleted}
              disabled={completedLoading}
              title="Tải lại lượt khám đã hoàn tất (Alt+R)"
              aria-keyshortcuts="Alt+R"
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline disabled:text-slate-400"
            >
              Tải lại
              <KbdHint combo={COMBO_REFRESH} />
            </button>
          </div>

          {completedLoading && (
            <p className="mt-3 text-sm text-slate-500">Đang tải…</p>
          )}
          {completedError && (
            <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {completedError}
            </p>
          )}
          {!completedLoading &&
            !completedError &&
            completed.length === 0 && (
              <p className="mt-3 text-sm text-slate-500">
                Hôm nay chưa có lượt khám nào hoàn tất.
              </p>
            )}

          <ul className="mt-3 space-y-2">
            {completed.map((encounter) => (
              <li
                key={encounter.id}
                className="rounded-xl border border-slate-200 px-3 py-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {encounter.patientSnapshot.fullName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {encounter.patientSnapshot.patientCode} · lượt{' '}
                      <span className="font-mono">
                        {encounter.encounterCode}
                      </span>
                      {encounter.hasRefraction ? ' · có đơn kính' : ''}
                    </p>
                  </div>
                  <Link
                    to={`/clinic/${encounter.id}`}
                    className="text-xs font-medium text-teal-700 hover:underline"
                  >
                    Mở hồ sơ →
                  </Link>
                </div>
                <QuickShareButton encounter={encounter} online={online} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
