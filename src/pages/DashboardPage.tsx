import { EmptyState } from '../components/EmptyState'

export function DashboardPage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
          Hôm nay
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Hàng đợi khám bệnh
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Danh sách tiếp nhận và trạng thái lượt khám trong ngày.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {[
          { label: 'Đang chờ', value: '0' },
          { label: 'Đang khám', value: '0' },
          { label: 'Hoàn tất', value: '0' },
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

      <EmptyState
        testId="queue-empty"
        title="Chưa có lượt khám nào trong hàng đợi"
        description="Realtime listener và luồng tiếp nhận sẽ được nối ở bước tiếp theo. App shell hiện không gọi Firestore."
      />
    </section>
  )
}
