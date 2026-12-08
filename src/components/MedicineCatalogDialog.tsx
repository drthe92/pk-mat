/**
 * Danh sách đầy đủ thuốc để chọn khi không muốn gõ tìm.
 * Có ô tìm kiếm không dấu; kết quả dùng chung xếp hạng với combobox.
 */

import { useMemo, useState } from 'react'
import {
  filterMedicines,
  medicineOptionLines,
} from '../core/search/medicineSearch'
import type { MedicineWithId } from '../core/repositories'

interface MedicineCatalogDialogProps {
  open: boolean
  medicines: readonly MedicineWithId[]
  onSelect: (medicine: MedicineWithId) => void
  onClose: () => void
}

export function MedicineCatalogDialog({
  open,
  medicines,
  onSelect,
  onClose,
}: MedicineCatalogDialogProps) {
  const [query, setQuery] = useState('')

  const visible = useMemo(() => {
    if (query.trim() === '') return medicines
    return filterMedicines(query, medicines).map((entry) => entry.medicine)
  }, [medicines, query])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-16"
      role="dialog"
      aria-modal="true"
      aria-label="Chọn thuốc từ danh mục"
    >
      <div className="w-full max-w-xl rounded-2xl bg-white p-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Chọn thuốc từ danh mục
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              {medicines.length} thuốc đang dùng · gõ không dấu để tìm.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Đóng
          </button>
        </div>

        <input
          autoFocus
          aria-label="Tìm thuốc trong danh mục"
          placeholder="Tìm theo tên, hoạt chất, từ khóa…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="mt-3 w-full rounded-lg border border-slate-300 px-2 py-1.5 text-sm"
        />

        <ul className="mt-2 max-h-96 space-y-1 overflow-y-auto">
          {visible.length === 0 && (
            <li className="px-2 py-3 text-sm text-slate-500">
              Không có thuốc khớp.
            </li>
          )}
          {visible.map((medicine) => {
            const lines = medicineOptionLines(medicine)
            return (
              <li key={medicine.id}>
                <button
                  type="button"
                  onClick={() => onSelect(medicine)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-left transition hover:border-teal-300 hover:bg-teal-50/50"
                >
                  <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-900">
                    {lines.primary}
                    {medicine.needsReview && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                        Chưa rà
                      </span>
                    )}
                  </span>
                  {lines.secondary !== '' && (
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {lines.secondary}
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
