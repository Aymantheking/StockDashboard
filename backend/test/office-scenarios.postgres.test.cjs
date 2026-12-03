// End-to-end acceptance demonstration. Only a uniquely named disposable database
// is migrated, seeded and dropped; the application database is never modified.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { Client } = require('pg')
require('reflect-metadata')
require('dotenv').config({ quiet: true })
const { DataSource } = require('typeorm')
const { NestFactory } = require('@nestjs/core')
const jwt = require('jsonwebtoken')
const { today, day, date } = require('../dist/modules/office/workspace-schedule')

test('Phase 2 delivery scenarios through authenticated NestJS APIs', { timeout: 120000 }, async t => {
  const connection = { host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USERNAME || 'postgres', password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_DATABASE || 'stock_dashboard', connectionTimeoutMillis: 3000 }
  const database = `stock_office_demo_${randomBytes(8).toString('hex')}`
  const control = new Client(connection)
  let created = false, app
  try {
    await control.connect(); await control.query(`CREATE DATABASE "${database}"`); created = true
    process.env.DB_DATABASE = database
    process.env.DB_SYNCHRONIZE = 'true'; process.env.NODE_ENV = 'test'; process.env.JWT_SECRET = randomBytes(32).toString('hex')
    const { AppModule } = require('../dist/app.module')
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false })
    app.setGlobalPrefix('api'); await app.listen(0, '127.0.0.1')
    const origin = await app.getUrl(), source = app.get(DataSource), m = source.manager
    const { User } = require('../dist/modules/users/user.entity')
    const { Collaborator } = require('../dist/modules/collaborators/collaborator.entity')
    const { Part } = require('../dist/modules/parts/part.entity')
    const { Reservation } = require('../dist/modules/reservations/reservation.entity')
    const { WorkspaceAssignment } = require('../dist/modules/office/workspace-assignment.entity')
    async function identity(name, role, title = role, managerId = null, division = 'Division 1') {
      const account = await m.save(User, m.create(User, { name, email:`${name.replaceAll(' ','-').toLowerCase()}@scalian.com`, passwordHash:'test-only', role, division, group:'Group 1', emailVerificationStatus:'Verified' }))
      const employee = await m.save(Collaborator, m.create(Collaborator, { name, email:account.email, role:title, division, group:'Group 1', responsibleManagerId:managerId }))
      return { ...account, employeeId:employee.id, token:jwt.sign({ id:account.id }, process.env.JWT_SECRET, { expiresIn:'5m' }) }
    }
    const admin = await identity('Demo Admin','Admin'), manager = await identity('Demo Manager','Inventory Manager')
    const a = await identity('Collaborator A','Collaborator','Engineer',manager.id)
    // Explicit reporting must work across divisions and exclude same-division outsiders.
    const b = await identity('Collaborator B','Collaborator','Engineer',manager.id,'Division 2')
    const outsider = await identity('Demo Outsider','Collaborator','Engineer')
    const otherManager = await identity('Demo Other Manager','Inventory Manager')
    const personnel = []
    for (const title of ['DG','HR','IT','Delivery Manager']) personnel.push(await identity(`Demo ${title}`,'Viewer',title))
    const currentDate = today(), monday = date(day(currentDate) - ((new Date(currentDate).getUTCDay()+6)%7))
    const full = (workspaceId, employeeId, extra = {}) => ({ workspaceId, employeeId, mode:'FULL_ONSITE', startDate:monday, endDate:null, ...extra })
    const hybrid = (officeWeek, employeeId) => ({ ...full('WS-012',employeeId), mode:'HYBRID', referenceMonday:monday, officeWeek })
    async function api(who, method, path, body, expected = method === 'POST' ? 201 : 200) {
      const response = await fetch(`${origin}/api${path}`, { method, headers:{ 'Content-Type':'application/json', ...(who ? { Authorization:`Bearer ${who.token}` } : {}) }, ...(body === undefined ? {} : { body:JSON.stringify(body) }) })
      const result = await response.json()
      assert.equal(response.status,expected,`${method} ${path}: ${JSON.stringify(result)}`)
      return result
    }
    async function enableOffice(id) {
      const layout = await api(admin,'GET','/office/layout')
      const workspace = layout.workspaces.find(w=>w.id===id)
      await api(admin,'PATCH',`/office/workspaces/${id}`,{ enabled:true, assignable:true, version:workspace.version })
    }
    await t.test('Scenario 1: Admin assigns B.3 to a Manager indefinitely', async () => {
      await enableOffice('B.3')
      const assignment = await api(admin,'POST','/office/assignments',full('B.3',manager.employeeId))
      assert.equal(assignment.endDate,null)
      const own = await api(manager,'GET','/office/profile')
      assert.equal(own.current.workspaceId,'B.3'); assert.equal(own.currentAttendance,'OFFICE')
    })
    await t.test('Scenario 2: Manager assigns WS-012 to A, starting in an office week', async () => {
      const before = await api(manager,'POST','/office/assignments/preview',hybrid('A',a.employeeId))
      assert.equal(before.days.length,28); assert(before.available); assert(before.days[0].office)
      await api(manager,'POST','/office/assignments',hybrid('A',a.employeeId))
      assert.equal((await api(a,'GET','/office/profile')).currentAttendance,'OFFICE')
    })
    await t.test('Scenario 3: Manager assigns B to WS-012 on the opposite week', async () => {
      const opposite = await api(manager,'POST','/office/assignments/preview',hybrid('B',b.employeeId))
      assert(opposite.available); assert.equal(opposite.days[0].office,false)
      await api(manager,'POST','/office/assignments',hybrid('B',b.employeeId))
      const profile = await api(b,'GET','/office/profile')
      assert.equal(profile.currentAttendance,'REMOTE')
      assert.equal(profile.nextOfficeWeek.nextAttendanceDate,date(day(monday)+7))
      const occupancy = await api(manager,'GET',`/office/availability?date=${monday}`)
      assert.equal(occupancy['WS-012'].occupants[0].employeeId,a.employeeId)
      const hidden = await api(outsider,'GET',`/office/availability?date=${monday}`)
      assert(hidden['WS-012'].occupied); assert.deepEqual(hidden['WS-012'].occupants,[])
    })
    await t.test('Scenario 4: A requests WS-013 and the responsible Manager approves', async () => {
      const {employeeId,...proposal} = full('WS-013',a.employeeId)
      const r = await api(a,'POST','/office/requests',{...proposal,reason:'Sit near my team'})
      assert.equal(r.approverId,manager.id)
      assert.equal((await api(a,'GET',`/office/availability?date=${monday}`))['WS-013'].occupied,false)
      const inbox = await api(manager,'GET','/notifications')
      assert(inbox.some(n=>n.targetId===r.id && n.isActionable && n.type==='WorkspaceChanged'))
      await api(a,'PATCH',`/office/requests/${r.id}`,{status:'APPROVED'},403)
      await api(otherManager,'PATCH',`/office/requests/${r.id}`,{status:'APPROVED'},403)
      await api(manager,'PATCH',`/office/requests/${r.id}`,{status:'APPROVED',decisionComment:'Approved for team proximity'})
      assert.equal((await api(a,'GET','/office/profile')).current.workspaceId,'WS-013')
      assert.equal((await api(manager,'GET',`/office/availability?date=${monday}`))['WS-013'].occupied,true)
      const decisions = (await api(a,'GET','/notifications')).filter(n=>n.targetId===r.id && n.title==='Workspace request approved')
      assert.equal(decisions.length,1)
    })
    await t.test('Scenario 5: Manager requests another office, Admin approves', async () => {
      await enableOffice('B.4')
      const {employeeId,...proposal} = full('B.4',manager.employeeId)
      const r = await api(manager,'POST','/office/requests',{...proposal,reason:'Change office'})
      assert.equal(r.approverId,null)
      await api(manager,'PATCH',`/office/requests/${r.id}`,{status:'APPROVED'},403)
      await api(admin,'PATCH',`/office/requests/${r.id}`,{status:'APPROVED'})
      const profile = await api(manager,'GET','/office/profile')
      assert.equal(profile.current.workspaceId,'B.4')
      assert(profile.history.some(a=>a.workspaceId==='B.3'))
      const adminInbox = await api(admin,'GET','/notifications')
      assert(adminInbox.some(n=>n.targetId===r.id && n.title==='Workspace change requested' && !n.isActionable))
    })
    await t.test('Scenario 6: all employee positions have workspace/equipment profiles without duplicate records', async () => {
      const count = await m.count(Collaborator)
      const equipment = []
      for (const name of ['Laptop','Monitor','Mouse','Headset']) {
        const part = await m.save(Part,m.create(Part,{name,category:'IT',location:'Office',status:'Available',reference:`DEMO-${name}`,totalQuantity:2,availableQuantity:1,borrowedQuantity:1,quantity:1}))
        equipment.push(part)
        await m.save(Reservation,m.create(Reservation,{partId:part.id,collaboratorId:a.employeeId,quantity:1,status:'Borrowed',expectedReturnDate:date(day(currentDate)+30)}))
      }
      const before = await m.find(Part,{order:{id:'ASC'}})
      const profile = await api(a,'GET','/office/profile')
      assert.deepEqual(profile.equipment.map(e=>e.part.name).sort(),['Headset','Laptop','Monitor','Mouse'])
      for (const person of [admin,manager,a,b,outsider,...personnel]) {
        const p = await api(admin,'GET',`/office/employees/${person.employeeId}/profile`)
        assert.equal(p.employee.id,person.employeeId); assert.equal(p.attendance.length,28)
      }
      for (const person of personnel) {
        const own = await api(person,'GET','/office/profile')
        assert.equal(own.current,null); assert.equal(own.currentAttendance,'UNASSIGNED'); assert.equal(own.nextOfficeWeek,null)
      }
      const team = await api(manager,'GET','/office/employees')
      assert(team.some(e=>e.id===b.employeeId && e.canAssign)); assert(!team.some(e=>e.id===outsider.employeeId))
      await api(manager,'GET',`/office/employees/${outsider.employeeId}/profile`,undefined,403)
      await api(admin,'POST','/office/assignments',full('WS-016',outsider.employeeId))
      assert.deepEqual(await m.find(Part,{order:{id:'ASC'}}),before)
      assert.equal(await m.count(Collaborator),count)
    })
    await t.test('Scenario 7: conflicts, blocked spaces, concurrent writes and unauthorized actions are rejected', async () => {
      await api(admin,'POST','/office/assignments',full('WS-012',outsider.employeeId),409)
      await api(manager,'POST','/office/assignments',full('WS-020',manager.employeeId),201)
      await api(a,'POST','/office/assignments',full('WS-020',a.employeeId),403)
      await api(manager,'POST','/office/assignments',full('B.4',a.employeeId),403)
      await api(manager,'POST','/office/assignments',full('WS-020',outsider.employeeId),403)
      const layout = await api(admin,'GET','/office/layout'), blocked = layout.workspaces.find(w=>w.id==='WS-021')
      await api(admin,'PATCH','/office/workspaces/WS-021',{enabled:false,assignable:true,version:blocked.version})
      await api(admin,'POST','/office/assignments',full('WS-021',outsider.employeeId),400)
      await api(null,'GET','/office/assignments',undefined,401)
      const responses = await Promise.all([a,b].map(person => fetch(`${origin}/api/office/assignments`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${admin.token}`},body:JSON.stringify(full('WS-022',person.employeeId))})))
      assert.deepEqual(responses.map(r=>r.status).sort(),[201,409])
      for(const response of responses) await response.json()
      assert.equal(await m.countBy(WorkspaceAssignment,{workspaceId:'WS-022',cancelled:false}),1)
    })
    await t.test('preview checks indefinite future conflicts beyond the visible four weeks', async () => {
      const future = date(day(currentDate)+400)
      await api(admin,'POST','/office/assignments',full('WS-023',personnel[0].employeeId,{startDate:future}))
      const preview = await api(admin,'POST','/office/assignments/preview',full('WS-023',outsider.employeeId))
      assert.equal(preview.available,false); assert.equal(preview.firstConflictDate,future)
      assert(preview.days.every(d=>d.available))
    })
    await t.test('DTO validation rejects malformed dates, mass-assignment fields and forged request identity', async () => {
      await api(admin,'POST','/office/assignments',[],400)
      await api(admin,'POST','/office/assignments',{...full('WS-024',a.employeeId),createdBy:manager.id},400)
      await api(admin,'POST','/office/assignments',{...full('WS-024',a.employeeId),endDate:0},400)
      await api(a,'POST','/office/requests',{...full('WS-024',b.employeeId),reason:'Forged identity'},403)
      await api(admin,'PATCH',`/office/employees/${a.employeeId}/manager`,{},400)
      const r = await api(outsider,'POST','/office/requests',{workspaceId:'WS-024',mode:'FULL_ONSITE',startDate:currentDate,reason:'No configured manager'})
      assert.equal(r.approverId,null)
      await api(admin,'PATCH',`/office/requests/${r.id}`,{status:'REJECTED',decisionComment:{reason:'invalid'}},400)
      await api(admin,'PATCH',`/office/requests/${r.id}`,{status:'REJECTED',decisionComment:'No capacity'})
      assert.equal((await api(outsider,'GET','/office/requests')).find(x=>x.id===r.id).status,'REJECTED')
    })
  } finally {
    if(app) await app.close()
    if(created) { assert.match(database,/^stock_office_demo_[a-f0-9]{16}$/); await control.query(`DROP DATABASE "${database}" WITH (FORCE)`) }
    await control.end()
  }
})
