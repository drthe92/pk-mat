import { useLocation } from 'react-router'
import { EmptyState } from '../components/EmptyState'

export function ClinicPage() {
  const { pathname } = useLocation()

  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
          Khu vực nhân viên
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Không gian phòng khám
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Tiếp nhận, khám lâm sàng, khúc xạ và in ấn trong một luồng liền mạch.
        </p>
        <p className="mt-2 inline-block rounded-md bg-slate-100 px-2 py-1 font-mono text-xs text-slate-600">
          {pathname}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {['Tiếp nhận', 'Khám lâm sàng', 'Đo khúc xạ', 'In bệnh án / đơn'].map(
          (label) => (
            <div
              key={label}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
            >
              <p className="text-sm font-semibold text-slate-800">{label}</p>
              <p className="mt-1 text-xs text-slate-500">
                Chưa triển khai — scaffold Phase 1.
              </p>
            </div>
          ),
        )}
      </div>

      <EmptyState
        testId="clinic-empty"
        title="Chưa có dữ liệu phòng khám"
        description="Đăng nhập Staff (Custom Claim staff:true) và các module nghiệp vụ sẽ được bổ sung sau khi project Firebase sẵn sàng."
      />
    </section>
  )
}
