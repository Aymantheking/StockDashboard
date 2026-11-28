import { BadRequestException } from "@nestjs/common"

export type Schedule = { startDate: string; endDate: string | null; mode: "FULL_ONSITE" | "HYBRID"; referenceMonday: string | null; officeWeek: "A" | "B" | null }
const DAY = 86400000
export function day(value: string): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000") || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new BadRequestException("Use a valid YYYY-MM-DD date")
  return Date.parse(value) / DAY
}
export function date(value: number) { return new Date(value * DAY).toISOString().slice(0, 10) }
export function today() { return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()) }
export function schedule(input: any): Schedule {
  if (!input || !["FULL_ONSITE", "HYBRID"].includes(input.mode)) throw new BadRequestException("Choose FULL_ONSITE or HYBRID")
  const start = day(input.startDate), end = input.endDate === undefined || input.endDate === null || input.endDate === "" ? null : day(input.endDate)
  if (end !== null && end < start) throw new BadRequestException("End date precedes start date")
  if (input.mode === "HYBRID" && (!input.referenceMonday || new Date(day(input.referenceMonday) * DAY).getUTCDay() !== 1 || !["A", "B"].includes(input.officeWeek))) throw new BadRequestException("Hybrid requires a reference Monday and office week A or B")
  return { startDate: input.startDate, endDate: input.endDate || null, mode: input.mode, referenceMonday: input.mode === "HYBRID" ? input.referenceMonday : null, officeWeek: input.mode === "HYBRID" ? input.officeWeek : null }
}
export function occupies(s: Schedule, value: string) {
  const d = day(value)
  if (d < day(s.startDate) || (s.endDate && d > day(s.endDate))) return false
  if (s.mode === "FULL_ONSITE") return true
  const parity = ((Math.floor((d - day(s.referenceMonday!)) / 7) % 2) + 2) % 2
  return parity === (s.officeWeek === "A" ? 0 : 1)
}
export function overlaps(a: Schedule, b: Schedule) {
  return firstConflict(a, b) !== null
}
export function firstConflict(a: Schedule, b: Schedule): string | null {
  const start = Math.max(day(a.startDate), day(b.startDate))
  const end = Math.min(a.endDate ? day(a.endDate) : Infinity, b.endDate ? day(b.endDate) : Infinity, start + 13)
  for (let d = start; d <= end; d++) if (occupies(a, date(d)) && occupies(b, date(d))) return date(d)
  return null
}
export function preview(s: Schedule, start = s.startDate) {
  return Array.from({ length: 28 }, (_, i) => { const value = date(day(start) + i); return { date: value, office: occupies(s, value) } })
}
