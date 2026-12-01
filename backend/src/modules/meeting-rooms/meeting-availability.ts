import { BadRequestException, ConflictException } from '@nestjs/common'
import type { EntityManager } from 'typeorm'
import { type MeetingRoom, MeetingRoomBlockedInterval, MeetingRoomReservation } from './meeting-room.entity'
import { assertBookingWindow, minutes } from './meeting-time'

type MeetingInterval = Pick<MeetingRoomReservation, 'startAt' | 'endAt'>
type Booking = MeetingInterval & Pick<MeetingRoomReservation, 'startTime' | 'endTime' | 'participants'>

export function assertRoomBooking(room: MeetingRoom, input: Booking) {
  assertBookingWindow(input.startTime, input.endTime)
  if (!room.active) throw new ConflictException('Meeting room is blocked')
  if (input.startAt <= new Date()) throw new BadRequestException('Reservations must start in the future')
  if (minutes(input.startTime) < minutes(room.opensAt) || minutes(input.endTime, true) > minutes(room.closesAt, true)) {
    throw new BadRequestException('Reservation falls outside room opening hours')
  }
  if (input.participants > room.capacity) throw new BadRequestException('Participant count exceeds room capacity')
}

// Writers pass their locked manager. Readers use the same half-open interval queries.
export function findApprovedMeetingConflicts(m: EntityManager, roomId: string, input: MeetingInterval, exceptId?: number) {
  return m.getRepository(MeetingRoomReservation).createQueryBuilder('r')
    .where('r."roomId" = :roomId AND r.status = :status', { roomId, status: 'APPROVED' })
    .andWhere('r."startAt" < :end AND r."endAt" > :start', { start: input.startAt, end: input.endAt })
    .andWhere('r.id != :exceptId', { exceptId: exceptId || 0 })
    .orderBy('r."startAt"', 'ASC')
    .getMany()
}

export function findMeetingBlocks(m: EntityManager, roomId: string, input: MeetingInterval) {
  return m.getRepository(MeetingRoomBlockedInterval).createQueryBuilder('b')
    .where('b."roomId" = :roomId AND b.active = true', { roomId })
    .andWhere('b."startAt" < :end AND b."endAt" > :start', { start: input.startAt, end: input.endAt })
    .getMany()
}

export async function assertMeetingAvailable(m: EntityManager, room: MeetingRoom, input: Booking, exceptId?: number) {
  assertRoomBooking(room, input)
  if ((await findMeetingBlocks(m, room.id, input)).length) throw new ConflictException('Interval is blocked for maintenance')
  if ((await findApprovedMeetingConflicts(m, room.id, input, exceptId)).length) {
    throw new ConflictException('Room already has an approved reservation in this interval')
  }
}
