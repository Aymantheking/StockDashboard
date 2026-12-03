const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { Client } = require('pg')
require('reflect-metadata')
require('dotenv').config({ quiet: true })
const { DataSource } = require('typeorm')
const { WorkspaceService } = require('../dist/modules/office/workspace.service')
const { WorkspaceAssignment, WorkspaceChangeRequest, AssignmentAudit } = require('../dist/modules/office/workspace-assignment.entity')
const { Collaborator } = require('../dist/modules/collaborators/collaborator.entity')
const { User } = require('../dist/modules/users/user.entity')
const { Notification } = require('../dist/modules/notifications/notification.entity')
const { Part } = require('../dist/modules/parts/part.entity')
const { Reservation } = require('../dist/modules/reservations/reservation.entity')
const { AddWorkspaceAssignments1794355200000 } = require('../dist/database/migrations/1794355200000-AddWorkspaceAssignments')
const { AddOfficeWorkspaces1793577600000 } = require('../dist/database/migrations/1793577600000-AddOfficeWorkspaces')

test('workspace PostgreSQL permissions, workflows, equipment, migration and concurrency', {timeout: 120000}, async t => {
 const connection = {host:process.env.DB_HOST || 'localhost',port:Number(process.env.DB_PORT || 5432),user:process.env.DB_USERNAME || 'postgres',password:process.env.DB_PASSWORD || 'postgres',database:process.env.DB_DATABASE || 'stock_dashboard'}
 const database = `stock_workspace_test_${randomBytes(8).toString('hex')}`
 const control = new Client(connection); let source, created = false
 try {
  await control.connect(); await control.query(`CREATE DATABASE "${database}"`); created = true
  source = new DataSource({ type:'postgres',...connection,username:connection.user,database,entities:[__dirname+'/../dist/modules/**/*.entity.js'],synchronize:true })
  await source.initialize()
  // Recreate only the new tables in this disposable fixture to exercise the migration
  // against an existing baseline with existing employees and inventory.
  const m = source.manager
  const identity = async (name,role) => m.save(User,m.create(User,{name,email:`${name}@scalian.com`,passwordHash:'test',role,division:'Division 1',group:'Group 1',emailVerificationStatus:'Verified'}))
  const admin = await identity('office-admin','Admin'), manager = await identity('office-manager','Inventory Manager'), otherManager = await identity('other-manager','Inventory Manager')
  const user = await identity('office-member','Collaborator'), user2 = await identity('office-member2','Collaborator')
  const employee = async (account, managerId = null) => m.save(Collaborator,m.create(Collaborator,{name:account.name,email:account.email,role:'Engineer',division:'Division 1',group:'Group 1',responsibleManagerId:managerId}))
  const member = await employee(user,manager.id), member2 = await employee(user2,manager.id), managerEmployee = await employee(manager), adminEmployee = await employee(admin)
  await m.query('DROP TABLE IF EXISTS workspace_assignment_audit, workspace_change_requests, workspace_assignments')
  const runner = source.createQueryRunner()
  await new AddOfficeWorkspaces1793577600000().up(runner)
  await new AddWorkspaceAssignments1794355200000().up(runner)
  await runner.release()
  assert.equal(await m.count(Collaborator),4)
  const service = new WorkspaceService(source)
  const input = (employeeId,workspaceId,extra={}) => ({employeeId,workspaceId,mode:'FULL_ONSITE',startDate:'2026-11-09',endDate:null,...extra})
  const rejects = (fn,status) => assert.rejects(fn,e => e.getStatus?.() === status)
  await t.test('employee listing batches identities and preserves Manager scope', async () => {
   for (let index = 0; index < 8; index++) {
    const outsider = await identity(`outside-${index}`, 'Collaborator')
    await employee(outsider, otherManager.id)
   }
   const logQuery = source.logger.logQuery
   let queries = 0
   source.logger.logQuery = () => { queries++ }
   try {
    const visible = await service.employees(manager)
    assert.deepEqual(visible.map(row => row.id), [managerEmployee.id, member.id, member2.id])
    assert(queries <= 3, `Workspace employee listing issued ${queries} queries`)
   } finally {
    source.logger.logQuery = logQuery
   }
  })
  await t.test('Admin enables and assigns private offices, managers cannot self-assign or cross reporting lines', async () => {
   await rejects(service.assign(input(managerEmployee.id,'B.1'),admin),400)
   await m.query(`UPDATE office_workspaces SET assignable=true WHERE id='B.1'`)
   await service.assign(input(managerEmployee.id,'B.1'),admin)
   await rejects(service.assign(input(member.id,'B.1'),manager),403)
   const selfAssignment = await service.assign(input(managerEmployee.id,'WS-001'),manager)
   assert.equal(selfAssignment.employeeId, managerEmployee.id)
   await service.cancel(selfAssignment.id, manager)
   await rejects(service.assign(input(member.id,'WS-001'),otherManager),403)
   await rejects(service.assign(input(member.id,'WS-001'),user),403)
   await rejects(service.profile(member.id,user2),403)
   await rejects(service.reporting(member.id,otherManager.id,manager),403)
  })
  await t.test('Manager directly assigns team members and complementary hybrids share a desk', async () => {
   await service.assign(input(member.id,'WS-001',{mode:'HYBRID',referenceMonday:'2026-11-09',officeWeek:'A'}),manager)
   const partial = await service.availability('2026-11-12',manager,true)
   assert.equal(partial['WS-001'].occupiedDates.length,4)
   await service.assign(input(member2.id,'WS-001',{mode:'HYBRID',referenceMonday:'2026-11-09',officeWeek:'B'}),manager)
   await rejects(service.assign(input(adminEmployee.id,'WS-001'),admin),409)
   const availability = await service.availability('2026-11-09',user2)
   assert(availability['WS-001'].occupied)
   assert.equal(availability['WS-001'].occupants.length,0)
   assert.equal((await service.availability('2026-11-09',manager))['WS-001'].occupants.length,1)
   const partWeek=await service.availability('2026-11-12',manager,true)
   assert.equal(partWeek['WS-001'].periodDays,7)
   assert.equal(partWeek['WS-001'].occupiedDates.length,7)
   const ownDates=await service.availability('2026-11-09',user2)
   assert.deepEqual(ownDates['WS-001'].occupiedDates,['2026-11-09'])

  })
  await t.test('requests route correctly, rejection and cancellation preserve assignments; no self-approval', async () => {
   const r = await service.request({...input(member.id,'WS-002'),reason:'Near team'},user)
   assert.equal(r.approverId,manager.id)
   const managerRequests = await service.requests(manager)
   assert.equal(managerRequests.some(item => item.id === r.id && item.canApprove), true)
   assert.equal((await service.requests(otherManager)).some(item => item.id === r.id), false)
   assert.equal((await m.countBy(Notification,{recipientUserId:manager.id,targetId:r.id,isActionable:true})), 1)
   await rejects(service.decide(r.id,{status:'APPROVED'},user),403)
   await rejects(service.decide(r.id,{status:'APPROVED'},otherManager),403)
   await rejects(service.decide(r.id,{status:'REJECTED'},manager),400)
   await service.decide(r.id,{status:'REJECTED',decisionComment:'Keep team desk'},manager)
   assert.equal((await service.profile(member.id,user)).history.filter(a=>!a.cancelled).length,1)
   const mr = await service.request({...input(managerEmployee.id,'WS-003'),reason:'Move'},manager)
   assert.equal(mr.approverId,null)
   await rejects(service.decide(mr.id,{status:'APPROVED'},manager),403)
   await service.decide(mr.id,{status:'APPROVED'},admin)
   const cancel = await service.request({...input(member.id,'WS-004'),reason:'Move'},user)
   await service.decide(cancel.id,{status:'CANCELLED'},user)
   await rejects(service.decide(cancel.id,{status:'APPROVED'},manager),409)
   await service.reporting(member2.id,null,admin)
   const unassigned = await service.request({...input(member2.id,'WS-004'),reason:'Move'},user2)
   assert.equal(unassigned.approverId,null)
   await service.decide(unassigned.id,{status:'CANCELLED'},user2)
   await service.reporting(member2.id,manager.id,admin)
  })
  await t.test('pending requests do not reserve and simultaneous approvals allow exactly one winner', async () => {
   const r1 = await service.request({...input(member.id,'WS-005'),reason:'Move'},user)
   const r2 = await service.request({...input(member2.id,'WS-005'),reason:'Move'},user2)
   assert.equal((await service.availability('2026-11-09',admin))['WS-005'].occupied,false)
   const results = await Promise.allSettled([service.decide(r1.id,{status:'APPROVED'},manager),service.decide(r2.id,{status:'APPROVED'},manager)])
   assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
   assert.equal(results.find(r=>r.status==='rejected').reason.getStatus(),409)
   assert.equal(await m.countBy(WorkspaceAssignment,{workspaceId:'WS-005',cancelled:false}),1)
   const loser = await m.findOneBy(WorkspaceChangeRequest,{id:results[0].status==='rejected'?r1.id:r2.id})
   assert.equal(loser.status,'PENDING')
   const winner = results[0].status==='fulfilled'?r1:r2
   const decisionNotifications = await m.findBy(Notification,{targetPage:'Workspace Requests',targetId:winner.id,title:'Workspace request approved'})
   assert.equal(decisionNotifications.length,1)
   assert.equal(await m.countBy(Notification,{targetId:winner.id,isActionable:true}),0)
   await rejects(service.decide(winner.id,{status:'APPROVED'},manager),409)
  })
  await t.test('finite reassignment preserves future schedule, profile equipment comes from borrowed reservations', async () => {
   await service.assign(input(member.id,'WS-010'),admin)
   await service.assign(input(member.id,'WS-011',{startDate:'2026-11-16',endDate:'2026-11-22'}),admin)
   const active = (await m.findBy(WorkspaceAssignment,{employeeId:member.id,cancelled:false})).sort((a,b)=>a.startDate.localeCompare(b.startDate))
   assert.deepEqual(active.map(a=>[a.workspaceId,a.startDate,a.endDate]),[['WS-010','2026-11-09','2026-11-15'],['WS-011','2026-11-16','2026-11-22'],['WS-010','2026-11-23',null]])
   const part = await m.save(Part,m.create(Part,{name:'Laptop',category:'IT',location:'Office',status:'Available',reference:'TEST-PC'}))
   await m.save(Reservation,m.create(Reservation,{partId:part.id,collaboratorId:member.id,quantity:1,status:'Borrowed',expectedReturnDate:'2026-12-01'}))
   await m.save(Reservation,m.create(Reservation,{partId:part.id,collaboratorId:member.id,quantity:1,status:'Returned',expectedReturnDate:'2026-12-01'}))
   const profile = await service.profile(undefined,user)
   assert.equal(profile.equipment.length,1); assert.equal(profile.equipment[0].part.name,'Laptop'); assert.equal(profile.attendance.length,28)
   assert((await service.history(admin)).length>0)
   await rejects(service.history(manager),403)
  })
 } finally {
  if(source?.isInitialized) await source.destroy()
  if(created) { assert.match(database,/^stock_workspace_test_[a-f0-9]{16}$/); await control.query(`DROP DATABASE "${database}" WITH (FORCE)`) }
  await control.end()
 }
})
