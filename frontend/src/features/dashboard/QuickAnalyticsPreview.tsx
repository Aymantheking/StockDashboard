import type { ReactNode } from "react"

export function QuickAnalyticsPreview({ children }: { children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-white p-6 shadow-[var(--shadow-card)]">
      <h3 className="mb-4 text-xl font-bold text-[var(--primary-dark)]">Quick Analytics Preview</h3>
      {children}
    </section>
  )
}
