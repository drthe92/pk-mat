import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router'
import { KbdHint } from '../components/KbdHint'
import { useShortcuts } from '../core/shortcuts'
import {
  getClinicInfo,
  getShareToken,
  type ShareTokenLookupResult,
} from '../core/repositories'
import {
  fmtAxis,
  fmtPdMm,
  formatTokenExpiryText,
  printSections,
  type GlassesRxPrintData,
  type PrescriptionPrintData,
  type PrintPatient,
  type PrintSection,
} from '../core/printEngine'
import {
  LOOKUP_MESSAGES,
  lookupPublicMessage,
  parseLookupToken,
} from '../core/lookup/tokenStatus'
import { LENS_TYPE_LABELS } from '../core/validators/refraction'
import type {
  ClinicInfo,
  FinalRefraction,
  ShareTokenHistoryItem,
  ShareTokenPayload,
} from '../types/firestore'

const HOTLINE = '0973792103'
const COMBO_LOOKUP_PRINT = { code: 'KeyP', ctrl: true } as const

function formatIsoDate(value: string | null | undefined): string {
  if (!value) return '—'
  const [year, month, day] = value.split('-')
  if (!year || !month || !day) return value
  return `${day}/${month}/${year}`
}

function genderLabel(value: string): string {
  if (value === 'M') return 'Nam'
  if (value === 'F') return 'Nữ'
  return 'Khác'
}

function fmtNumber(value: number | null | undefined, signed = false): string {
  if (value === null || value === undefined) return '—'
  const text = value.toFixed(2)
  return signed && value > 0 ? `+${text}` : text
}

function fmtPrism(
  prism: { power: number; base: string } | null | undefined,
): string {
  if (!prism) return '—'
  return `${prism.power.toFixed(2)} Δ ${prism.base}`
}

function rxSummary(rx: FinalRefraction | null | undefined): string {
  if (!rx) return '—'
  const eye = (item: FinalRefraction['od']) =>
    `SPH ${fmtNumber(item.sph, true)} / CYL ${fmtNumber(item.cyl, true)} / AXIS ${fmtAxis(item.axis)}`
  return `OD ${eye(rx.od)} · OS ${eye(rx.os)}`
}

/** Dựng 3 tờ A4 cho Cổng tra cứu — mode 'portal' tự ẩn toàn bộ PII liên hệ. */
function buildPortalSections(
  clinicInfo: ClinicInfo | null,
  payload: ShareTokenPayload,
  expiresAt: Date,
  ttlDays?: number | null,
  createdAt?: Date | null,
): PrintSection[] {
  const encounter = payload.encounter
  const patient: PrintPatient = {
    fullName: payload.patient.fullName,
    patientCode: payload.patient.patientCode,
    dob: payload.patient.dob,
    gender: payload.patient.gender,
  }
  const items = encounter.prescriptionItems ?? []
  const finalRx = encounter.finalRx
  const sections: PrintSection[] = [
    {
      type: 'medical',
      data: {
        mode: 'portal',
        clinicInfo,
        patient,
        encounterCode: encounter.encounterCode,
        visitDate: encounter.visitDate,
        chiefComplaint: encounter.chiefComplaint,
        va: encounter.va ?? null,
        iop: encounter.iop ?? null,
        examSummary: encounter.examSummary,
        diagnoses: encounter.diagnoses ?? [],
        treatmentPlan: encounter.treatmentPlan,
        weightKg: encounter.weightKg ?? null,
        followUpDate: encounter.followUpDate ?? null,
        followUpNote: encounter.followUpNote ?? '',
        prescription:
          items.length > 0
            ? {
                items,
                generalAdvice: encounter.generalAdvice ?? '',
              }
            : null,
        oldRx: encounter.oldRx ?? null,
        objective: encounter.objective ?? null,
        subjective: encounter.subjective ?? null,
        contactLensSpec: encounter.contactLensSpec ?? null,
        rxHistory: payload.history ?? [],
        glassesRx: finalRx
          ? {
              finalRx,
              lensType: encounter.lensType ?? null,
              lensTypeNote: encounter.lensTypeNote ?? '',
              instructions: encounter.instructions ?? '',
            }
          : null,
        expiresAt,
        tokenTtlDays: ttlDays ?? null,
        tokenCreatedAt: createdAt ?? null,
      },
    },
  ]
  if (items.length > 0) {
    const prescription: PrescriptionPrintData = {
      mode: 'portal',
      clinicInfo,
      patient,
      encounterCode: encounter.encounterCode,
      visitDate: encounter.visitDate,
      weightKg: encounter.weightKg ?? null,
      items,
      diagnoses: encounter.diagnoses ?? [],
      generalAdvice: encounter.generalAdvice ?? '',
      followUpDate: encounter.followUpDate ?? null,
      followUpNote: encounter.followUpNote ?? '',
      expiresAt,
      tokenTtlDays: ttlDays ?? null,
      tokenCreatedAt: createdAt ?? null,
    }
    sections.push({ type: 'prescription', data: prescription })
  }
  if (finalRx) {
    const glasses: GlassesRxPrintData = {
      mode: 'portal',
      clinicInfo,
      patientName: payload.patient.fullName,
      patientCode: payload.patient.patientCode,
      dob: payload.patient.dob,
      gender: payload.patient.gender,
      encounterCode: encounter.encounterCode,
      visitDate: encounter.visitDate,
      finalRx,
      lensType: encounter.lensType ?? null,
      lensTypeNote: encounter.lensTypeNote ?? '',
      instructions: encounter.instructions ?? '',
      oldRx: encounter.oldRx ?? null,
      contactLensSpec: encounter.contactLensSpec ?? null,
      va: encounter.va ?? null,
      followUpDate: encounter.followUpDate ?? null,
      followUpNote: encounter.followUpNote ?? '',
      history: payload.history ?? [],
      expiresAt,
      tokenTtlDays: ttlDays ?? null,
      tokenCreatedAt: createdAt ?? null,
    }
    sections.push({ type: 'glasses', data: glasses })
  }
  return sections
}

function Card({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      <div className="mt-2 text-sm text-slate-700">{children}</div>
    </div>
  )
}

function Field({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex gap-2">
      <span className="w-28 shrink-0 text-slate-500">{label}</span>
      <span className="font-medium text-slate-900">{value || '—'}</span>
    </div>
  )
}

function RxTable({ rx }: { rx: FinalRefraction }) {
  const row = (
    label: string,
    od: ReactNode,
    os: ReactNode,
  ) => (
    <tr key={label} className="border-t border-slate-100">
      <td className="py-1.5 pr-2 text-slate-500">{label}</td>
      <td className="py-1.5 text-center font-medium text-slate-900">{od}</td>
      <td className="py-1.5 text-center font-medium text-slate-900">{os}</td>
    </tr>
  )
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[280px] text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wide text-slate-500">
            <th className="text-left font-medium"> </th>
            <th className="font-medium">OD</th>
            <th className="font-medium">OS</th>
          </tr>
        </thead>
        <tbody>
          {row('Cầu (SPH)', fmtNumber(rx.od.sph, true), fmtNumber(rx.os.sph, true))}
          {row('Trụ (CYL)', fmtNumber(rx.od.cyl, true), fmtNumber(rx.os.cyl, true))}
          {row('Trục (AXIS)', fmtAxis(rx.od.axis), fmtAxis(rx.os.axis))}
          {row('Cộng (ADD)', fmtNumber(rx.addOd, true), fmtNumber(rx.addOs, true))}
          {rx.pdFar !== null && (
            <tr className="border-t border-slate-100">
              <td className="py-1.5 pr-2 text-slate-500">PD</td>
              <td
                colSpan={2}
                className="py-1.5 text-center font-medium text-slate-900"
              >
                {`Xa ${fmtPdMm(rx.pdFar)}${
                  rx.pdNear !== null ? ` · Gần ${fmtPdMm(rx.pdNear)}` : ''
                }`}
              </td>
            </tr>
          )}
          {(rx.prism?.od || rx.prism?.os) &&
            row('Lăng kính', fmtPrism(rx.prism?.od), fmtPrism(rx.prism?.os))}
          {row('Thị lực sau kính', rx.vaOd || '—', rx.vaOs || '—')}
        </tbody>
      </table>
    </div>
  )
}

function HistoryList({ history }: { history: ShareTokenHistoryItem[] }) {
  if (history.length === 0) {
    return <p className="text-slate-500">Chưa có lần khám trước.</p>
  }
  return (
    <ul className="divide-y divide-slate-100">
      {history.slice(0, 20).map((item, index) => (
        <li key={`${item.visitDate}-${index}`} className="py-2">
          <p className="font-medium text-slate-900">
            {formatIsoDate(item.visitDate)}
          </p>
          <p className="text-slate-600">
            {item.diagnoses.length > 0
              ? item.diagnoses.join('; ')
              : 'Không ghi chẩn đoán'}
          </p>
          <p className="font-mono text-xs text-slate-500">
            {rxSummary(item.finalRx)}
          </p>
        </li>
      ))}
    </ul>
  )
}

function LookupRecord({
  tokenId,
  expiresAt,
  ttlDays,
  createdAt,
  payload,
  online,
  printing,
  printError,
  onPrint,
}: {
  tokenId: string
  expiresAt: Date
  ttlDays?: number | null
  createdAt?: Date | null
  payload: ShareTokenPayload
  online: boolean
  printing: boolean
  printError: string | null
  onPrint: () => void
}) {
  const encounter = payload.encounter
  const finalRx = encounter.finalRx
  const diagnoses = encounter.diagnoses ?? []
  const prescriptionItems = encounter.prescriptionItems ?? []
  const va = encounter.va ?? null
  const iop = encounter.iop ?? null
  const expiryText = formatTokenExpiryText({
    expiresAt,
    ttlDays,
    createdAt,
  })

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Cổng tra cứu
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            {payload.patient.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Mã BN {payload.patient.patientCode} · Ngày sinh{' '}
            {formatIsoDate(payload.patient.dob)} ·{' '}
            {genderLabel(payload.patient.gender)}
          </p>
        </div>
        <div className="lookup-no-print flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800">
            {expiryText}
          </span>
          <button
            type="button"
            onClick={onPrint}
            disabled={!online || printing}
            title="In / Lưu PDF (Ctrl+P)"
            aria-keyshortcuts="Control+P"
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {printing ? 'Đang chuẩn bị…' : 'In / Lưu PDF'}
            <KbdHint combo={COMBO_LOOKUP_PRINT} />
          </button>
        </div>
      </div>

      {printError && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          {printError}
        </p>
      )}

      <p className="text-xs text-slate-500">
        Mã tra cứu: <span className="font-mono">{tokenId.slice(0, 12)}…</span>
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Lượt khám">
          <div className="space-y-1">
            <Field label="Ngày khám" value={formatIsoDate(encounter.visitDate)} />
            <Field label="Mã lượt" value={encounter.encounterCode} />
            <Field label="Lý do khám" value={encounter.chiefComplaint} />
            <Field
              label="Cân nặng"
              value={
                encounter.weightKg === null || encounter.weightKg === undefined
                  ? '—'
                  : `${encounter.weightKg} kg`
              }
            />
          </div>
        </Card>

        <Card title="Thị lực &amp; Nhãn áp">
          <div className="space-y-1">
            <Field label="Không kính (UC)" value={`OD ${va?.ucOd || '—'} · OS ${va?.ucOs || '—'}`} />
            <Field label="Có kính cũ (CC)" value={`OD ${va?.ccOd || '—'} · OS ${va?.ccOs || '—'}`} />
            <Field label="Kính lỗ (PH)" value={`OD ${va?.phOd || '—'} · OS ${va?.phOs || '—'}`} />
            <Field label="Tốt nhất (BCVA)" value={`OD ${va?.bcOd || '—'} · OS ${va?.bcOs || '—'}`} />
            <Field
              label="Nhãn áp (mmHg)"
              value={
                iop
                  ? `OD ${iop.od ?? '—'}${iop.od !== null && iop.od > 21 ? ' (Cao)' : ''}${
                      iop.od !== null && iop.od < 6 ? ' (Thấp)' : ''
                    } · OS ${iop.os ?? '—'}${
                      iop.os !== null && iop.os > 21 ? ' (Cao)' : ''
                    }${iop.os !== null && iop.os < 6 ? ' (Thấp)' : ''}${
                      iop.method ? ` (${iop.method})` : ''
                    }`
                  : '—'
              }
            />
          </div>
        </Card>
      </div>

      <Card title="Chẩn đoán, Hướng xử trí & Hẹn tái khám">
        <div className="space-y-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Chẩn đoán
            </p>
            {diagnoses.length === 0 ? (
              <p className="text-slate-500">Không ghi chẩn đoán.</p>
            ) : (
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {diagnoses.map((item, index) => (
                  <li key={`${item.code}-${index}`}>
                    {item.name}
                    {item.eye === 'OD'
                      ? ' (OD)'
                      : item.eye === 'OS'
                        ? ' (OS)'
                        : ' (Hai mắt)'}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Hướng xử trí &amp; Tư vấn
            </p>
            <p className="whitespace-pre-wrap">
              {encounter.treatmentPlan?.trim() || '—'}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-6 gap-y-1">
            <Field
              label="Hẹn tái khám"
              value={formatIsoDate(encounter.followUpDate)}
            />
            {encounter.followUpNote ? (
              <Field label="Ghi chú hẹn" value={encounter.followUpNote} />
            ) : null}
          </div>
        </div>
      </Card>

      {encounter.examSummary ? (
        <Card title="Tóm tắt khám thực thể">
          <p className="whitespace-pre-wrap">{encounter.examSummary}</p>
        </Card>
      ) : null}

      <Card title="Đơn kính">
        {finalRx ? (
          <div className="space-y-2">
            <RxTable rx={finalRx} />
            <p>
              <span className="text-slate-500">Loại tròng: </span>
              <span className="font-medium">
                {encounter.lensType
                  ? (LENS_TYPE_LABELS[encounter.lensType] ?? encounter.lensType)
                  : 'Chưa xác định'}
                {encounter.lensTypeNote ? ` — ${encounter.lensTypeNote}` : ''}
              </span>
            </p>
            {encounter.contactLensSpec ? (
              <div className="rounded-lg bg-slate-50 p-2 text-xs">
                <p className="font-medium text-slate-700">
                  Thông số kính áp tròng / Ortho-K
                </p>
                <p>
                  BC: OD {encounter.contactLensSpec.bcOd ?? '—'} / OS{' '}
                  {encounter.contactLensSpec.bcOs ?? '—'} mm · DIA: OD{' '}
                  {encounter.contactLensSpec.diaOd ?? '—'} / OS{' '}
                  {encounter.contactLensSpec.diaOs ?? '—'} mm
                </p>
                {encounter.contactLensSpec.brand ? (
                  <p>Hãng: {encounter.contactLensSpec.brand}</p>
                ) : null}
                {encounter.contactLensSpec.wearSchedule ? (
                  <p>Lịch đeo: {encounter.contactLensSpec.wearSchedule}</p>
                ) : null}
              </div>
            ) : null}
            {encounter.instructions ? (
              <p className="whitespace-pre-wrap">
                <span className="text-slate-500">Hướng dẫn: </span>
                {encounter.instructions}
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-slate-500">Lượt khám này không có đơn kính.</p>
        )}
      </Card>

      {(prescriptionItems.length > 0 || encounter.generalAdvice) && (
        <Card title="Đơn thuốc">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="py-1 pr-2 font-medium">Thuốc</th>
                  <th className="py-1 pr-2 font-medium">Mắt</th>
                  <th className="py-1 pr-2 font-medium">Liều</th>
                  <th className="py-1 pr-2 font-medium">Tần suất</th>
                  <th className="py-1 pr-2 font-medium">Số ngày</th>
                  <th className="py-1 font-medium">SL</th>
                </tr>
              </thead>
              <tbody>
                {prescriptionItems.map((item, index) => (
                  <tr
                    key={item.lineId || `${item.name}-${index}`}
                    className="border-t border-slate-100 align-top"
                  >
                    <td className="py-1.5 pr-2">
                      <span className="font-medium text-slate-900">
                        {item.name}
                      </span>
                      {item.instruction ? (
                        <span className="block text-xs text-slate-500">
                          {item.instruction}
                        </span>
                      ) : null}
                    </td>
                    <td className="py-1.5 pr-2">{item.eye}</td>
                    <td className="py-1.5 pr-2">{item.dosage}</td>
                    <td className="py-1.5 pr-2">{item.frequency}</td>
                    <td className="py-1.5 pr-2">{item.durationDays || '—'}</td>
                    <td className="py-1.5">
                      {item.quantity} {item.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {encounter.generalAdvice ? (
            <p className="mt-2 whitespace-pre-wrap">
              <span className="text-slate-500">Lời dặn: </span>
              {encounter.generalAdvice}
            </p>
          ) : null}
        </Card>
      )}

      <Card title="Lịch sử khám (tối đa 20 lần gần nhất)">
        <HistoryList history={payload.history ?? []} />
      </Card>

      <p className="text-xs text-slate-500">
        Bản in từ Cổng tra cứu — {expiryText}. Trang chỉ đọc, không có chức năng
        sửa/xóa.
      </p>
    </div>
  )
}

export function LookupPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const token = (searchParams.get('t') ?? '').trim()
  const [input, setInput] = useState('')
  const [inputError, setInputError] = useState<string | null>(null)
  const [lookup, setLookup] = useState<{
    token: string
    result: ShareTokenLookupResult
  } | null>(null)
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [clinicInfo, setClinicInfo] = useState<ClinicInfo | null>(null)
  const [printing, setPrinting] = useState(false)
  const [printError, setPrintError] = useState<string | null>(null)
  const [retryCount, setRetryCount] = useState(0)

  useEffect(() => {
    let cancelled = false
    getClinicInfo()
      .then((value) => {
        if (!cancelled) setClinicInfo(value)
      })
      .catch(() => {
        if (!cancelled) setClinicInfo(null)
      })
    return () => {
      cancelled = true
    }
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
    let cancelled = false
    if (token === '' || !online) return
    getShareToken(token)
      .then((value) => {
        if (!cancelled) setLookup({ token, result: value })
      })
      .catch(() => {
        if (!cancelled) {
          setLookup({
            token,
            result: {
              state: 'error',
              token: null,
              message: LOOKUP_MESSAGES.error,
            },
          })
        }
      })
    return () => {
      cancelled = true
    }
  }, [token, online, retryCount])

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!online) return
    const parsed = parseLookupToken(input)
    if (!parsed) {
      setInputError(LOOKUP_MESSAGES.invalid_input)
      return
    }
    setInputError(null)
    setInput('')
    setSearchParams({ t: parsed })
  }

  function clearToken() {
    setSearchParams({})
    setLookup(null)
    setInputError(null)
  }

  const result = lookup?.token === token ? lookup.result : null
  const loading = token !== '' && online && result === null
  const active = result?.state === 'active' ? result.token : null

  async function handlePrint() {
    if (!active) return
    if (!online) {
      setPrintError('Cần kết nối mạng để in hồ sơ.')
      return
    }
    setPrintError(null)
    setPrinting(true)
    try {
      const sections = buildPortalSections(
        clinicInfo,
        active.payload,
        active.expiresAt.toDate(),
        active.ttlDays ?? null,
        typeof active.createdAt?.toDate === 'function'
          ? active.createdAt.toDate()
          : null,
      )
      const opened = await printSections(
        sections,
        `Hồ sơ bệnh nhân — ${active.payload.patient.fullName}`,
      )
      if (!opened) {
        setPrintError(
          'Trình duyệt chặn cửa sổ in. Cho phép popup rồi thử lại.',
        )
      }
    } catch {
      setPrintError('Không in được hồ sơ. Vui lòng thử lại.')
    } finally {
      setPrinting(false)
    }
  }

  useShortcuts('lookup', {
    'lookup.print': () => {
      if (!active || printing) return
      void handlePrint()
    },
  })

  return (
    <section className="space-y-5">
      <style>{`
        @media print {
          header, footer, .lookup-no-print { display: none !important; }
          main { padding: 0 !important; max-width: none !important; }
          .lookup-print-body { box-shadow: none !important; border: 0 !important; }
        }
      `}</style>

      {!online && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          Tra cứu cần kết nối mạng. Vui lòng kết nối lại rồi tải lại trang.
        </div>
      )}

      {token === '' ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Cổng tra cứu
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Tra cứu hồ sơ
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Dán link QR hoặc mã tra cứu do phòng khám cấp. Không cần đăng nhập.
          </p>
          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <label className="block text-sm font-medium text-slate-700">
              Link QR hoặc mã tra cứu
              <input
                value={input}
                onChange={(event) => {
                  setInput(event.target.value)
                  setInputError(null)
                }}
                placeholder="https://pk.matcauvong.com/#/lookup?t=…"
                autoComplete="off"
                spellCheck={false}
                disabled={!online}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 shadow-sm outline-none transition focus:border-teal-500 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-50 disabled:text-slate-400"
              />
            </label>
            {inputError && (
              <p role="alert" className="text-sm text-red-700">
                {inputError}
              </p>
            )}
            <button
              type="submit"
              disabled={!online || input.trim() === ''}
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Tra cứu
            </button>
          </form>
          <p className="mt-4 text-xs text-slate-500">
            Không dùng số điện thoại + năm sinh để tra cứu. Mỗi link chỉ mở đúng
            hồ sơ của một người và có hạn sử dụng.
          </p>
        </div>
      ) : (
        <>
          <div className="lookup-no-print flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-slate-500">
              Đang tra cứu mã <span className="font-mono">{token.slice(0, 12)}…</span>
            </p>
            <button
              type="button"
              onClick={clearToken}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Nhập mã khác
            </button>
          </div>

          {loading && (
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-sm text-slate-600 shadow-sm">
              Đang tra cứu…
            </div>
          )}

          {!loading && !online && !active && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-6 text-sm text-amber-900">
              <p>Tra cứu cần kết nối mạng. Vui lòng kết nối lại để xem hồ sơ.</p>
              <button
                type="button"
                onClick={() => setRetryCount((count) => count + 1)}
                className="mt-3 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                Thử lại
              </button>
            </div>
          )}

          {!loading && online && result && !active && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm sm:p-6">
              <p className="font-semibold">Không mở được hồ sơ</p>
              <p className="mt-1">{lookupPublicMessage(result.state)}</p>
              <p className="mt-2">
                Vui lòng liên hệ Phòng khám Mắt Cầu Vồng qua hotline/Zalo{' '}
                <strong>{HOTLINE}</strong> để được cấp link mới.
              </p>
              {(result.state === 'error' || result.state === 'offline') && (
                <button
                  type="button"
                  onClick={() => setRetryCount((count) => count + 1)}
                  className="mt-3 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100"
                >
                  Thử lại
                </button>
              )}
            </div>
          )}

          {!loading && active && (
            <div className="lookup-print-body">
              <LookupRecord
                tokenId={active.id}
                expiresAt={active.expiresAt.toDate()}
                ttlDays={active.ttlDays ?? null}
                createdAt={
                  typeof active.createdAt?.toDate === 'function'
                    ? active.createdAt.toDate()
                    : null
                }
                payload={active.payload}
                online={online}
                printing={printing}
                printError={printError}
                onPrint={() => void handlePrint()}
              />
            </div>
          )}
        </>
      )}
    </section>
  )
}
