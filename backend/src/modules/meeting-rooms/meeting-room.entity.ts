import { Column, CreateDateColumn, Entity, PrimaryColumn, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm"

// Migrations own these tables, including their constraints, in development too.
@Entity({ name: 'meeting_rooms', synchronize: false })
export class MeetingRoom {
  @PrimaryColumn({ type:'varchar', length:16 }) id: string
  @Column() name: string
  @Column({ type:'int' }) capacity: number
  @Column({ type:'text', default:'' }) description: string
  @Column({ default:true }) active: boolean
  @Column({ type:'varchar', length:5 }) opensAt: string
  @Column({ type:'varchar', length:5 }) closesAt: string
  @Column({ type:'jsonb', default:() => "'[]'::jsonb" }) features: string[]
  @Column({ type:'int', default:1 }) version: number
}
export type MeetingStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
@Entity({ name:'meeting_room_reservations', synchronize:false })
export class MeetingRoomReservation {
  @PrimaryGeneratedColumn() id: number
  @Column() roomId: string
  @Column({ type:'int' }) employeeId: number
  @Column({ type:'int' }) requesterUserId: number
  @Column({ type:'int', nullable:true }) approverId: number | null
  @Column() title: string
  @Column({ type:'text', default:'' }) description: string
  @Column({ type:'int' }) participants: number
  @Column({ type:'date' }) date: string
  @Column({ type:'varchar', length:5 }) startTime: string
  @Column({ type:'varchar', length:5 }) endTime: string
  @Column({ type:'timestamptz' }) startAt: Date
  @Column({ type:'timestamptz' }) endAt: Date
  @Column({ type:'varchar', default:'PENDING' }) status: MeetingStatus
  @Column({ type:'text', default:'' }) decisionComment: string
  @CreateDateColumn({ type:'timestamptz' }) createdAt: Date
  @UpdateDateColumn({ type:'timestamptz' }) updatedAt: Date
}
@Entity({ name:'meeting_room_blocks', synchronize:false })
export class MeetingRoomBlockedInterval {
  @PrimaryGeneratedColumn() id: number
  @Column() roomId: string
  @Column({ type:'date' }) date: string
  @Column({ type:'varchar', length:5 }) startTime: string
  @Column({ type:'varchar', length:5 }) endTime: string
  @Column({ type:'timestamptz' }) startAt: Date
  @Column({ type:'timestamptz' }) endAt: Date
  @Column({ type:'text' }) reason: string
  @Column({ default:true }) active: boolean
  @Column({ type:'int' }) createdBy: number
  @CreateDateColumn({ type:'timestamptz' }) createdAt: Date
}
@Entity({ name:'meeting_reservation_audit', synchronize:false })
export class MeetingReservationAudit {
  @PrimaryGeneratedColumn() id: number
  @Column({ type:'int', nullable:true }) reservationId: number | null
  @Column() roomId: string
  @Column({ type:'int' }) actorId: number
  @Column() action: string
  @Column({ type:'text' }) reason: string
  @Column({ type:'jsonb' }) snapshot: object
  @CreateDateColumn({ type:'timestamptz' }) createdAt: Date
}
