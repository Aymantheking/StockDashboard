// All schema changes and fixtures in this suite are confined to a disposable DB.
const { test }=require('node:test')
const assert=require('node:assert/strict')
const { randomBytes }=require('node:crypto')
const { Client }=require('pg')
require('reflect-metadata')
require('dotenv').config({quiet:true})
const { DataSource }=require('typeorm')
const { NestFactory }=require('@nestjs/core')
const jwt=require('jsonwebtoken')
const { meetingToday,localInstant }=require('../dist/modules/meeting-rooms/meeting-time')

test('Phase 3 authenticated PostgreSQL scenarios, permissions, privacy and concurrency',{timeout:120000},async t=>{
 const connection={host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard',connectionTimeoutMillis:3000}
 const database=`stock_meeting_test_${randomBytes(8).toString('hex')}`,control=new Client(connection)
 let app,created=false
 try{
  await control.connect();await control.query(`CREATE DATABASE "${database}"`);created=true
  process.env.DB_DATABASE=database;process.env.DB_SYNCHRONIZE='true';process.env.NODE_ENV='test';process.env.JWT_SECRET=randomBytes(32).toString('hex')
  const { AppModule }=require('../dist/app.module')
  app=await NestFactory.create(AppModule,{logger:false,abortOnError:false});app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1')
  const origin=await app.getUrl(),source=app.get(DataSource),m=source.manager
  const { User }=require('../dist/modules/users/user.entity')
  const { Collaborator }=require('../dist/modules/collaborators/collaborator.entity')
  const { Notification }=require('../dist/modules/notifications/notification.entity')
  const { MeetingRoomReservation,MeetingReservationAudit }=require('../dist/modules/meeting-rooms/meeting-room.entity')
  async function identity(name,role,managerId=null,division='Division 1'){
   const account=await m.save(User,m.create(User,{name,email:`${name}@scalian.com`,passwordHash:'test',role,division,group:'Group 1',emailVerificationStatus:'Verified'}))
   const employee=await m.save(Collaborator,m.create(Collaborator,{name,email:account.email,role:'Engineer',division,group:'Group 1',responsibleManagerId:managerId}))
   return{...account,employeeId:employee.id,token:jwt.sign({id:account.id},process.env.JWT_SECRET,{expiresIn:'5m'})}
  }
  const admin=await identity('meeting-admin','Admin'),manager=await identity('meeting-manager','Inventory Manager'),otherManager=await identity('other-meeting-manager','Inventory Manager')
  const viewer=await identity('meeting-viewer','Viewer')
  const a=await identity('meeting-a','Collaborator',manager.id),b=await identity('meeting-b','Collaborator',manager.id,'Division 2'),outside=await identity('meeting-outside','Collaborator')
  const shift=(value,n)=>new Date(Date.parse(value)+n*86400000).toISOString().slice(0,10)
  const tomorrow=shift(meetingToday(),1)
  const draft=(roomId,startTime,endTime,extra={})=>({roomId,date:tomorrow,startTime,endTime,title:'Confidential strategy meeting',description:'Private meeting purpose',participants:4,...extra})
  async function api(who,method,path,body,expected=method==='POST'?201:200){
   const response=await fetch(`${origin}/api${path}`,{method,headers:{'Content-Type':'application/json',...(who?{Authorization:`Bearer ${who.token}`}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})})
   const data=await response.json();assert.equal(response.status,expected,`${method} ${path}: ${JSON.stringify(data)}`);return data
  }
  const create=(who,body,expected=201)=>api(who,'POST','/office/meeting-room-requests',body,expected)
  const decide=(who,id,action,comment='',expected=201)=>api(who,'POST',`/office/meeting-room-requests/${id}/${action}`,{comment},expected)
  let first,overlap,backToBack,managerRequest,maintenanceBlock
  await t.test('room catalog reuses three map IDs and capacities, with active opening-hour configuration',async()=>{
   const rooms=await api(a,'GET','/office/meeting-rooms')
   assert.deepEqual(rooms.map(r=>[r.id,r.capacity]),[['MR1',14],['S.R2',4],['S.R3',4]])
   assert(rooms.every(r=>r.opensAt==='08:00'&&r.closesAt==='18:00'&&r.position.id===r.id))
   await api(null,'GET','/office/meeting-rooms',undefined,401)
   await create(viewer,draft('S.R2','09:00','10:00'),403)
   await api(manager,'PATCH','/office/meeting-rooms/S.R2',{},403)
  })
  await t.test('Scenario 1: Collaborator requests S.R2 tomorrow 10-11 and responsible Manager approves',async()=>{
   first=await create(a,draft('S.R2','10:00','11:00'))
   assert.equal(first.status,'PENDING');assert.equal(first.approverId,manager.id)
   const before=await api(a,'GET',`/office/meeting-rooms/S.R2/availability?date=${tomorrow}`)
   assert.equal(before.slots.find(s=>s.startTime==='10:00').status,'AVAILABLE');assert(before.slots.find(s=>s.startTime==='10:00').pending)
   const unrelated=await api(outside,'GET',`/office/meeting-rooms/S.R2/availability?date=${tomorrow}`)
   assert.equal(unrelated.pending.length,0);assert(!unrelated.slots.some(s=>s.pending))
   await decide(a,first.id,'approve','',403)
   await decide(otherManager,first.id,'approve','',403)
   await decide(manager,first.id,'approve','Approved team meeting')
   assert.equal((await api(a,'GET',`/office/meeting-room-requests/${first.id}`)).status,'APPROVED')
  })
  await t.test('Scenario 2: 10:30-11:30 remains pending when approval conflicts',async()=>{
   overlap=await create(b,draft('S.R2','10:30','11:30',{title:'Competing request'}))
   await decide(manager,overlap.id,'approve','',409)
   const current=await api(b,'GET',`/office/meeting-room-requests/${overlap.id}`)
   assert.equal(current.status,'PENDING');assert.equal(current.conflicts.length,1)
   assert.equal(current.conflicts[0].title,undefined)
   assert.equal(await m.countBy(Notification,{targetId:overlap.id,title:'Meeting room request approved'}),0)
  })
  await t.test('Scenario 3: back-to-back S.R2 reservation 11-12 succeeds',async()=>{
   backToBack=await create(b,draft('S.R2','11:00','12:00'))
   await decide(manager,backToBack.id,'approve')
   const calendar=await api(manager,'GET',`/office/meeting-rooms/S.R2/availability?date=${tomorrow}`)
   assert.equal(calendar.approved.length,2);assert.equal(calendar.slots.filter(s=>s.status==='APPROVED').length,4)
  })
  await t.test('Scenario 4: Manager request for Meeting Room 1 routes to Admin',async()=>{
   managerRequest=await create(manager,draft('MR1','10:00','12:00',{participants:14}))
   assert.equal(managerRequest.approverId,null)
   await decide(manager,managerRequest.id,'approve','',403)
   await decide(admin,managerRequest.id,'approve','Executive review approved')
  })
  await t.test('batched meeting list and calendar keep query counts bounded and redact unrelated bookings',async()=>{
   const logQuery=m.connection.logger.logQuery
   let queries=0
   m.connection.logger.logQuery=()=>{queries++}
   try {
    const list=await api(manager,'GET','/office/meeting-room-requests')
    assert(list.some(row=>row.id===first.id))
    assert(queries<=9,`Meeting list issued ${queries} queries`)
    queries=0
    const calendar=await api(outside,'GET',`/office/meeting-rooms/S.R2/availability?date=${tomorrow}`)
    assert.equal(calendar.approved.length,2)
    assert(calendar.approved.every(row=>row.title===undefined))
    assert.equal(calendar.pending.length,0)
    assert(queries<=10,`Meeting calendar issued ${queries} queries`)
   } finally {
    m.connection.logger.logQuery=logQuery
   }
  })
  await t.test('Scenario 5: rejection preserves history and sends exactly one decision notification',async()=>{
   await decide(manager,overlap.id,'reject','',400)
   await decide(manager,overlap.id,'reject','Please choose a free interval')
   const notifications=await api(b,'GET','/notifications')
   const rejected=notifications.filter(n=>n.targetId===overlap.id&&n.title==='Meeting room request rejected')
   assert.equal(rejected.length,1);assert(rejected[0].message.includes('S.R2'));assert(rejected[0].message.includes(tomorrow));assert(rejected[0].message.includes('10:30'))
   assert(rejected[0].message.includes('Please choose a free interval'))
   await decide(manager,overlap.id,'reject','Again',409)
   assert.equal(await m.countBy(Notification,{targetId:overlap.id,title:'Meeting room request rejected'}),1)
  })
  await t.test('Scenario 6: Admin maintenance block prevents creation and approval in S.R3',async()=>{
   const pending=await create(a,draft('S.R3','10:00','11:00'))
   maintenanceBlock=await api(admin,'POST','/office/meeting-rooms/S.R3/blocks',{date:tomorrow,startTime:'10:00',endTime:'12:00',reason:'Maintenance'})
   await create(b,draft('S.R3','10:30','11:30'),409)
   await decide(manager,pending.id,'approve','',409)
   const calendar=await api(a,'GET',`/office/meeting-rooms/S.R3/availability?date=${tomorrow}`)
   assert.equal(calendar.slots.find(s=>s.startTime==='10:00').status,'BLOCKED')
   assert.equal(calendar.slots.find(s=>s.startTime==='12:00').status,'AVAILABLE')
   assert.equal(calendar.blocks[0].reason,undefined)
   await api(a,'POST',`/office/meeting-room-blocks/${maintenanceBlock.id}/cancel`,{comment:'not allowed'},403)
   await api(admin,'POST',`/office/meeting-room-blocks/${maintenanceBlock.id}/cancel`,{comment:'Maintenance complete'})
   await decide(manager,pending.id,'approve')
   // An approved meeting cannot be hidden underneath a new maintenance interval.
   await api(admin,'POST','/office/meeting-rooms/S.R3/blocks',{date:tomorrow,startTime:'10:30',endTime:'11:30',reason:'Would overlap'},409)
  })
  await t.test('privacy: only owner, current responsible Manager and Admin see confidential details',async()=>{
   const publicCalendar=await api(outside,'GET',`/office/meeting-rooms/S.R2/availability?date=${tomorrow}`)
   const encoded=JSON.stringify(publicCalendar)
   assert(!encoded.includes('Confidential strategy'));assert(!encoded.includes('Private meeting purpose'));assert(!encoded.includes(a.name))
   assert.equal(publicCalendar.approved[0].title,undefined)
   await api(outside,'GET',`/office/meeting-room-requests/${first.id}`,undefined,403)
   assert.equal((await api(outside,'GET','/office/meeting-room-requests')).length,0)
   assert((await api(manager,'GET','/office/meeting-room-requests')).some(r=>r.employeeId===b.employeeId))
   await api(manager,'GET',`/office/employees/${outside.employeeId}/meeting-reservations`,undefined,403)
   await api(admin,'PATCH',`/office/employees/${a.employeeId}/manager`,{managerId:otherManager.id})
   await api(manager,'GET',`/office/meeting-room-requests/${first.id}`,undefined,403)
   await api(admin,'PATCH',`/office/employees/${a.employeeId}/manager`,{managerId:manager.id})
  })
  await t.test('multiple pending requests race safely: one approval and one conflict',async()=>{
   const p1=await create(a,draft('MR1','14:00','15:00'))
   const p2=await create(b,draft('MR1','14:00','15:00'))
   const pendingCalendar=await api(manager,'GET',`/office/meeting-rooms/MR1/availability?date=${tomorrow}`)
   assert.equal(pendingCalendar.pending.length,2)
   const responses=await Promise.all([p1,p2].map(r=>fetch(`${origin}/api/office/meeting-room-requests/${r.id}/approve`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${manager.token}`},body:'{}'})))
   assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);for(const r of responses)await r.json()
   const rows=await m.findBy(MeetingRoomReservation,{id:require('typeorm').In([p1.id,p2.id])})
   assert.equal(rows.filter(r=>r.status==='APPROVED').length,1);assert.equal(rows.filter(r=>r.status==='PENDING').length,1)
  })
  await t.test('maintenance creation and approval serialize on the same room lock',async()=>{
   const request=await create(a,draft('S.R3','13:00','14:00'))
   const responses=await Promise.all([
    fetch(`${origin}/api/office/meeting-room-requests/${request.id}/approve`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${manager.token}`},body:'{}'}),
    fetch(`${origin}/api/office/meeting-rooms/S.R3/blocks`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${admin.token}`},body:JSON.stringify({date:tomorrow,startTime:'13:00',endTime:'14:00',reason:'Concurrent maintenance'})}),
   ])
   assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);for(const r of responses)await r.json()
   const calendar=await api(admin,'GET',`/office/meeting-rooms/S.R3/availability?date=${tomorrow}`)
   const approved=calendar.approved.some(r=>r.startTime==='13:00')
   const blocked=calendar.blocks.some(b=>b.startTime==='13:00')
   assert.notEqual(approved,blocked)
  })
  await t.test('capacity, past, increment, opening hour and role validation is enforced by backend',async()=>{
   await create(a,draft('S.R2','09:00','10:00',{participants:5}),400)
   await create(a,draft('MR1','09:00','10:00',{participants:15}),400)
   await create(a,draft('S.R2','10:15','11:00'),400)
   await create(a,draft('S.R2','11:00','10:00'),400)
   await create(a,draft('S.R2','07:30','08:00'),400)
   await create(a,draft('S.R2','10:00','11:00',{date:shift(meetingToday(),-1)}),400)
   await create(a,{...draft('S.R2','09:00','10:00'),employeeId:b.employeeId},400)
   await api(a,'POST','/office/meeting-rooms/S.R3/blocks',{date:tomorrow,startTime:'14:00',endTime:'15:00',reason:'No'},403)
   const request=await create(outside,draft('S.R2','15:00','16:00'))
   assert.equal(request.approverId,null)
   await decide(manager,request.id,'approve','',403)
   await decide(admin,request.id,'approve')
  })
  await t.test('room restrictions and approved modifications are versioned, audited and notified',async()=>{
   const rooms=await api(admin,'GET','/office/meeting-rooms'),room=rooms.find(r=>r.id==='MR1')
   const config={name:room.name,capacity:room.capacity,description:'Board room',active:false,opensAt:'08:00',closesAt:'18:00',features:['Display'],version:room.version}
   await api(admin,'PATCH','/office/meeting-rooms/MR1',config,409)
   await api(admin,'PATCH','/office/meeting-rooms/MR1',{...config,active:true,closesAt:'11:00'},409)
   const changed=await api(admin,'PATCH','/office/meeting-rooms/MR1',{...config,active:true})
   assert.equal(changed.version,room.version+1)
   await api(admin,'PATCH','/office/meeting-rooms/MR1',{...config,active:true},409)
   await api(manager,'PATCH',`/office/meeting-room-requests/${managerRequest.id}`,{...draft('MR1','12:00','13:00'),comment:'Move'},403)
   await api(admin,'PATCH',`/office/meeting-room-requests/${managerRequest.id}`,{...draft('MR1','12:00','13:00'),comment:''},400)
   await api(admin,'PATCH',`/office/meeting-room-requests/${managerRequest.id}`,{...draft('MR1','12:00','13:00'),comment:'Schedule change requested'})
   const notifications=await api(manager,'GET','/notifications')
   assert.equal(notifications.filter(n=>n.targetId===managerRequest.id&&n.title==='Meeting room reservation modified').length,1)
   assert((await api(admin,'GET','/office/meeting-rooms/MR1/history')).some(a=>a.action==='MODIFIED'))
   await api(manager,'GET','/office/meeting-rooms/MR1/history',undefined,403)
  })
  await t.test('owners cancel pending/approved meetings before start; Admin cancellations require an audit reason',async()=>{
   const pending=await create(a,draft('S.R2','16:00','17:00'))
   await decide(b,pending.id,'cancel','',403)
   await decide(a,pending.id,'cancel')
   await decide(a,pending.id,'cancel','',409)
   await decide(admin,first.id,'cancel','',400)
   await decide(admin,first.id,'cancel','Room change required')
   const messages=await api(a,'GET','/notifications')
   assert.equal(messages.filter(n=>n.targetId===first.id&&n.title==='Meeting room reservation cancelled').length,1)
   await decide(b,backToBack.id,'cancel')
   // Simulate an already-started approved reservation only in this test database.
   const past=await create(a,draft('S.R2','13:00','14:00'))
   await decide(manager,past.id,'approve')
   await m.update(MeetingRoomReservation,past.id,{startAt:new Date(Date.now()-3600000),endAt:new Date(Date.now()+3600000)})
   await decide(a,past.id,'cancel','',403)
   assert((await m.findBy(MeetingReservationAudit,{reservationId:first.id})).some(a=>a.action==='CANCELLED'&&a.reason==='Room change required'))
  })
  await t.test('all rooms expose exactly 28 slots and narrower opening hours remain authoritative',async()=>{
   for(const id of ['MR1','S.R2','S.R3']){
    const calendar=await api(admin,'GET',`/office/meeting-rooms/${id}/availability?date=${tomorrow}`)
    assert.equal(calendar.slots.length,28)
    assert.equal(calendar.slots[0].startTime,'06:00');assert.equal(calendar.slots[0].endTime,'06:30')
    assert.equal(calendar.slots.at(-1).startTime,'19:30');assert.equal(calendar.slots.at(-1).endTime,'20:00')
    assert.equal(calendar.slots[0].status,'BLOCKED')
   }
   const {MeetingRoom}=require('../dist/modules/meeting-rooms/meeting-room.entity')
   // Simulate a previously configured wider window without changing real data.
   await m.update(MeetingRoom,'S.R3',{opensAt:'04:00',closesAt:'22:00'})
   await create(a,draft('S.R3','05:30','06:30'),400)
   await create(a,draft('S.R3','19:30','20:30'),400)
   const room=(await api(admin,'GET','/office/meeting-rooms')).find(r=>r.id==='S.R3')
   await api(admin,'PATCH','/office/meeting-rooms/S.R3',{name:room.name,capacity:4,active:true,opensAt:'06:00',closesAt:'20:00',description:'',features:[],version:room.version})
   for(const [start,end] of [['06:00','06:30'],['19:30','20:00']]){
    const r=await create(a,draft('S.R3',start,end))
    await decide(manager,r.id,'approve')
   }
  })
  await t.test('historical out-of-window reservations remain readable, while old pending proposals cannot bypass approval checks',async()=>{
   const yesterday=shift(meetingToday(),-1)
   const legacy=await m.save(MeetingRoomReservation,m.create(MeetingRoomReservation,{roomId:'S.R3',employeeId:a.employeeId,requesterUserId:a.id,approverId:manager.id,title:'Historical early meeting',description:'Retained history',participants:2,date:yesterday,startTime:'05:00',endTime:'05:30',startAt:localInstant(yesterday,'05:00'),endAt:localInstant(yesterday,'05:30'),status:'APPROVED'}))
   const row=await api(admin,'GET',`/office/meeting-room-requests/${legacy.id}`)
   assert.equal(row.startTime,'05:00');assert.equal(row.status,'APPROVED')
   const pending=await m.save(MeetingRoomReservation,m.create(MeetingRoomReservation,{...legacy,id:undefined,date:tomorrow,startAt:localInstant(tomorrow,'05:00'),endAt:localInstant(tomorrow,'05:30'),status:'PENDING'}))
   await decide(manager,pending.id,'approve','',400)
   assert.equal((await m.findOneBy(MeetingRoomReservation,{id:pending.id})).status,'PENDING')
   assert.equal((await m.findOneBy(MeetingRoomReservation,{id:legacy.id})).title,'Historical early meeting')
  })
  await t.test('room blocking is persistent; employee integration and office analytics are scoped',async()=>{
   const rooms=await api(admin,'GET','/office/meeting-rooms'),room=rooms.find(r=>r.id==='S.R2')
   const futureApproved=await m.findBy(MeetingRoomReservation,{roomId:'S.R2',status:'APPROVED'})
   for(const r of futureApproved)await decide(admin,r.id,'cancel','End test room usage')
   const config={name:room.name,capacity:room.capacity,description:room.description,active:false,opensAt:room.opensAt,closesAt:room.closesAt,features:room.features,version:room.version}
   await api(admin,'PATCH','/office/meeting-rooms/S.R2',config)
   await create(a,draft('S.R2','09:00','10:00'),409)
   const employee=await api(a,'GET',`/office/employees/${a.employeeId}/meeting-reservations`)
   assert(employee.some(r=>r.id===first.id&&r.status==='CANCELLED'))
   const analytics=await api(admin,'GET',`/office/meeting-room-analytics?date=${tomorrow}`)
   assert.equal(analytics.rooms.length,3);assert(analytics.rooms.some(r=>r.roomId==='MR1'&&r.bookedMinutes>=60))
   await api(manager,'GET',`/office/meeting-room-analytics?date=${tomorrow}`,undefined,403)
   assert.equal((await api(admin,'GET','/office/meeting-rooms')).length,3)
   assert.equal((await m.query("SELECT * FROM migrations WHERE name = 'AddMeetingRooms1794873600000'")).length,1)
   assert(localInstant(tomorrow,'10:00') instanceof Date)
  })
 }finally{
  if(app)await app.close()
  if(created){assert.match(database,/^stock_meeting_test_[a-f0-9]{16}$/);await control.query(`DROP DATABASE "${database}" WITH (FORCE)`)}
  await control.end()
 }
})
