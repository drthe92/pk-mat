interface EmptyStateProps {
  title: string
  description: string
  testId?: string
}

export function EmptyState({ title, description, testId }: EmptyStateProps) {
  return (
    <div
      data-testid={testId}
      className="rounded-2xl border border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center"
    >
      <div
        aria-hidden="true"
        className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-xl text-slate-400"
      >
        ○
      </div>
      <p className="text-base font-semibold text-slate-800">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">{description}</p>
      <p className="mt-4 inline-flex rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
        chưa có dữ liệu — scaffold Phase 1
      </p>
    </div>
  )
}
