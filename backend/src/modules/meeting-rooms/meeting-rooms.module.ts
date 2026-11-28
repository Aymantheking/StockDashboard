import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { MeetingRoom, MeetingRoomReservation, MeetingRoomBlockedInterval, MeetingReservationAudit } from './meeting-room.entity'
import { MeetingRoomsController } from './meeting-rooms.controller'
import { MeetingRoomsService } from './meeting-rooms.service'

@Module({
  imports:[TypeOrmModule.forFeature([MeetingRoom,MeetingRoomReservation,MeetingRoomBlockedInterval,MeetingReservationAudit])],
  controllers:[MeetingRoomsController],providers:[MeetingRoomsService],
})
export class MeetingRoomsModule {}
