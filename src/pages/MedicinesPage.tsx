/**
 * Quản lý danh mục thuốc + hàng đợi rà soát 61 thuốc migrate.
 * Chỉ owner/doctor thấy nút thêm/sửa; Rules vẫn là nguồn quyền cuối cùng.
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import {
  MEDICINE_UNIT_SUGGESTIONS,
  normalizeMedicineUnit,
  PRESCRIPTION_ROUTES,
  validateMedicineDraft,
  type MedicineDraftErrors,
} from '../core/validators/medicine'
import {
  ClinicError,
  createMedicine,
  listAllMedicines,
  updateMedicine,
  type MedicineInput,
  type MedicineWithId,
} from '../core/repositories'
import { filterMedicines } from '../core/search/medicineSearch'
import { currentUserCanEditMedicines } from '../core/auth/staffClaim'
import type { PrescriptionRoute } from '../types/firestore'

const REVIEW_TOTAL = 61

type FilterMode = 'all' | 'active' | 'inactive' | 'review'

const FILTERS: Array<{ value: FilterMode; label: string }> = [
  { value: 'all', label: 'Tất cả' },
  { value: 'active', label: 'Đang dùng' },
  { value: 'inactive', label: 'Ngừng dùng' },
  { value: 'review', label: 'Cần rà soát' },
]

const ROUTE_LABELS: Record<PrescriptionRoute, string> = {
  OD: 'Mắt phải (OD)',
  OS: 'Mắt trái (OS)',
  OU: 'Hai mắt (OU)',
  PO: 'Uống (PO)',
  OTHER: 'Khác',
}

interface MedicineFormState {
  name: string
  activeIngredient: string
  unit: string
  defaultDosage: string
  defaultFrequency: string
  defaultInstruction: string
  defaultDurationDays: string
  defaultQuantity: string
  defaultEye: PrescriptionRoute | ''
  searchKeywords: string
  active: boolean
  needsReview: boolean
  legacyRawUsage: string
  legacyMedicineId: string | null
}

function emptyForm(): MedicineFormState {
  return {
    name: '',
    activeIngredient: '',
    unit: '',
    defaultDosage: '',
    defaultFrequency: '',
    defaultInstruction: '',
    defaultDurationDays: '',
    defaultQuantity: '',
    defaultEye: '',
    searchKeywords: '',
    active: true,
    needsReview: false,
    legacyRawUsage: '',
    legacyMedicineId: null,
  }
}

function formFromMedicine(medicine: MedicineWithId): MedicineFormState {
  return {
    name: medicine.name,
    activeIngredient: medicine.activeIngredient ?? '',
    unit: medicine.unit ?? '',
    defaultDosage: medicine.defaultDosage ?? '',
    defaultFrequency: medicine.defaultFrequency ?? '',
    defaultInstruction: medicine.defaultInstruction ?? '',
    defaultDurationDays:
      medicine.defaultDurationDays === null ||
      medicine.defaultDurationDays === undefined
        ? ''
        : String(medicine.defaultDurationDays),
    defaultQuantity:
      medicine.defaultQuantity === null ||
      medicine.defaultQuantity === undefined
        ? ''
        : String(medicine.defaultQuantity),
    defaultEye: medicine.defaultEye ?? '',
    searchKeywords: (medicine.searchKeywords ?? []).join(', '),
    active: medicine.active,
    needsReview: medicine.needsReview ?? false,
    legacyRawUsage: medicine.legacyRawUsage ?? '',
    legacyMedicineId: medicine.legacyMedicineId ?? null,
  }
}

function errorMessage(error: unknown): string {
  return error instanceof ClinicError
    ? error.message
    : 'Không thực hiện được. Vui lòng thử lại.'
}

function numberOrNull(value: string): number | null {
  return value.trim() === '' ? null : Number(value)
}

export function MedicinesPage() {
  const [medicines, setMedicines] = useState<MedicineWithId[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [canManage, setCanManage] = useState(false)

  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<FilterMode>('all')

  const [editingId, setEditingId] = useState<string | null>(null)
  const [form, setForm] = useState<MedicineFormState | null>(null)
  const [formErrors, setFormErrors] = useState<MedicineDraftErrors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )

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
    currentUserCanEditMedicines().then((value) => {
      if (!cancelled) setCanManage(value)
    })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    listAllMedicines()
      .then((items) => {
        if (cancelled) return
        setMedicines(items)
        setLoadError(null)
      })
      .catch((error) => {
        if (!cancelled) setLoadError(errorMessage(error))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const duplicateIds = useMemo(() => {
    const counts = new Map<string, number>()
    for (const medicine of medicines) {
      const legacyId = medicine.legacyMedicineId
      if (!legacyId) continue
      counts.set(legacyId, (counts.get(legacyId) ?? 0) + 1)
    }
    return new Set(
      [...counts.entries()]
        .filter(([, count]) => count > 1)
        .map(([legacyId]) => legacyId),
    )
  }, [medicines])

  const reviewMedicines = useMemo(
    () => medicines.filter((medicine) => medicine.needsReview),
    [medicines],
  )

  const visible = useMemo(() => {
    let base = medicines
    if (filter === 'active') {
      base = base.filter((medicine) => medicine.active)
    } else if (filter === 'inactive') {
      base = base.filter((medicine) => !medicine.active)
    } else if (filter === 'review') {
      base = base.filter((medicine) => medicine.needsReview)
    }
    if (query.trim() === '') return base
    return filterMedicines(query, base).map((entry) => entry.medicine)
  }, [filter, medicines, query])

  function openCreate() {
    setEditingId(null)
    setForm(emptyForm())
    setFormErrors({})
    setFormError(null)
  }

  function openEdit(medicine: MedicineWithId) {
    setEditingId(medicine.id)
    setForm(formFromMedicine(medicine))
    setFormErrors({})
    setFormError(null)
  }

  function openNextReview(items: MedicineWithId[], afterId: string | null) {
    const next = items.find(
      (medicine) => medicine.needsReview && medicine.id !== afterId,
    )
    if (next) openEdit(next)
    else {
      setEditingId(null)
      setForm(null)
    }
  }

  function updateField<K extends keyof MedicineFormState>(
    key: K,
    value: MedicineFormState[K],
  ) {
    setForm((current) => (current ? { ...current, [key]: value } : current))
  }

  async function save(goNext: boolean) {
    if (!form) return
    const errors = validateMedicineDraft({
      ...form,
      searchKeywords: form.searchKeywords,
    })
    setFormErrors(errors)
    if (Object.keys(errors).length > 0) return

    setSaving(true)
    setFormError(null)
    try {
      const payload: MedicineInput = {
        name: form.name,
        activeIngredient: form.activeIngredient,
        unit: normalizeMedicineUnit(form.unit),
        defaultDosage: form.defaultDosage,
        defaultFrequency: form.defaultFrequency,
        defaultInstruction: form.defaultInstruction,
        defaultEye: form.defaultEye === '' ? null : form.defaultEye,
        defaultDurationDays: numberOrNull(form.defaultDurationDays),
        defaultQuantity: numberOrNull(form.defaultQuantity),
        needsReview: false,
        legacyRawUsage: form.legacyRawUsage,
        legacyMedicineId: form.legacyMedicineId,
        searchKeywords: form.searchKeywords
          .split(',')
          .map((keyword) => keyword.trim())
          .filter(Boolean),
        active: form.active,
      }
      if (editingId) await updateMedicine(editingId, payload)
      else await createMedicine(payload)

      const items = await listAllMedicines()
      setMedicines(items)
      if (goNext) openNextReview(items, editingId)
      else {
        setEditingId(null)
        setForm(null)
      }
    } catch (error) {
      setFormError(errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
            Danh mục
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">
            Quản lý thuốc
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Mặc định liều/tần suất dùng để tự điền đơn. Ngừng dùng thay cho xóa.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/clinic"
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            ← Hàng đợi
          </Link>
          {canManage && (
            <button
              type="button"
              onClick={openCreate}
              disabled={!online}
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
            >
              + Thêm thuốc
            </button>
          )}
        </div>
      </div>

      {!online && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          <p className="font-semibold">Mất kết nối mạng</p>
          <p className="mt-1">
            Hệ thống tạm dừng, vui lòng kết nối lại. Các nút thêm/sửa thuốc đang
            bị khóa.
          </p>
        </div>
      )}

      {reviewMedicines.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-amber-900">
                Hàng đợi rà soát
              </p>
              <p className="text-xs text-amber-800">
                Còn {reviewMedicines.length}/{REVIEW_TOTAL} cần rà
              </p>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => openEdit(reviewMedicines[0])}
                disabled={!online}
                className="rounded-lg bg-amber-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500"
              >
                Rà thuốc tiếp theo
              </button>
            )}
          </div>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-amber-200">
            <div
              className="h-full rounded-full bg-amber-600"
              style={{
                width: `${Math.max(
                  0,
                  Math.min(100, ((REVIEW_TOTAL - reviewMedicines.length) / REVIEW_TOTAL) * 100),
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          aria-label="Tìm thuốc"
          placeholder="Tìm không dấu theo tên, hoạt chất, từ khóa…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-56 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
        />
        <div className="flex flex-wrap gap-1">
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={[
                'rounded-lg px-2.5 py-1.5 text-xs font-medium',
                filter === item.value
                  ? 'bg-teal-700 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50',
              ].join(' ')}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {loadError && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {loadError}
        </p>
      )}
      {loading && <p className="text-sm text-slate-500">Đang tải danh mục…</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Tên</th>
              <th className="px-3 py-2">Hoạt chất</th>
              <th className="px-3 py-2">Đơn vị</th>
              <th className="px-3 py-2">Mặc định (liều / tần suất / ngày / SL)</th>
              <th className="px-3 py-2">Trạng thái</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {visible.map((medicine) => (
              <tr key={medicine.id} className="border-t border-slate-100">
                <td className="px-3 py-2 font-medium text-slate-900">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {medicine.name}
                    {medicine.needsReview && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        Chưa rà
                      </span>
                    )}
                    {medicine.legacyMedicineId &&
                      duplicateIds.has(medicine.legacyMedicineId) && (
                        <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-semibold text-violet-800">
                          Trùng mã cũ
                        </span>
                      )}
                  </span>
                </td>
                <td className="px-3 py-2 text-slate-600">
                  {medicine.activeIngredient || '—'}
                </td>
                <td className="px-3 py-2 text-slate-600">
                  {medicine.unit || '—'}
                </td>
                <td className="px-3 py-2 text-slate-600">
                  {[
                    medicine.defaultDosage || '—',
                    medicine.defaultFrequency || '—',
                    medicine.defaultDurationDays
                      ? `${medicine.defaultDurationDays} ngày`
                      : '—',
                    medicine.defaultQuantity
                      ? String(medicine.defaultQuantity)
                      : '—',
                  ].join(' / ')}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={[
                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                      medicine.active
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-100 text-slate-500',
                    ].join(' ')}
                  >
                    {medicine.active ? 'Đang dùng' : 'Ngừng dùng'}
                  </span>
                </td>
                <td className="px-3 py-2 text-right">
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openEdit(medicine)}
                      disabled={!online}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Sửa
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!loading && visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                  Không có thuốc khớp bộ lọc.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {!canManage && (
        <p className="text-xs text-slate-500">
          Tài khoản hiện tại chỉ xem danh mục. Chỉ owner/doctor được thêm hoặc sửa.
        </p>
      )}

      {form && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-10"
          role="dialog"
          aria-modal="true"
          aria-label={editingId ? 'Sửa thuốc' : 'Thêm thuốc'}
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {editingId ? 'Sửa thuốc' : 'Thêm thuốc'}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Các trường mặc định được tự điền vào đơn khi chọn thuốc.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setForm(null)
                  setEditingId(null)
                }}
                className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Đóng
              </button>
            </div>

            {form.legacyRawUsage !== '' && (
              <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                  Chuỗi gốc từ Sheet
                </p>
                <p className="mt-1 whitespace-pre-wrap text-amber-900">
                  {form.legacyRawUsage}
                </p>
              </div>
            )}

            {form.legacyMedicineId &&
              duplicateIds.has(form.legacyMedicineId) && (
                <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
                  <p className="font-semibold">Trùng mã cũ {form.legacyMedicineId}</p>
                  <p className="mt-1 text-xs">
                    Bác sĩ xác nhận tại chỗ: khác dạng bào chế thì đặt tên phân
                    biệt; trùng bản ghi thì tắt “Đang dùng” ở bản thừa.
                  </p>
                </div>
              )}

            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-slate-600">
                Tên thuốc *
                <input
                  value={form.name}
                  maxLength={200}
                  onChange={(event) => updateField('name', event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                {formErrors.name && (
                  <span className="mt-1 block text-red-700">{formErrors.name}</span>
                )}
              </label>
              <label className="text-xs text-slate-600">
                Hoạt chất
                <input
                  value={form.activeIngredient}
                  maxLength={150}
                  onChange={(event) =>
                    updateField('activeIngredient', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                Đơn vị (chọn hoặc gõ)
                <input
                  list="medicine-unit-options"
                  value={form.unit}
                  maxLength={30}
                  onChange={(event) => updateField('unit', event.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                Đường dùng mặc định
                <select
                  value={form.defaultEye}
                  onChange={(event) =>
                    updateField(
                      'defaultEye',
                      event.target.value as PrescriptionRoute | '',
                    )
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                >
                  <option value="">— Không mặc định —</option>
                  {PRESCRIPTION_ROUTES.map((route) => (
                    <option key={route} value={route}>
                      {ROUTE_LABELS[route]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-xs text-slate-600">
                Liều mặc định
                <input
                  value={form.defaultDosage}
                  maxLength={50}
                  onChange={(event) =>
                    updateField('defaultDosage', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                Tần suất mặc định
                <input
                  value={form.defaultFrequency}
                  maxLength={80}
                  onChange={(event) =>
                    updateField('defaultFrequency', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600">
                Số ngày mặc định (1–365, trống = theo nhu cầu)
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={form.defaultDurationDays}
                  onChange={(event) =>
                    updateField('defaultDurationDays', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                {formErrors.defaultDurationDays && (
                  <span className="mt-1 block text-red-700">
                    {formErrors.defaultDurationDays}
                  </span>
                )}
              </label>
              <label className="text-xs text-slate-600">
                Số lượng mặc định (&gt; 0 … ≤ 999, trống = theo nhu cầu)
                <input
                  type="number"
                  min={0.5}
                  max={999}
                  step="0.5"
                  value={form.defaultQuantity}
                  onChange={(event) =>
                    updateField('defaultQuantity', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                {formErrors.defaultQuantity && (
                  <span className="mt-1 block text-red-700">
                    {formErrors.defaultQuantity}
                  </span>
                )}
              </label>
              <label className="text-xs text-slate-600 sm:col-span-2">
                Hướng dẫn mặc định
                <input
                  value={form.defaultInstruction}
                  maxLength={200}
                  onChange={(event) =>
                    updateField('defaultInstruction', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
              </label>
              <label className="text-xs text-slate-600 sm:col-span-2">
                Từ khóa tìm kiếm (phân cách bằng dấu phẩy, tối đa 20)
                <input
                  value={form.searchKeywords}
                  onChange={(event) =>
                    updateField('searchKeywords', event.target.value)
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
                />
                {formErrors.searchKeywords && (
                  <span className="mt-1 block text-red-700">
                    {formErrors.searchKeywords}
                  </span>
                )}
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(event) => updateField('active', event.target.checked)}
                />
                Đang dùng (bỏ chọn = ngừng dùng)
              </label>
            </div>

            <datalist id="medicine-unit-options">
              {MEDICINE_UNIT_SUGGESTIONS.map((unit) => (
                <option key={unit} value={unit} />
              ))}
            </datalist>

            {formError && (
              <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void save(false)}
                disabled={saving || !online}
                className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:bg-slate-300"
              >
                {saving ? 'Đang lưu…' : 'Lưu'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => void save(true)}
                  disabled={saving || !online}
                  className="rounded-xl border border-teal-300 bg-white px-4 py-2 text-sm font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-50"
                >
                  Lưu &amp; sang thuốc tiếp theo
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
