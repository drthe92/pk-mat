import { useSearchParams } from 'react-router'
import { EmptyState } from '../components/EmptyState'

export function LookupPage() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('t')

  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">
          Cổng tra cứu
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          Tra cứu hồ sơ
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Mở bằng mã QR trên phiếu in. Token có hạn, không cần đăng nhập.
        </p>
      </div>

      {token ? (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
          <p className="font-medium text-slate-800">Đã nhận mã tra cứu</p>
          <p className="mt-1 break-all font-mono text-xs text-slate-500">
            {token}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Token sẽ được kiểm tra hạn dùng và trạng thái thu hồi khi nối dữ liệu.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Thiếu mã tra cứu. Hãy quét lại QR hoặc kiểm tra tham số{' '}
          <code className="font-mono">?t=</code>.
        </div>
      )}

      <EmptyState
        testId="lookup-empty"
        title="Chưa có hồ sơ để hiển thị"
        description="Phase 1 scaffold chưa đọc share_tokens. Cổng tra cứu tối thiểu sẽ đọc đúng một token còn hiệu lực và hiển thị lượt khám + lịch sử tóm tắt."
      />
    </section>
  )
}
