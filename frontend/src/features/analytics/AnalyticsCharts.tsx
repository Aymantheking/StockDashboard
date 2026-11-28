import type { ReactNode } from "react"

export function ChartCard({
  title,
  chartId,
  children,
}: {
  title: string
  chartId?: string
  children: ReactNode
}) {
  return (
    <div id={chartId} className="rounded-xl border border-[var(--border)] bg-white p-6 shadow-[var(--shadow-card)]">
      <h3 className="mb-4 text-xl font-bold text-[var(--primary-dark)]">{title}</h3>
      {children}
    </div>
  )
}

export function AnalyticsTable({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--border)] bg-white p-6 shadow-[var(--shadow-card)]">
      <h3 className="mb-4 text-xl font-bold text-[var(--primary-dark)]">{title}</h3>
      {children}
    </div>
  )
}
