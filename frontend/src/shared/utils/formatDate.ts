export function getTodayDate() {
  return new Date().toISOString().slice(0, 10)
}

export function isPastDate(value?: string | null) {
  return Boolean(value && value < getTodayDate())
}

export function formatRequestedAt(value?: string) {
  if (!value) {
    return "-"
  }

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return "-"
  }

  return date.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
}
