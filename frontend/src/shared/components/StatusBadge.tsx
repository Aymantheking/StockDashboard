export function StatusBadge({
  status,
  className = "",
}: {
  status: string
  className?: string
}) {
  const normalizedStatus = status.toLowerCase()
  const statusColorMap: Record<string, string> = {
    available: "bg-[var(--teal-soft)] text-[var(--teal-dark)]",
    pending: "bg-[#EFEAFB] text-[#4E2D8C]",
    approved: "bg-[var(--teal-soft)] text-[var(--teal-dark)]",
    received: "bg-[var(--teal-soft)] text-[var(--teal-dark)]",
    returned: "bg-[var(--teal-soft)] text-[var(--teal-dark)]",
    reserved: "bg-[var(--magenta-soft)] text-[var(--magenta)]",
    borrowed: "bg-[#EFEAFB] text-[#4E2D8C]",
    ordered: "bg-[#EFEAFB] text-[#4E2D8C]",
    "in transit": "bg-blue-100 text-blue-800",
    "return pending": "bg-[#EFEAFB] text-[#4E2D8C]",
    "low stock": "bg-orange-100 text-orange-700",
    "not available": "bg-red-100 text-red-700",
    damaged: "bg-red-100 text-red-700",
    rejected: "bg-red-100 text-red-800",
    cancelled: "bg-gray-100 text-gray-800",
  }
  const statusClasses =
    statusColorMap[normalizedStatus] || "bg-gray-100 text-gray-700"

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClasses} ${className}`}
    >
      {status}
    </span>
  )
}
