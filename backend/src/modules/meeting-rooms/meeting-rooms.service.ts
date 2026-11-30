import { notificationEntities } from "../notifications/notification-input"
import { emailKey, uniqueEmailMatch } from "../../common/email-identity"
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common'
import { DataSource, EntityManager, In } from 'typeorm'
import { AuthenticatedUser } from '../../common/authenticated-request'
import { Collaborator } from '../collaborators/collaborator.entity'
import { User, UserRole, EmailVerificationStatus } from '../users/user.entity'
import { Notification, NotificationType } from '../notifications/notification.entity'
import { meetingRooms } from '../office/office-layout'
import { MeetingRoom, MeetingRoomReservation, MeetingRoomBlockedInterval, MeetingReservationAudit } from './meeting-room.entity'
import { blockDto, commentDto, modificationDto, reservationDto, roomDto } from './meeting.dto'
import { clock, intersects, meetingToday, minutes, period, validDate, assertBookingWindow, MEETING_WINDOW_START, MEETING_WINDOW_END } from './meeting-time'

@Injectable()
export class MeetingRoomsService {
  constructor(private readonly db: DataSource) {}

  private async write<T>(roomIds: string[], operation: (m: EntityManager) => Promise<T>) {
    return this.db.transaction('READ COMMITTED', async m => {
      // A distinct lock domain from workstation assignments. All writers acquire
      // room locks in sorted order, including settings, blocks and reschedules.
      for (const id of [...new Set(roomIds)].sort()) await m.query('SELECT pg_advisory_xact_lock(73423, hashtext($1))', [id])
      return operation(m)
    })
  }
  private async actor(m: EntityManager, u: AuthenticatedUser) {
    const actor = await m.findOneBy(User, { id:u.id })
    if (!actor || actor.emailVerificationStatus !== EmailVerificationStatus.Verified) throw new ForbiddenException('Verified account required')
    return actor
  }
  private admin(u: AuthenticatedUser) { if (u.role !== UserRole.Admin) throw new ForbiddenException('Admin access required') }
  private async ownEmployee(m: EntityManager, u: AuthenticatedUser) {
    const employee = await uniqueEmailMatch(m.getRepository(Collaborator), u.email)
    if (!employee) throw new BadRequestException('A unique existing employee profile must be linked to your account email')
    return employee
  }
  private async team(m: EntityManager, e: Collaborator, u: AuthenticatedUser, requesterUserId: number) {
    if (u.role !== UserRole.InventoryManager || e.responsibleManagerId !== u.id || requesterUserId === u.id) return false
    const requester = await m.findOneBy(User, {id:requesterUserId})
    return Boolean(requester && ![UserRole.Admin,UserRole.InventoryManager].includes(requester.role))
  }
  private async visible(m: EntityManager, r: MeetingRoomReservation, u: AuthenticatedUser) {
    if (u.role === UserRole.Admin || r.requesterUserId === u.id) return true
    const e = await m.findOneBy(Collaborator, { id:r.employeeId })
    return Boolean(e && await this.team(m,e,u,r.requesterUserId))
  }
  private async canDecide(m: EntityManager, r: MeetingRoomReservation, u: AuthenticatedUser) {
    return r.requesterUserId !== u.id && (u.role === UserRole.Admin || await this.visible(m,r,u))
  }
  private async route(m: EntityManager, e: Collaborator, u: AuthenticatedUser) {
    if ([UserRole.Admin,UserRole.InventoryManager].includes(u.role) || !e.responsibleManagerId) return null
    const manager = await m.findOneBy(User, {id:e.responsibleManagerId,role:UserRole.InventoryManager,emailVerificationStatus:EmailVerificationStatus.Verified})
    return manager && manager.id !== u.id ? manager.id : null
  }
  private async room(m: EntityManager, id: string) {
    const r = await m.findOneBy(MeetingRoom, {id})
    if (!r) throw new NotFoundException('Meeting room not found')
    return r
  }
  private async reservation(m: EntityManager, id: number, locked = false) {
    const r = await m.findOne(MeetingRoomReservation,{where:{id}, ...(locked ? {lock:{mode:'pessimistic_write' as const}} : {})})
    if (!r) throw new NotFoundException('Meeting reservation not found')
    return r
  }
  async rooms() {
    const rooms = await this.db.manager.find(MeetingRoom,{order:{id:'ASC'}})
    return rooms.map(r => ({...r, position:meetingRooms.find(def => def.id === r.id)}))
  }
  private validForRoom(room: MeetingRoom, input: {startAt:Date; endAt:Date; startTime:string; endTime:string; participants:number}) {
    assertBookingWindow(input.startTime,input.endTime)
    if (!room.active) throw new ConflictException('Meeting room is blocked')
    if (input.startAt <= new Date()) throw new BadRequestException('Reservations must start in the future')
    if (minutes(input.startTime) < minutes(room.opensAt) || minutes(input.endTime,true) > minutes(room.closesAt,true)) throw new BadRequestException('Reservation falls outside room opening hours')
    if (input.participants > room.capacity) throw new BadRequestException('Participant count exceeds room capacity')
  }
  private async conflicts(m: EntityManager, roomId: string, input: {startAt:Date;endAt:Date}, exceptId?: number) {
    return m.getRepository(MeetingRoomReservation).createQueryBuilder('r').where('r."roomId" = :roomId AND r.status = :status', {roomId,status:'APPROVED'})
      .andWhere('r."startAt" < :end AND r."endAt" > :start', {start:input.startAt,end:input.endAt})
      .andWhere('r.id != :exceptId',{exceptId:exceptId || 0}).orderBy('r."startAt"','ASC').getMany()
  }
  private async blocked(m: EntityManager, roomId: string, input: {startAt:Date;endAt:Date}) {
    return m.getRepository(MeetingRoomBlockedInterval).createQueryBuilder('b').where('b."roomId" = :roomId AND b.active = true',{roomId})
      .andWhere('b."startAt" < :end AND b."endAt" > :start',{start:input.startAt,end:input.endAt}).getMany()
  }
  private async ensureAvailable(m: EntityManager, room: MeetingRoom, input: {startAt:Date;endAt:Date;startTime:string;endTime:string;participants:number}, exceptId?:number) {
    this.validForRoom(room,input)
    if ((await this.blocked(m,room.id,input)).length) throw new ConflictException('Interval is blocked for maintenance')
    if ((await this.conflicts(m,room.id,input,exceptId)).length) throw new ConflictException('Room already has an approved reservation in this interval')
  }
  private async audit(m:EntityManager, roomId:string, actorId:number, action:string, snapshot:object, reason = '', reservationId:number|null = null) {
    await m.save(MeetingReservationAudit,m.create(MeetingReservationAudit,{roomId,actorId,action,snapshot,reason,reservationId}))
  }
  private summary(r: MeetingRoomReservation, room: MeetingRoom) { return `${room.name} · ${r.date} ${r.startTime}–${r.endTime} (Africa/Casablanca)` }
  private async notify(m: EntityManager, ids: number[], r: MeetingRoomReservation, room:MeetingRoom, title:string, comment='', actionable=false) {
    for (const notification of notificationEntities(m.getRepository(Notification),ids,{
      type:NotificationType.MeetingRoomChanged, title, message:`${this.summary(r,room)}${comment ? ` · ${comment}` : ''}`,
      targetPage:'Meeting Room Reservations',targetSection:'MeetingRoomRequests',targetId:r.id,isActionable:actionable,
    })) await m.save(Notification,notification)
  }
  private async approvers(m: EntityManager, approverId:number|null, requesterId:number) {
    return approverId ? [approverId] : (await m.findBy(User,{role:UserRole.Admin,emailVerificationStatus:EmailVerificationStatus.Verified})).map(a=>a.id).filter(id=>id!==requesterId)
  }
  private async closeNotifications(m:EntityManager, id:number) {
    await m.update(Notification,{targetSection:'MeetingRoomRequests',targetId:id,isActionable:true},{isActionable:false})
  }
  async create(value:unknown, user:AuthenticatedUser) {
    const input = reservationDto(value)
    return this.write([input.roomId],async m=>{
      const u=await this.actor(m,user), e=await this.ownEmployee(m,u), room=await this.room(m,input.roomId)
      if(u.role===UserRole.Viewer) throw new ForbiddenException('Viewer accounts are read-only')
      // A pending proposal can overlap an approved meeting (scenario 2), but
      // cannot bypass room restrictions. Only approval confirms occupancy.
      this.validForRoom(room,input)
      if ((await this.blocked(m,room.id,input)).length) throw new ConflictException('Interval is blocked for maintenance')
      const approverId=await this.route(m,e,u)
      const r=await m.save(MeetingRoomReservation,m.create(MeetingRoomReservation,{...input,employeeId:e.id,requesterUserId:u.id,approverId}))
      await this.audit(m,room.id,u.id,'REQUESTED',r,'',r.id)
      await this.notify(m,await this.approvers(m,approverId,u.id),r,room,'Meeting room requested','',true)
      return r
    })
  }
  private async enriched(m:EntityManager,r:MeetingRoomReservation,u:AuthenticatedUser) {
    const room=await this.room(m,r.roomId), e=await m.findOneBy(Collaborator,{id:r.employeeId})
    const conflicts=await this.conflicts(m,r.roomId,r,r.id)
    const overlapping=[] as object[]
    for(const other of conflicts) overlapping.push(await this.visible(m,other,u)
      ? {id:other.id,title:other.title,startAt:other.startAt,endAt:other.endAt,startTime:other.startTime,endTime:other.endTime}
      : {startAt:other.startAt,endAt:other.endAt,startTime:other.startTime,endTime:other.endTime})
    let unavailableReason:string|null=null
    try { this.validForRoom(room,r) } catch(error) { unavailableReason=(error as Error).message }
    if ((await this.blocked(m,room.id,r)).length) unavailableReason='Interval is blocked for maintenance'
    const own=r.requesterUserId===u.id
    const canDecide=r.status==='PENDING' && await this.canDecide(m,r,u)
    return {...r,roomName:room.name,requesterName:e?.name || 'Employee',durationMinutes:(r.endAt.getTime()-r.startAt.getTime())/60000,
      canDecide,own,canCancel:u.role!==UserRole.Viewer && ['PENDING','APPROVED'].includes(r.status) && (u.role===UserRole.Admin || (own && (r.status==='PENDING' || r.startAt>new Date()))),
      canModify:u.role===UserRole.Admin && r.status==='APPROVED' && r.startAt>new Date(),conflicts:overlapping,unavailableReason}
  }
  async list(u:AuthenticatedUser, employeeId?:number) {
    const m=this.db.manager
    if(employeeId) {
      const e=await m.findOneBy(Collaborator,{id:employeeId})
      if(!e) throw new NotFoundException('Employee profile not found')
      const account=await uniqueEmailMatch(m.getRepository(User),e.email)
      if(u.role!==UserRole.Admin && emailKey(e.email)!==emailKey(u.email) && !(account && await this.team(m,e,u,account.id))) throw new ForbiddenException()
    }
    const rows=await m.find(MeetingRoomReservation,{...(employeeId ? {where:{employeeId}} : {}),order:{startAt:'DESC'}})
    const result=[] as object[]
    for(const r of rows) if(await this.visible(m,r,u)) result.push(await this.enriched(m,r,u))
    return result
  }
  async detail(id:number,u:AuthenticatedUser) {
    const m=this.db.manager,r=await this.reservation(m,id)
    if(!await this.visible(m,r,u)) throw new ForbiddenException('Meeting details are private')
    return this.enriched(m,r,u)
  }
  async decide(id:number, value:unknown, user:AuthenticatedUser, approved:boolean) {
    const comment=commentDto(value,!approved), observed=await this.reservation(this.db.manager,id)
    return this.write([observed.roomId],async m=>{
      const u=await this.actor(m,user),r=await this.reservation(m,id,true)
      if(r.roomId!==observed.roomId) throw new ConflictException('Reservation changed. Reload and try again.')
      if(r.status!=='PENDING') throw new ConflictException('Request is no longer pending')
      if(!await this.canDecide(m,r,u)) throw new ForbiddenException('Only an authorized approver may decide; self-approval is forbidden')
      const room=await this.room(m,r.roomId)
      if(approved) await this.ensureAvailable(m,room,r)
      r.status=approved?'APPROVED':'REJECTED';r.approverId=u.id;r.decisionComment=comment
      await m.save(r);await this.audit(m,room.id,u.id,r.status,r,comment,r.id);await this.closeNotifications(m,r.id)
      await this.notify(m,[r.requesterUserId],r,room,approved?'Meeting room request approved':'Meeting room request rejected',comment)
      return r
    })
  }
  async cancel(id:number,value:unknown,user:AuthenticatedUser) {
    const comment=commentDto(value,user.role===UserRole.Admin),observed=await this.reservation(this.db.manager,id)
    return this.write([observed.roomId],async m=>{
      const u=await this.actor(m,user),r=await this.reservation(m,id,true)
      if(r.roomId!==observed.roomId) throw new ConflictException('Reservation changed. Reload and try again.')
      if(u.role===UserRole.Viewer) throw new ForbiddenException('Viewer accounts are read-only')
      if(!['PENDING','APPROVED'].includes(r.status)) throw new ConflictException('Reservation is already closed')
      if(u.role!==UserRole.Admin && (r.requesterUserId!==u.id || (r.status==='APPROVED' && r.startAt<=new Date()))) throw new ForbiddenException('Owners can cancel pending requests or approved reservations before they start')
      if(u.role===UserRole.Admin && !comment) throw new BadRequestException('Admin cancellation requires an audit reason')
      const room=await this.room(m,r.roomId),wasApproved=r.status==='APPROVED',approverId=r.approverId
      r.status='CANCELLED';r.decisionComment=comment
      await m.save(r);await this.audit(m,room.id,u.id,'CANCELLED',r,comment,r.id);await this.closeNotifications(m,r.id)
      const recipients=[r.requesterUserId,...(wasApproved && approverId ? [approverId] : await this.approvers(m,approverId,r.requesterUserId))]
      await this.notify(m,recipients.filter(recipient=>recipient!==u.id),r,room,'Meeting room reservation cancelled',comment)
      return r
    })
  }
  async modify(id:number,value:unknown,user:AuthenticatedUser) {
    this.admin(user)
    const input=modificationDto(value),observed=await this.reservation(this.db.manager,id)
    return this.write([observed.roomId,input.roomId],async m=>{
      const u=await this.actor(m,user);this.admin(u)
      const r=await this.reservation(m,id,true),before={...r}
      if(r.roomId!==observed.roomId) throw new ConflictException('Reservation changed. Reload and try again.')
      if(r.status!=='APPROVED' || r.startAt<=new Date()) throw new ConflictException('Only future approved reservations can be modified')
      const room=await this.room(m,input.roomId)
      await this.ensureAvailable(m,room,input,r.id)
      const {comment,...changes}=input
      Object.assign(r,changes,{decisionComment:comment})
      await m.save(r);await this.audit(m,room.id,u.id,'MODIFIED',{before,after:r},comment,r.id)
      await this.notify(m,[r.requesterUserId],r,room,'Meeting room reservation modified',comment)
      return r
    })
  }
  async configure(id:string,value:unknown,user:AuthenticatedUser) {
    this.admin(user)
    const input=roomDto(value)
    return this.write([id],async m=>{
      const u=await this.actor(m,user);this.admin(u)
      const room=await this.room(m,id),before={...room}
      if(room.version!==input.version) throw new ConflictException('Room settings changed. Reload and try again.')
      const future=await m.getRepository(MeetingRoomReservation).createQueryBuilder('r').where('r."roomId"=:id AND r.status=:status AND r."endAt">:now',{id,status:'APPROVED',now:new Date()}).getMany()
      if(future.some(r=>!input.active || r.participants>input.capacity || minutes(r.startTime)<minutes(input.opensAt) || minutes(r.endTime,true)>minutes(input.closesAt,true))) throw new ConflictException('Cancel or reschedule affected approved meetings before restricting room settings')
      Object.assign(room,input,{version:room.version+1});await m.save(room)
      await this.audit(m,id,u.id,'ROOM_CONFIGURED',{before,after:room})
      return room
    })
  }
  async addBlock(roomId:string,value:unknown,user:AuthenticatedUser) {
    this.admin(user)
    const input=blockDto(value)
    if(input.startAt<=new Date()) throw new BadRequestException('Maintenance intervals must start in the future')
    return this.write([roomId],async m=>{
      const u=await this.actor(m,user);this.admin(u);await this.room(m,roomId)
      if((await this.conflicts(m,roomId,input)).length) throw new ConflictException('Cancel or reschedule overlapping approved meetings before blocking the interval')
      const b=await m.save(MeetingRoomBlockedInterval,m.create(MeetingRoomBlockedInterval,{...input,roomId,createdBy:u.id}))
      await this.audit(m,roomId,u.id,'BLOCK_CREATED',b,input.reason)
      return b
    })
  }
  async removeBlock(id:number,value:unknown,user:AuthenticatedUser) {
    this.admin(user)
    const reason=commentDto(value,true),observed=await this.db.manager.findOneBy(MeetingRoomBlockedInterval,{id})
    if(!observed) throw new NotFoundException()
    return this.write([observed.roomId],async m=>{
      const u=await this.actor(m,user);this.admin(u)
      const b=await m.findOneByOrFail(MeetingRoomBlockedInterval,{id})
      if(!b.active) throw new ConflictException('Block already removed')
      b.active=false;await m.save(b);await this.audit(m,b.roomId,u.id,'BLOCK_REMOVED',b,reason)
      return b
    })
  }
  async availability(roomId:string,value:unknown,u:AuthenticatedUser) {
    const date=validDate(value || meetingToday()),m=this.db.manager,room=await this.room(m,roomId)
    const rows=await m.find(MeetingRoomReservation,{where:{roomId,date,status:In(['PENDING','APPROVED'])},order:{startAt:'ASC'}})
    const blocks=await m.findBy(MeetingRoomBlockedInterval,{roomId,date,active:true})
    const approved=rows.filter(r=>r.status==='APPROVED'),pending=[] as object[],meetings=[] as object[]
    for(const r of rows) {
      if(await this.visible(m,r,u)) (r.status==='PENDING'?pending:meetings).push(await this.enriched(m,r,u))
      else if(r.status==='APPROVED') meetings.push({status:'APPROVED',startAt:r.startAt,endAt:r.endAt,startTime:r.startTime,endTime:r.endTime})
    }
    const slots=Array.from({length:(MEETING_WINDOW_END-MEETING_WINDOW_START)/30},(_,i)=>{
      const start=MEETING_WINDOW_START+i*30
      const startTime=clock(start),endTime=clock(start+30)
      try {
        const interval=period({date,startTime,endTime})
        const occupied=approved.some(r=>intersects(r,interval))
        const blocked=!room.active || start<minutes(room.opensAt) || start+30>minutes(room.closesAt,true) || blocks.some(b=>intersects(b,interval)) || interval.startAt<=new Date()
        return {startTime,endTime,status:occupied?'APPROVED':blocked?'BLOCKED':'AVAILABLE',pending:rows.some(r=>r.status==='PENDING' && intersects(r,interval) && pending.some((p:any)=>p.id===r.id))}
      } catch { return {startTime,endTime,status:'BLOCKED',pending:false} }
    })
    return {room,date,timeZone:'Africa/Casablanca',slots,approved:meetings,pending,
      blocks:blocks.map(b=>u.role===UserRole.Admin?b:{startTime:b.startTime,endTime:b.endTime,startAt:b.startAt,endAt:b.endAt})}
  }
  async analytics(dateValue:unknown,u:AuthenticatedUser) {
    this.admin(u)
    const date=validDate(dateValue || meetingToday()),m=this.db.manager,rooms=await m.find(MeetingRoom)
    const rows=await m.findBy(MeetingRoomReservation,{date})
    return {date,rooms:rooms.map(room=>({roomId:room.id,roomName:room.name,
      approved:rows.filter(r=>r.roomId===room.id && r.status==='APPROVED').length,
      pending:rows.filter(r=>r.roomId===room.id && r.status==='PENDING').length,
      bookedMinutes:rows.filter(r=>r.roomId===room.id && r.status==='APPROVED').reduce((sum,r)=>sum+(r.endAt.getTime()-r.startAt.getTime())/60000,0),
      openingMinutes:room.active?Math.max(0,Math.min(MEETING_WINDOW_END,minutes(room.closesAt,true))-Math.max(MEETING_WINDOW_START,minutes(room.opensAt))):0}))}
  }
  async history(roomId:string,u:AuthenticatedUser) {
    this.admin(u);await this.room(this.db.manager,roomId)
    return this.db.manager.find(MeetingReservationAudit,{where:{roomId},order:{createdAt:'DESC'}})
  }
}
