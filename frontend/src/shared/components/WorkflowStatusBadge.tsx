const requestColors: Record<string, string> = {
  Pending: "bg-yellow-100 text-yellow-800",
  Approved: "bg-green-100 text-green-800",
  Rejected: "bg-red-100 text-red-800",
  Reserved: "bg-[var(--magenta-soft)] text-[var(--magenta)]",
  Borrowed: "bg-[#EFEAFB] text-[#4E2D8C]",
  "Return Pending": "bg-purple-100 text-purple-800",
  Returned: "bg-green-100 text-green-800",
  Damaged: "bg-red-100 text-red-800",
  Cancelled: "bg-gray-100 text-gray-800",
}
const purchaseColors: Record<string, string> = {
  Received: requestColors.Returned,
  Cancelled: requestColors.Cancelled,
  "In Transit": "bg-blue-100 text-blue-800",
  Ordered: requestColors.Borrowed,
  Approved: requestColors.Approved,
}

export function WorkflowStatusBadge({ status, variant }: { status: string; variant: "request" | "purchase" }) {
  const palette = variant === "request" ? requestColors : purchaseColors
  // Preserve the legacy request renderer's inherited-key output, while purchases
  // always used their pending fallback for unsupported labels.
  const colors = Object.hasOwn(palette, status) ? palette[status]
    : variant === "request" && status in palette ? "undefined undefined" : requestColors.Pending
  const shape = variant === "request" ? "px-3 py-1 rounded-full" : "rounded-full px-3 py-1"
  return <span className={`${shape} text-sm font-semibold ${colors}`}>{status}</span>
}
