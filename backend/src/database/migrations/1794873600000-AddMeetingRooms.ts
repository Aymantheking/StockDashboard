import { MigrationInterface, QueryRunner } from 'typeorm'
import { meetingRooms } from '../../modules/office/office-layout'

export class AddMeetingRooms1794873600000 implements MigrationInterface {
  async up(q: QueryRunner) {
    const employeeRef = await q.hasTable('collaborators') ? ' REFERENCES collaborators(id) ON DELETE RESTRICT' : ''
    const userRef = await q.hasTable('users') ? ' REFERENCES users(id) ON DELETE RESTRICT' : ''
    if ((await q.query(`SELECT 1 FROM pg_type WHERE typname = 'notifications_type_enum'`)).length)
      await q.query(`ALTER TYPE notifications_type_enum ADD VALUE IF NOT EXISTS 'MeetingRoomChanged'`)
    await q.query(`CREATE TABLE meeting_rooms (
      id varchar(16) PRIMARY KEY, name varchar NOT NULL, capacity integer NOT NULL CHECK (capacity > 0),
      description text NOT NULL DEFAULT '', active boolean NOT NULL DEFAULT true,
      "opensAt" varchar(5) NOT NULL DEFAULT '08:00', "closesAt" varchar(5) NOT NULL DEFAULT '18:00',
      features jsonb NOT NULL DEFAULT '[]', version integer NOT NULL DEFAULT 1,
      CHECK ("opensAt" ~ '^([01][0-9]|2[0-3]):(00|30)$'),
      CHECK ("closesAt" ~ '^([01][0-9]|2[0-3]):(00|30)$' OR "closesAt" = '24:00'), CHECK ("opensAt" < "closesAt")
    )`)
    for (const room of meetingRooms) await q.query(`INSERT INTO meeting_rooms(id,name,capacity) VALUES ($1,$2,$3) ON CONFLICT(id) DO NOTHING`,[room.id,room.name,room.capacity])
    const interval = `date date NOT NULL, "startTime" varchar(5) NOT NULL, "endTime" varchar(5) NOT NULL,
      "startAt" timestamptz NOT NULL, "endAt" timestamptz NOT NULL, CHECK ("startAt" < "endAt"),
      CHECK ("startTime" ~ '^([01][0-9]|2[0-3]):(00|30)$'),
      CHECK ("endTime" ~ '^([01][0-9]|2[0-3]):(00|30)$' OR "endTime" = '24:00'), CHECK ("startTime" < "endTime")`
    await q.query(`CREATE TABLE meeting_room_reservations (
      id SERIAL PRIMARY KEY, "roomId" varchar(16) NOT NULL REFERENCES meeting_rooms(id),
      "employeeId" integer NOT NULL${employeeRef}, "requesterUserId" integer NOT NULL${userRef}, "approverId" integer${userRef},
      title varchar NOT NULL, description text NOT NULL DEFAULT '', participants integer NOT NULL CHECK (participants > 0),
      ${interval}, status varchar NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
      "decisionComment" text NOT NULL DEFAULT '', "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now()
    )`)
    await q.query(`CREATE INDEX ON meeting_room_reservations ("roomId", "startAt", "endAt") WHERE status = 'APPROVED'`)
    await q.query(`CREATE INDEX ON meeting_room_reservations ("employeeId", date, status)`)
    await q.query(`CREATE TABLE meeting_room_blocks (
      id SERIAL PRIMARY KEY, "roomId" varchar(16) NOT NULL REFERENCES meeting_rooms(id), ${interval},
      reason text NOT NULL, active boolean NOT NULL DEFAULT true, "createdBy" integer NOT NULL${userRef}, "createdAt" timestamptz NOT NULL DEFAULT now()
    )`)
    await q.query(`CREATE INDEX ON meeting_room_blocks ("roomId", date) WHERE active`)
    await q.query(`CREATE TABLE meeting_reservation_audit (
      id SERIAL PRIMARY KEY, "reservationId" integer REFERENCES meeting_room_reservations(id),
      "roomId" varchar(16) NOT NULL REFERENCES meeting_rooms(id), "actorId" integer NOT NULL${userRef},
      action varchar NOT NULL, reason text NOT NULL DEFAULT '', snapshot jsonb NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now()
    )`)
  }
  async down() { throw new Error('Meeting reservations and audit history are retained; review an explicit archival plan before rollback.') }
}
