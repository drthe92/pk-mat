import { EmptyState } from '../components/EmptyState'

export function BookPage() {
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
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">
        <p className="font-medium text-slate-800">Khung giờ dự kiến</p>
        <p className="mt-1">Thứ 2 – Thứ 6: 18:00–21:00</p>
        <p>Thứ 7 – Chủ nhật: 08:00–11:00 và 14:00–17:00</p>
        <p className="mt-2 text-xs text-slate-500">
          Chỉ nhận đặt trước tối đa 7 ngày; form và transaction slot sẽ được nối ở bước tiếp theo.
        </p>
      </div>

      <EmptyState
        testId="book-empty"
        title="Form đặt lịch chưa được nối dữ liệu"
        description="Phase 1 scaffold mới dựng route và bố cục. Transaction slot_counters + appointments sẽ được triển khai cùng repositories."
      />
    </section>
  )
}
