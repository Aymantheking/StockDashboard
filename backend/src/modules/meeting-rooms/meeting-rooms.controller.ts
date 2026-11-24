import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common'
import { Roles } from '../../common/roles.decorator'
import { RolesGuard } from '../../common/roles.guard'
import { AuthenticatedRequest } from '../../common/authenticated-request'
import { JwtAuthGuard } from '../auth/jwt-auth.guard'
import { UserRole } from '../users/user.entity'
import { MeetingRoomsService } from './meeting-rooms.service'

@Controller('office')
@UseGuards(JwtAuthGuard,RolesGuard)
export class MeetingRoomsController {
  constructor(private readonly meetings:MeetingRoomsService) {}
  @Get('meeting-rooms') rooms() { return this.meetings.rooms() }
  @Get('meeting-rooms/:id/availability') availability(@Param('id') id:string,@Query('date') date:string,@Req() req:AuthenticatedRequest) { return this.meetings.availability(id,date,req.user) }
  @Roles(UserRole.Admin)
  @Patch('meeting-rooms/:id') configure(@Param('id') id:string,@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.configure(id,body,req.user) }
  @Roles(UserRole.Admin)
  @Post('meeting-rooms/:id/blocks') block(@Param('id') id:string,@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.addBlock(id,body,req.user) }
  @Roles(UserRole.Admin)
  @Post('meeting-room-blocks/:id/cancel') unblock(@Param('id',ParseIntPipe) id:number,@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.removeBlock(id,body,req.user) }
  @Get('meeting-room-requests') list(@Req() req:AuthenticatedRequest) { return this.meetings.list(req.user) }
  @Roles(UserRole.Admin, UserRole.InventoryManager, UserRole.Collaborator)
  @Post('meeting-room-requests') create(@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.create(body,req.user) }
  @Get('meeting-room-requests/:id') detail(@Param('id',ParseIntPipe) id:number,@Req() req:AuthenticatedRequest) { return this.meetings.detail(id,req.user) }
  @Post('meeting-room-requests/:id/approve') approve(@Param('id',ParseIntPipe) id:number,@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.decide(id,body,req.user,true) }
  @Post('meeting-room-requests/:id/reject') reject(@Param('id',ParseIntPipe) id:number,@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.decide(id,body,req.user,false) }
  @Roles(UserRole.Admin, UserRole.InventoryManager, UserRole.Collaborator)
  @Post('meeting-room-requests/:id/cancel') cancel(@Param('id',ParseIntPipe) id:number,@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.cancel(id,body,req.user) }
  @Roles(UserRole.Admin)
  @Patch('meeting-room-requests/:id') modify(@Param('id',ParseIntPipe) id:number,@Body() body:unknown,@Req() req:AuthenticatedRequest) { return this.meetings.modify(id,body,req.user) }
  @Get('employees/:id/meeting-reservations') employee(@Param('id',ParseIntPipe) id:number,@Req() req:AuthenticatedRequest) { return this.meetings.list(req.user,id) }
  @Roles(UserRole.Admin)
  @Get('meeting-room-analytics') analytics(@Query('date') date:string,@Req() req:AuthenticatedRequest) { return this.meetings.analytics(date,req.user) }
  @Roles(UserRole.Admin)
  @Get('meeting-rooms/:id/history') history(@Param('id') id:string,@Req() req:AuthenticatedRequest) { return this.meetings.history(id,req.user) }
}
