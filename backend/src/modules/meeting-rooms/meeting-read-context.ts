import { In, LessThan, MoreThan, type EntityManager } from "typeorm"
import { Collaborator } from "../collaborators/collaborator.entity"
import { User } from "../users/user.entity"
import { MeetingRoom, MeetingRoomBlockedInterval, MeetingRoomReservation } from "./meeting-room.entity"

type Interval = Pick<MeetingRoomReservation, "startAt" | "endAt" | "roomId">

function indexIntervals<T extends Interval>(rows: T[]) {
  const rooms = new Map<string, { rows: T[]; maxEnds: number[] }>()
  for (const row of rows) {
    const room = rooms.get(row.roomId) ?? { rows: [], maxEnds: [] }
    room.rows.push(row)
    room.maxEnds.push(Math.max(room.maxEnds[room.maxEnds.length - 1] ?? -Infinity, row.endAt.getTime()))
    rooms.set(row.roomId, room)
  }
  return (range: Interval) => {
    const room = rooms.get(range.roomId)
    if (!room) return []
    const start = range.startAt.getTime(), end = range.endAt.getTime()
    let low = 0, high = room.rows.length
    while (low < high) {
      const middle = (low + high) >>> 1
      if (room.rows[middle].startAt.getTime() < end) low = middle + 1
      else high = middle
    }
    const matches: T[] = []
    // A prefix maximum also handles older, unusually long overlapping intervals.
    for (let i = low - 1; i >= 0 && room.maxEnds[i] > start; i--) {
      if (room.rows[i].endAt.getTime() > start) matches.push(room.rows[i])
    }
    return matches.reverse()
  }
}

export async function buildMeetingReadContext(m: EntityManager, rows: MeetingRoomReservation[], knownRoom?: MeetingRoom) {
  const rooms = [...new Set(rows.map(row => row.roomId))]
  const range = rows.reduce((bounds, row) => ({
    start: bounds.start < row.startAt ? bounds.start : row.startAt,
    end: bounds.end > row.endAt ? bounds.end : row.endAt,
  }), { start: rows[0].startAt, end: rows[0].endAt })
  const where = { roomId: In(rooms), startAt: LessThan(range.end), endAt: MoreThan(range.start) }
  const [roomRows, approved, blocks] = await Promise.all([
    knownRoom ? [knownRoom] : m.findBy(MeetingRoom, { id: In(rooms) }),
    m.find(MeetingRoomReservation, { where: { ...where, status: "APPROVED" }, order: { startAt: "ASC" } }),
    m.find(MeetingRoomBlockedInterval, { where: { ...where, active: true }, order: { startAt: "ASC" } }),
  ])
  const participants = [...rows, ...approved]
  const [employees, requesters] = await Promise.all([
    m.find(Collaborator, {
      where: { id: In([...new Set(participants.map(row => row.employeeId))]) },
      select: { id: true, name: true, responsibleManagerId: true },
    }),
    m.find(User, {
      where: { id: In([...new Set(participants.map(row => row.requesterUserId))]) },
      select: { id: true, role: true },
    }),
  ])
  return {
    rooms: new Map(roomRows.map(row => [row.id, row])),
    employees: new Map(employees.map(row => [row.id, row])),
    requesters: new Map(requesters.map(row => [row.id, row])),
    conflicts: indexIntervals(approved),
    blocks: indexIntervals(blocks),
  }
}

export type MeetingReadContext = Awaited<ReturnType<typeof buildMeetingReadContext>>
