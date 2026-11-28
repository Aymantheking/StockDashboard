import { BadRequestException } from "@nestjs/common"

export const MEETING_TIME_ZONE = "Africa/Casablanca"
export const MEETING_WINDOW_START = 6 * 60
export const MEETING_WINDOW_END = 20 * 60
export function assertBookingWindow(startTime: string, endTime: string) {
  if (minutes(startTime) < MEETING_WINDOW_START || minutes(endTime, true) > MEETING_WINDOW_END) {
    throw new BadRequestException("Meeting reservations must stay within 06:00–20:00")
  }
}
export function bookingPeriod(input: Record<string, unknown>): MeetingPeriod {
  const value = period(input)
  assertBookingWindow(value.startTime, value.endTime)
  return value
}
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: MEETING_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
})
export function localParts(instant: Date) {
  const p = Object.fromEntries(formatter.formatToParts(instant).map(item => [item.type, item.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, second: p.second }
}
export function meetingToday() { return localParts(new Date()).date }
export function validDate(value: unknown): string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000") ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new BadRequestException("Use a valid YYYY-MM-DD date")
  return value
}
export function minutes(value: unknown, allowMidnightEnd = false): number {
  if (allowMidnightEnd && value === "24:00") return 1440
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):(00|30)$/.test(value)) throw new BadRequestException("Times must use HH:mm in 30-minute increments")
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3))
}
export function clock(value: number) { return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}` }
export function localInstant(value: string, time: string): Date {
  validDate(value)
  const minute = minutes(time, true)
  const wall = Date.parse(`${value}T00:00:00Z`) + minute * 60000
  const expected = new Date(wall).toISOString().slice(0, 16)
  // Casablanca's UTC offset changes for Ramadan. Enumerate nearby offsets, then
  // round-trip the local wall time; reject DST gaps/folds rather than guess.
  const offsets = new Set<number>()
  for (const hours of [-48, -24, 0, 24, 48]) {
    const sample = new Date(wall + hours * 3600000), parts = localParts(sample)
    offsets.add(Date.parse(`${parts.date}T${parts.time}:${parts.second}Z`) - sample.getTime())
  }
  const candidates = [...offsets].map(offset => new Date(wall - offset)).filter(d => {
    const parts = localParts(d)
    return `${parts.date}T${parts.time}` === expected
  })
  if (candidates.length !== 1) throw new BadRequestException("This local time is ambiguous or unavailable due to a Casablanca clock change. Choose another slot.")
  return candidates[0]
}
export type MeetingPeriod = { date: string; startTime: string; endTime: string; startAt: Date; endAt: Date }
export function period(input: Record<string, unknown>): MeetingPeriod {
  const date = validDate(input.date), start = minutes(input.startTime), end = minutes(input.endTime, true)
  if (end <= start) throw new BadRequestException("End time must follow start time on the same date")
  const startTime = clock(start), endTime = clock(end)
  const startAt = localInstant(date, startTime), endAt = localInstant(date, endTime)
  if (endAt <= startAt) throw new BadRequestException("Invalid meeting duration")
  return { date, startTime, endTime, startAt, endAt }
}
export function intersects(a: { startAt: Date; endAt: Date }, b: { startAt: Date; endAt: Date }) {
  return a.startAt < b.endAt && b.startAt < a.endAt
}
