import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
      <p className="text-sm font-semibold uppercase tracking-widest text-teal-700">
        404
      </p>
      <h1 className="mt-2 text-2xl font-bold text-slate-900">
        Không tìm thấy trang
      </h1>
      <p className="mt-2 text-sm text-slate-500">
        Đường dẫn không thuộc app shell Phase 1.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white hover:bg-teal-800"
      >
        Về hàng đợi
      </Link>
    </section>
  )
}
