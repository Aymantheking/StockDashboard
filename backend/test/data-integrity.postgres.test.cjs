const {test}=require('node:test'),assert=require('node:assert/strict'),{randomBytes}=require('node:crypto'),{Client}=require('pg')
require('reflect-metadata');require('dotenv').config({quiet:true})
const {DataSource}=require('typeorm')
const {User}=require('../dist/modules/users/user.entity'),{Collaborator}=require('../dist/modules/collaborators/collaborator.entity'),{Part}=require('../dist/modules/parts/part.entity'),{Reservation}=require('../dist/modules/reservations/reservation.entity')
const {ReservationsService}=require('../dist/modules/reservations/reservations.service')
const migrations=['1793000000000-InitializeLegacySchema','1793404800000-AddPartDivision','1793577600000-AddOfficeWorkspaces','1794355200000-AddWorkspaceAssignments','1794873600000-AddMeetingRooms','1795000000000-RepairWorkspaceIntegrity'].map(file=>Object.values(require('../dist/database/migrations/'+file))[0])

test('data integrity: migration compatibility, stock conservation, rollback and concurrent writers',{timeout:120000},async t=>{
 const cfg={host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),username:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres'},database='stock_integrity_'+randomBytes(8).toString('hex'),control=new Client({...cfg,user:cfg.username,database:process.env.DB_DATABASE||'stock_dashboard'})
 let source,created=false
 try{
 await control.connect();await control.query(`CREATE DATABASE "${database}"`);created=true
 source=new DataSource({type:'postgres',...cfg,database,entities:[__dirname+'/../dist/modules/**/*.entity.js'],migrations:[...migrations,require('../dist/database/migrations/1795100000000-UniqueNormalizedUserEmail').UniqueNormalizedUserEmail1795100000000],synchronize:false});await source.initialize();await source.runMigrations()
 const m=source.manager,r=entity=>m.getRepository(entity)
 const admin=await m.save(User,m.create(User,{name:'Integrity Admin',email:'integrity@example.test',passwordHash:'isolated-fixture',role:'Admin',division:'Admin',group:'Group 1',emailVerificationStatus:'Verified'}))
 const person=await m.save(Collaborator,m.create(Collaborator,{name:'Integrity Employee',email:'employee@example.test',division:'Division 1',group:'Group 1',role:'Engineer'}))
 const stock=async(quantity=10)=>m.save(Part,m.create(Part,{name:'Integrity Stock',category:'Tools',reference:randomBytes(5).toString('hex'),totalQuantity:quantity,availableQuantity:quantity,reservedQuantity:0,borrowedQuantity:0,damagedQuantity:0,quantity,location:'Office',status:'Available'}))
 const {PartRequest}=require('../dist/modules/requests/part-request.entity'),{Purchase}=require('../dist/modules/purchases/purchase.entity'),{MissingItemRequest}=require('../dist/modules/missing-item-requests/missing-item-request.entity'),{RatingHistory}=require('../dist/modules/collaborators/rating-history.entity'),{Notification}=require('../dist/modules/notifications/notification.entity')
 const {NotificationsService}=require('../dist/modules/notifications/notifications.service'),{SettingsService}=require('../dist/modules/settings/settings.service'),{AppSetting}=require('../dist/modules/settings/app-setting.entity')
 const notifications=new NotificationsService(r(Notification),r(User),r(PartRequest),r(MissingItemRequest),r(Purchase)),settings=new SettingsService(r(AppSetting))
 const {RequestsService}=require('../dist/modules/requests/requests.service'),{PurchasesService}=require('../dist/modules/purchases/purchases.service'),{MissingItemRequestsService}=require('../dist/modules/missing-item-requests/missing-item-requests.service')
 const requests=new RequestsService(r(PartRequest),r(Part),r(Collaborator),r(RatingHistory),notifications,settings),purchases=new PurchasesService(r(Purchase),r(Part),r(User),notifications,r(MissingItemRequest)),missing=new MissingItemRequestsService(r(MissingItemRequest),r(Collaborator),r(Purchase),notifications,r(Part))
 const request=part=>requests.create({collaboratorId:person.id,partId:part.id,quantity:3,requestType:'Borrow',reason:'Integrity test',startDate:'2099-01-01',dueDate:'2099-12-01'},admin)
 const persisted=part=>r(Part).findOneByOrFail({id:part.id})
 const conserve=async(part,total)=>{const p=await persisted(part);assert.equal(p.totalQuantity,total);assert.equal(p.totalQuantity,p.availableQuantity+p.reservedQuantity+p.borrowedQuantity+p.damagedQuantity);assert([p.availableQuantity,p.reservedQuantity,p.borrowedQuantity,p.damagedQuantity].every(n=>n>=0));assert.equal(p.quantity,p.availableQuantity);return p}
 async function compete(operations){
  const gate=source.createQueryRunner();await gate.connect();await gate.startTransaction();await gate.query('SELECT pg_advisory_xact_lock(73424,2)')
  const pending=operations.map(operation=>operation()),settled=Promise.allSettled(pending)
  try{let waiting=0;for(let i=0;i<100;i++){const rows=await m.query(`SELECT count(*)::int AS n FROM pg_locks WHERE locktype='advisory' AND classid=73424 AND objid=2 AND NOT granted AND database=(SELECT oid FROM pg_database WHERE datname=current_database())`);waiting=rows[0].n;if(waiting>=operations.length)break;await new Promise(r=>setTimeout(r,10))}assert(waiting>=operations.length,'Operations must overlap in independent transactions');await gate.commitTransaction();return await settled}finally{if(gate.isTransactionActive)await gate.rollbackTransaction();await gate.release()}
 }
 async function failDuring(table,action,operation){
  assert(['parts','reservations','part_requests','purchases','notifications','collaborator_rating_history'].includes(table));assert(['INSERT','UPDATE','DELETE'].includes(action))
  await m.query(`CREATE OR REPLACE FUNCTION integrity_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'isolated injected failure'; END $$`)
  await m.query(`CREATE TRIGGER integrity_failure BEFORE ${action} ON ${table} FOR EACH ROW EXECUTE FUNCTION integrity_fail()`)
  try{await assert.rejects(operation,/isolated injected failure/)}finally{await m.query(`DROP TRIGGER integrity_failure ON ${table}`);await m.query('DROP FUNCTION integrity_fail()')}
 }
 const service=new ReservationsService(r(Reservation),r(Part),r(Collaborator))
 const input=(part,quantity=3,status='Reserved')=>({collaboratorId:person.id,partId:part.id,quantity,status,expectedReturnDate:'2099-12-01'})
 await t.test('both inventory services serialize new normalized employee creation before mutable reads',async()=>{
  const actor=await m.save(User,m.create(User,{name:'Concurrent profile fixture',email:randomBytes(8).toString('hex')+'@example.test',passwordHash:'fixture-only',role:'Collaborator',division:'Division 1',group:'Group 2',emailVerificationStatus:'Verified'}))
  const outcomes=await compete([()=>requests.findMyRequests(actor),()=>missing.findMyRequests({...actor,email:' '+actor.email.toUpperCase()+' '})])
  assert(outcomes.every(result=>result.status==='fulfilled'))
  const profiles=await r(Collaborator).findBy({email:actor.email});assert.equal(profiles.length,1);assert.equal(profiles[0].division,'Division 1');assert.equal(profiles[0].group,'Group 2');assert.equal(profiles[0].role,'Collaborator')
 })
 await t.test('downstream notification failure rolls back newly created inventory profiles in both services',async()=>{
  for(const kind of ['part','missing']){
   const actor=await m.save(User,m.create(User,{name:'Profile rollback fixture',email:randomBytes(8).toString('hex')+'@example.test',passwordHash:'fixture-only',role:'Collaborator',division:'Division 1',group:'Group 1',emailVerificationStatus:'Verified'})),part=await stock()
   assert.equal(await r(Collaborator).countBy({email:actor.email}),0)
   const partCount=await r(PartRequest).count(),missingCount=await r(MissingItemRequest).count()
   await failDuring('notifications','INSERT',()=>kind==='part'?requests.create({partId:part.id,quantity:1,requestType:'Borrow',reason:'Rollback',startDate:'2099-01-01',dueDate:'2099-12-01'},actor):missing.create({itemName:'Rollback missing',category:'Tools',quantityNeeded:1,reason:'Rollback',neededDate:'2099-01-01'},actor))
   assert.equal(await r(Collaborator).countBy({email:actor.email}),0);assert.equal(await r(PartRequest).count(),partCount);assert.equal(await r(MissingItemRequest).count(),missingCount);assert.equal((await persisted(part)).availableQuantity,10)
  }
 })
 await t.test('omitted and explicit-null workspace notification sections persist and serialize identically',async()=>{
  const {notificationEntities}=require('../dist/modules/notifications/notification-input'),input={title:'Section fixture',message:'Exact UTF-8 \u00b7 \u2013 message',type:'WorkspaceChanged',targetPage:'Workspace Requests',targetId:1,isActionable:false}
  const omitted=await r(Notification).save(r(Notification).create({...input,recipientUserId:admin.id}))
  const [explicit]=await r(Notification).save(notificationEntities(r(Notification),[admin.id],input))
  const a=await r(Notification).findOneByOrFail({id:omitted.id}),b=await r(Notification).findOneByOrFail({id:explicit.id})
  const view=value=>{const {id,createdAt,updatedAt,...payload}=value;return JSON.parse(JSON.stringify(payload))}
  assert.equal(a.targetSection,null);assert.equal(b.targetSection,null);assert.deepEqual(view(a),view(b));assert.equal(a.message,input.message)
  // The exposed list/summary paths use persisted entities; callers never return the unsaved builder.
  const listed=await notifications.findAll(admin);assert.deepEqual(view(listed.find(n=>n.id===omitted.id)),view(listed.find(n=>n.id===explicit.id)))
 })
 await t.test('same-part reservation 3 to 2 restores available 7 to 8',async()=>{const part=await stock(),reservation=await service.create(input(part),admin);assert.equal((await r(Part).findOneByOrFail({id:part.id})).availableQuantity,7);await service.update(reservation.id,{quantity:2},admin);const actual=await r(Part).findOneByOrFail({id:part.id});assert.equal(actual.availableQuantity,8);assert.equal(actual.reservedQuantity,2)})

 await t.test('fresh migrations initialize every legacy and Office table; repeat migration startup is a no-op',async()=>{
  assert.equal(await source.showMigrations(),false);assert.deepEqual(await source.runMigrations(),[])
  const runner=source.createQueryRunner();try{for(const name of ['users','parts','purchases','workspace_assignments','workspace_change_requests','workspace_assignment_audit','meeting_rooms'])assert(await runner.hasTable(name))}finally{await runner.release()}
  assert.equal((await m.query('SELECT count(*)::int AS n FROM office_workspaces'))[0].n,87)
 })
 await t.test('workspace valid onsite/hybrid histories survive old-metadata drift, forward repair, sync and restart',async()=>{
  const onsite=(await m.query(`INSERT INTO workspace_assignments ("employeeId","workspaceId",mode,"startDate","createdBy") VALUES ($1,'WS-001','FULL_ONSITE','2099-01-01',$2) RETURNING *`,[person.id,admin.id]))[0]
  await m.query(`INSERT INTO workspace_assignments ("employeeId","workspaceId",mode,"startDate","referenceMonday","officeWeek","createdBy") VALUES ($1,'WS-002','HYBRID','2099-01-05','2099-01-05','A',$2)`,[person.id,admin.id])
  await m.query(`INSERT INTO workspace_assignment_audit ("assignmentId","actorId",action,snapshot) VALUES ($1,$2,'created',$3)`,[onsite.id,admin.id,JSON.stringify({fixture:true})])
  const before=await m.query('SELECT * FROM workspace_assignments ORDER BY id'),audit=await m.query('SELECT * FROM workspace_assignment_audit ORDER BY id')
  const protections=async()=>Number((await m.query(`SELECT count(*)::int AS n FROM pg_constraint WHERE conrelid='workspace_assignments'::regclass AND contype IN ('f','c')`))[0].n)
  assert(await protections()>=6)
  // Reproduce former synchronizable scalar-only workspace metadata in this fixture.
  const tables=source.entityMetadatas.filter(e=>['office_workspaces','workspace_assignments','workspace_change_requests','workspace_assignment_audit'].includes(e.tableName))
  for(const meta of tables)meta.synchronize=true
  try{await source.synchronize()}finally{for(const meta of tables)meta.synchronize=false}
  assert.equal(await protections(),0,'Old metadata synchronization removes the migration-defined protections')
  await source.transaction(async manager=>{await new (migrations.at(-1))().up(manager.queryRunner)})
  assert(await protections()>=6)
  assert.deepEqual(await m.query('SELECT * FROM workspace_assignments ORDER BY id'),before)
  assert.deepEqual(await m.query('SELECT * FROM workspace_assignment_audit ORDER BY id'),audit)
  await source.synchronize();assert(await protections()>=6,'Protected entities must survive explicit development sync')
  const plan=await source.driver.createSchemaBuilder().log();assert(!plan.upQueries.some(q=>/workspace_assignments|workspace_change_requests|workspace_assignment_audit/.test(q.query)))
  await source.transaction(async manager=>{await new (migrations.at(-1))().up(manager.queryRunner)})
  assert.deepEqual(await source.runMigrations(),[])
  // Existing-install upgrade: the newly added baseline is a no-op on legacy tables.
  const usersBefore=await r(User).find();await source.transaction(async manager=>{await new migrations[0]().up(manager.queryRunner)});assert.deepEqual(await r(User).find(),usersBefore)
  await source.destroy();await source.initialize();assert.deepEqual(await source.runMigrations(),[]);assert(await protections()>=6)
 })
 await t.test('workspace migration rejects invalid references and schedule values without altering history',async()=>{
  const values=[['employeeId',2147483000],['workspaceId','MISSING'],['createdBy',2147483000],['mode','INVALID'],['endDate','2098-01-01'],['referenceMonday','2099-01-05'],['officeWeek','A']]
  for(const [field,value] of values){const data={employeeId:person.id,workspaceId:'WS-003',createdBy:admin.id,mode:'FULL_ONSITE',startDate:'2099-01-01',[field]:value};const keys=Object.keys(data);await assert.rejects(m.query(`INSERT INTO workspace_assignments (${keys.map(k=>`"${k}"`).join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')})`,Object.values(data)),error=>['23503','23514'].includes(error.code))}
  for(const [referenceMonday,officeWeek] of [['2099-01-06','A'],['2099-01-05','C'],['2099-01-05',null],[null,'A']])await assert.rejects(m.query(`INSERT INTO workspace_assignments ("employeeId","workspaceId",mode,"startDate","referenceMonday","officeWeek","createdBy") VALUES ($1,'WS-003','HYBRID','2099-01-01',$2,$3,$4)`,[person.id,referenceMonday,officeWeek,admin.id]))
  assert.equal((await m.query('SELECT count(*)::int AS n FROM workspace_assignments'))[0].n,2)
 })
 await t.test('repair refuses incompatible history and rolls back earlier DDL instead of deleting rows',async()=>{
  const bad='isolated invalid schedule',runner=source.createQueryRunner();await runner.connect()
  try{
   // Build only this disposable fixture into the catalog observed on the real installation.
   const constraints=await runner.query(`SELECT conname FROM pg_constraint WHERE conrelid='workspace_assignments'::regclass AND contype='c'`)
   for(const row of constraints)await runner.query(`ALTER TABLE workspace_assignments DROP CONSTRAINT "${row.conname}"`)
   const row=(await runner.query(`INSERT INTO workspace_assignments ("employeeId","workspaceId",mode,"startDate","createdBy") VALUES ($1,'WS-003',$2,'2099-01-01',$3) RETURNING id`,[person.id,bad,admin.id]))[0]
   await assert.rejects(source.transaction(async manager=>new (migrations.at(-1))().up(manager.queryRunner)),error=>error.code==='23514')
   assert.equal((await runner.query('SELECT mode FROM workspace_assignments WHERE id=$1',[row.id]))[0].mode,bad)
   // Fixture-only cleanup restores compatibility before continuing tests.
   await runner.query('DELETE FROM workspace_assignments WHERE id=$1',[row.id]);await source.transaction(async manager=>new (migrations.at(-1))().up(manager.queryRunner))
  }finally{await runner.release()}
 })
 await t.test('reservation increases, decreases, status changes and full returns conserve stock',async()=>{
  const p=await stock(),v=await service.create(input(p),admin)
  await service.update(v.id,{quantity:5},admin);assert.equal((await conserve(p,10)).availableQuantity,5)
  await service.update(v.id,{quantity:2},admin);assert.equal((await conserve(p,10)).availableQuantity,8)
  await service.markBorrowed(v.id,admin);assert.equal((await conserve(p,10)).borrowedQuantity,2)
  await service.markBorrowed(v.id,admin);assert.equal((await conserve(p,10)).borrowedQuantity,2)
  await service.returnReservation(v.id,admin);assert.equal((await conserve(p,10)).availableQuantity,10)
  await assert.rejects(service.returnReservation(v.id,admin));await assert.rejects(service.markBorrowed(v.id,admin));await assert.rejects(service.update(v.id,{status:'Borrowed'},admin))
  await service.remove(v.id,admin);assert.equal((await conserve(p,10)).availableQuantity,10)
 })
 await t.test('changing reserved parts releases exactly the old hold and consumes the new hold',async()=>{const a=await stock(),b=await stock(),v=await service.create(input(a),admin);await service.update(v.id,{partId:b.id,quantity:4},admin);assert.equal((await conserve(a,10)).availableQuantity,10);assert.equal((await conserve(b,10)).availableQuantity,6);await service.remove(v.id,admin);await assert.rejects(service.remove(v.id,admin));assert.equal((await conserve(b,10)).availableQuantity,10)})
 await t.test('insufficient stock on a second part rolls back the first release',async()=>{const a=await stock(),b=await stock(1),v=await service.create(input(a),admin);const before=await persisted(a);await assert.rejects(service.update(v.id,{partId:b.id,quantity:2},admin));assert.deepEqual(await persisted(a),before);assert.equal((await r(Reservation).findOneByOrFail({id:v.id})).partId,a.id);await conserve(b,1)})
 await t.test('reservation save failure rolls back consumed stock',async()=>{const a=await stock(),before=await persisted(a);await failDuring('reservations','INSERT',()=>service.create(input(a),admin));assert.deepEqual(await persisted(a),before)})
 await t.test('multi-part update failure after stock mutations restores both parts and history',async()=>{const a=await stock(),b=await stock(),v=await service.create(input(a),admin),beforeA=await persisted(a),beforeB=await persisted(b);await failDuring('reservations','UPDATE',()=>service.update(v.id,{partId:b.id},admin));assert.deepEqual(await persisted(a),beforeA);assert.deepEqual(await persisted(b),beforeB);assert.equal((await r(Reservation).findOneByOrFail({id:v.id})).partId,a.id)})
 await t.test('two concurrent reservations competing for stock allow one winner',async()=>{const a=await stock(5),results=await compete([()=>service.create(input(a),admin),()=>service.create(input(a),admin)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);const p=await conserve(a,5);assert.equal(p.availableQuantity,2);assert.equal(p.reservedQuantity,3)})
 await t.test('concurrent updates on one reservation preserve the last committed hold',async()=>{const a=await stock(),v=await service.create(input(a),admin);const results=await compete([()=>service.update(v.id,{quantity:2},admin),()=>service.update(v.id,{quantity:4},admin)]);assert(results.every(r=>r.status==='fulfilled'));const latest=await r(Reservation).findOneByOrFail({id:v.id}),p=await conserve(a,10);assert.equal(p.reservedQuantity,latest.quantity);assert.equal(p.availableQuantity,10-latest.quantity)})
 await t.test('concurrent cancellation and borrowing cannot duplicate or orphan a hold',async()=>{const a=await stock(),v=await service.create(input(a),admin);await compete([()=>service.remove(v.id,admin),()=>service.markBorrowed(v.id,admin)]);assert.equal(await r(Reservation).countBy({id:v.id}),0);const p=await conserve(a,10);assert.equal(p.availableQuantity,10);assert.equal(p.borrowedQuantity,0);assert.equal(p.reservedQuantity,0)})
 await t.test('concurrent legacy returns release stock once',async()=>{const a=await stock(),v=await service.create(input(a,3,'Borrowed'),admin),results=await compete([()=>service.returnReservation(v.id,admin),()=>service.returnReservation(v.id,admin)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await conserve(a,10)).availableQuantity,10)})
 await t.test('opposite multi-part changes complete without deadlock and preserve stock',async()=>{const a=await stock(),b=await stock(),x=await service.create(input(a,2),admin),y=await service.create(input(b,3),admin);const results=await compete([()=>service.update(x.id,{partId:b.id},admin),()=>service.update(y.id,{partId:a.id},admin)]);assert(results.every(r=>r.status==='fulfilled'));assert.equal((await conserve(a,10)).reservedQuantity,3);assert.equal((await conserve(b,10)).reservedQuantity,2)})
 await t.test('concurrent approvals cannot oversubscribe; repeated approval has no side effects',async()=>{const a=await stock(5),x=await request(a),y=await request(a),results=await compete([()=>requests.approve(x.id,'',admin),()=>requests.approve(y.id,'',admin)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);const winner=results.find(r=>r.status==='fulfilled').value;const before=await persisted(a);await assert.rejects(requests.approve(winner.id,'',admin));assert.deepEqual(await persisted(a),before);assert.equal((await conserve(a,5)).borrowedQuantity,3)})
 await t.test('request status failure after stock save rolls back quantities',async()=>{const a=await stock(),v=await request(a),before=await persisted(a);await failDuring('part_requests','UPDATE',()=>requests.approve(v.id,'',admin));assert.deepEqual(await persisted(a),before);assert.equal((await r(PartRequest).findOneByOrFail({id:v.id})).status,'Pending')})
 await t.test('notification failure rolls back approval and stock and resolves no actionable notification',async()=>{await m.save(User,m.create(User,{name:'Recipient',email:person.email,passwordHash:'fixture-only',role:'Collaborator',division:'Division 1',group:'Group 1',emailVerificationStatus:'Verified'}));const a=await stock(),v=await request(a),before=await persisted(a),notice=await r(Notification).findOneByOrFail({targetId:v.id,targetSection:'PartRequests'});await failDuring('notifications','INSERT',()=>requests.approve(v.id,'',admin));assert.deepEqual(await persisted(a),before);assert.equal((await r(PartRequest).findOneByOrFail({id:v.id})).status,'Pending');assert.equal((await r(Notification).findOneByOrFail({id:notice.id})).isActionable,true)})
 await t.test('partial-good/damaged declaration requires the full held quantity and preserves rating rules',async()=>{const a=await stock(),v=await request(a);await requests.approve(v.id,'',admin);await assert.rejects(requests.declareReturn(v.id,{goodQuantity:1,damagedQuantity:0},admin));await requests.declareReturn(v.id,{goodQuantity:2,damagedQuantity:1,comment:'One damaged'},admin);const confirmed=await requests.confirmReturn(v.id,{confirmedGoodQuantity:2,confirmedDamagedQuantity:1,managerComment:'Verified damage'},admin);assert.equal(confirmed.status,'Damaged');const p=await conserve(a,10);assert.equal(p.availableQuantity,9);assert.equal(p.damagedQuantity,1);assert.equal(p.borrowedQuantity,0);assert.equal(await r(RatingHistory).countBy({requestId:v.id}),1);await assert.rejects(requests.confirmReturn(v.id,{confirmedGoodQuantity:3,confirmedDamagedQuantity:0},admin));assert.equal(await r(RatingHistory).countBy({requestId:v.id}),1)})
 await t.test('rating failure after return stock update rolls back all writes',async()=>{const a=await stock(),v=await request(a);await requests.approve(v.id,'',admin);await requests.declareReturn(v.id,{goodQuantity:2,damagedQuantity:1,comment:'Damage'},admin);const before=await persisted(a),rating=(await r(Collaborator).findOneByOrFail({id:person.id})).rating;await failDuring('collaborator_rating_history','INSERT',()=>requests.confirmReturn(v.id,{confirmedGoodQuantity:2,confirmedDamagedQuantity:1,managerComment:'Damage'},admin));assert.deepEqual(await persisted(a),before);assert.equal((await r(Collaborator).findOneByOrFail({id:person.id})).rating,rating);assert.equal((await r(PartRequest).findOneByOrFail({id:v.id})).status,'Return Pending')})
 await t.test('concurrent request returns restore stock exactly once',async()=>{const a=await stock(),v=await request(a);await requests.approve(v.id,'',admin);const results=await compete([()=>requests.returnRequest(v.id,'',admin),()=>requests.returnRequest(v.id,'',admin)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await conserve(a,10)).availableQuantity,10)})
 await t.test('mark damaged consumes the held bucket once and cannot be repeated',async()=>{const a=await stock(),v=await request(a);await requests.approve(v.id,'',admin);await requests.markDamaged(v.id,'Damage',admin);await assert.rejects(requests.markDamaged(v.id,'Damage',admin));const p=await conserve(a,10);assert.equal(p.damagedQuantity,3);assert.equal(p.borrowedQuantity,0);assert.equal(await r(RatingHistory).countBy({requestId:v.id}),1)})
 await t.test('returned-only history never releases stock on deletion and invalid statuses cannot consume stock',async()=>{const a=await stock(),v=await service.create(input(a,3,'Returned'),admin);await service.remove(v.id,admin);assert.equal((await conserve(a,10)).availableQuantity,10);await assert.rejects(service.create(input(a,3,'Pending'),admin));await assert.rejects(service.create(input(a,11),admin));assert.equal((await conserve(a,10)).availableQuantity,10)})
 await t.test('inconsistent pre-existing held stock is rejected without clamping or repairing it',async()=>{const a=await stock(),v=await service.create(input(a),admin);await r(Part).update(a.id,{reservedQuantity:0});const before=await persisted(a);await assert.rejects(service.returnReservation(v.id,admin));await assert.rejects(service.markBorrowed(v.id,admin));assert.deepEqual(await persisted(a),before)})
 await t.test('notification failure after a damaged return rolls back stock, rating and history',async()=>{const a=await stock(),v=await request(a);await requests.approve(v.id,'',admin);await requests.declareReturn(v.id,{goodQuantity:2,damagedQuantity:1,comment:'Damage'},admin);const before=await persisted(a),rating=(await r(Collaborator).findOneByOrFail({id:person.id})).rating;await failDuring('notifications','INSERT',()=>requests.confirmReturn(v.id,{confirmedGoodQuantity:2,confirmedDamagedQuantity:1,managerComment:'Verified'},admin));assert.deepEqual(await persisted(a),before);assert.equal((await r(Collaborator).findOneByOrFail({id:person.id})).rating,rating);assert.equal(await r(RatingHistory).countBy({requestId:v.id}),0);assert.equal((await r(PartRequest).findOneByOrFail({id:v.id})).status,'Return Pending')})
 const purchase=async(part)=>m.save(Purchase,m.create(Purchase,{itemName:part.name,category:part.category,reference:part.reference,quantity:3,reason:'Integrity receipt',priority:'Medium',status:'In Transit',requestedById:admin.id,sourcePartId:part.id,division:'Division 1',supplierName:'Test Supplier',supplierContact:'Fixture Contact',unitPrice:2,totalPrice:6,expectedArrivalDate:'2099-01-01'}))
 await t.test('concurrent receipt credits stock once and rejects repeated receiving',async()=>{const a=await stock(),v=await purchase(a),results=await compete([()=>purchases.receive(v.id,{},admin),()=>purchases.receive(v.id,{},admin)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal((await conserve(a,13)).availableQuantity,13);await assert.rejects(purchases.receive(v.id,{},admin));assert.equal((await r(Purchase).findOneByOrFail({id:v.id})).status,'Received')})
 await t.test('purchase status failure after stock update rolls back the receipt',async()=>{const a=await stock(),v=await purchase(a),before=await persisted(a);await m.query(`CREATE OR REPLACE FUNCTION integrity_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.status='Received' THEN RAISE EXCEPTION 'isolated injected failure'; END IF; RETURN NEW; END $$`);await m.query('CREATE TRIGGER integrity_failure BEFORE UPDATE ON purchases FOR EACH ROW EXECUTE FUNCTION integrity_fail()');try{await assert.rejects(purchases.receive(v.id,{},admin),/isolated injected failure/)}finally{await m.query('DROP TRIGGER integrity_failure ON purchases');await m.query('DROP FUNCTION integrity_fail()')}assert.deepEqual(await persisted(a),before);assert.equal((await r(Purchase).findOneByOrFail({id:v.id})).status,'In Transit')})
 await t.test('concurrent receipts matching a new reference create one inventory row',async()=>{const p={name:'New receipt fixture',category:'Tools',reference:randomBytes(8).toString('hex')},a=await purchase(p),b=await purchase(p);const results=await compete([()=>purchases.receive(a.id,{},admin),()=>purchases.receive(b.id,{},admin)]);assert(results.every(r=>r.status==='fulfilled'));const parts=await r(Part).findBy({reference:p.reference});assert.equal(parts.length,1);await conserve(parts[0],6)})
 await t.test('distinct concurrent receipts into existing stock conserve both increments',async()=>{const a=await stock(),x=await purchase(a),y=await purchase(a);const results=await compete([()=>purchases.receive(x.id,{},admin),()=>purchases.receive(y.id,{},admin)]);assert(results.every(r=>r.status==='fulfilled'));assert.equal((await conserve(a,16)).availableQuantity,16)})
 await t.test('receiving notification failure rolls back both new inventory and purchase status',async()=>{const p={name:'Rollback receipt',category:'Tools',reference:randomBytes(8).toString('hex')},v=await purchase(p);await failDuring('notifications','INSERT',()=>purchases.receive(v.id,{},admin));assert.equal(await r(Part).countBy({reference:p.reference}),0);assert.equal((await r(Purchase).findOneByOrFail({id:v.id})).status,'In Transit')})
 await t.test('a pending reminder rolls back its notification when the timestamp write fails', async () => {
  const part = await stock()
  const pending = await purchase(part)
  await r(Purchase).update(pending.id, {
   status: 'Pending',
   createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
   lastReminderAt: null,
  })
  const target = { recipientUserId: admin.id, targetId: pending.id, type: 'PurchaseReminder' }
  await failDuring('purchases', 'UPDATE', () => notifications.getSummary(admin))
  assert.equal(await r(Notification).countBy(target), 0)
  assert.equal((await r(Purchase).findOneByOrFail({ id: pending.id })).lastReminderAt, null)

  await notifications.getSummary(admin)
  const notice = await r(Notification).findOneByOrFail(target)
  assert.equal(notice.targetSection, 'PurchaseRequests')
  assert.equal(notice.isActionable, true)
  assert((await r(Purchase).findOneByOrFail({ id: pending.id })).lastReminderAt instanceof Date)
  await notifications.getSummary(admin)
  assert.equal(await r(Notification).countBy(target), 1)
 })
 await t.test('concurrent Admin summaries send one reminder for the same pending purchase', async () => {
  const pending = await purchase(await stock())
  await r(Purchase).update(pending.id, {
   status: 'Pending',
   createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
   lastReminderAt: null,
  })
  const target = { recipientUserId: admin.id, targetId: pending.id, type: 'PurchaseReminder' }
  const results = await compete([() => notifications.getSummary(admin), () => notifications.getSummary(admin)])
  for (const result of results) {
   assert.equal(result.status, 'fulfilled')
   assert.equal(result.value.items.filter(item => item.type === 'PurchaseReminder' && item.targetId === pending.id).length, 1)
  }
  assert.equal(await r(Notification).countBy(target), 1)
  const persisted = await r(Purchase).findOneByOrFail({ id: pending.id })
  assert.equal(persisted.status, 'Pending')
  assert(persisted.lastReminderAt instanceof Date)
 })
 await t.test('missing-item approval and purchase creation are atomic and non-duplicating',async()=>{const u={...admin,division:'Division 1'},v=await missing.create({itemName:'Missing fixture',category:'Tools',quantityNeeded:2,reason:'Integrity missing',neededDate:'2099-01-01'},u);const results=await compete([()=>missing.approve(v.id,'',admin),()=>missing.approve(v.id,'',admin)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(await r(Purchase).countBy({sourceMissingItemRequestId:v.id}),1)})
 await t.test('missing-item approval rolls back when purchase creation fails',async()=>{const v=await missing.create({itemName:'Missing rollback fixture',category:'Tools',quantityNeeded:2,reason:'Integrity',neededDate:'2099-01-01'},admin);await failDuring('purchases','INSERT',()=>missing.approve(v.id,'',admin));assert.equal((await r(MissingItemRequest).findOneByOrFail({id:v.id})).status,'Pending');assert.equal(await r(Purchase).countBy({sourceMissingItemRequestId:v.id}),0)})
 await t.test('partial legacy schemas fail safely instead of guessing missing application tables',async()=>{const q=source.createQueryRunner();await q.connect();await q.startTransaction();try{await q.query('ALTER TABLE suppliers RENAME TO integrity_temporarily_missing_suppliers');await assert.rejects(new migrations[0]().up(q),/Incomplete legacy schema/)}finally{await q.rollbackTransaction();await q.release()}})
 await t.test('earlier baseline executes safely when all later migrations are already recorded',async()=>{
  const preserved=['parts','users','collaborators','reservations','purchases','workspace_assignments'],before={};for(const table of preserved)before[table]=await m.query(`SELECT * FROM ${table} ORDER BY id`)
  await m.query('DELETE FROM migrations WHERE name=$1',['InitializeLegacySchema1793000000000'])
  assert.equal(await source.showMigrations(),true)
  const executed=await source.runMigrations();assert.equal(executed.length,1);assert.equal(executed[0].name,'InitializeLegacySchema1793000000000')
  for(const table of preserved)assert.deepEqual(await m.query(`SELECT * FROM ${table} ORDER BY id`),before[table])
  assert.deepEqual(await source.runMigrations(),[])
 })
 await t.test('complete table names cannot conceal incompatible columns, defaults, enums or constraints',async()=>{
  const alterations=[`ALTER TABLE parts RENAME COLUMN "availableQuantity" TO hidden_available`, `ALTER TABLE parts ALTER COLUMN "availableQuantity" TYPE bigint`, `ALTER TABLE parts ALTER COLUMN "availableQuantity" SET DEFAULT 99`, `ALTER TABLE users ALTER COLUMN email DROP NOT NULL`, `ALTER TABLE reservations DROP CONSTRAINT "FK_540ee98496d1d3e05f0aaa0258f"`, `ALTER TABLE users DROP CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3"`, `ALTER TABLE parts DROP CONSTRAINT "CHK_parts_assigned_division"`, `ALTER TABLE users ALTER COLUMN role TYPE text USING role::text`, `ALTER TABLE reservations DROP CONSTRAINT "FK_540ee98496d1d3e05f0aaa0258f"; ALTER TABLE reservations ADD CONSTRAINT integrity_unvalidated_fk FOREIGN KEY ("partId") REFERENCES parts(id) NOT VALID`]
  for(const sql of alterations){const q=source.createQueryRunner();await q.connect();await q.startTransaction();try{await q.query(sql);await assert.rejects(new migrations[0]().up(q),/Incompatible legacy schema/)}finally{await q.rollbackTransaction();await q.release()}}
 })
 await t.test('legacy uniqueness accepts reordered columns but rejects partial or different keys',async()=>{
  const q=source.createQueryRunner();await q.connect();await q.startTransaction()
  try{
   await q.query('DROP INDEX "IDX_d4ccb96c7fb0c8d9b69a8ab24a"')
   await q.query('CREATE UNIQUE INDEX integrity_reordered_unique ON notification_seen ("notificationKey", "userId")')
   const table=await q.getTable('notification_seen');assert.deepEqual(table.indices.find(index=>index.name==='integrity_reordered_unique').columnNames,['notificationKey','userId'])
   await new migrations[0]().up(q)
   await q.query('DROP INDEX integrity_reordered_unique')
   q.loadedTables=[]
   await assert.rejects(new migrations[0]().up(q),/required uniqueness missing/)
   await q.query('CREATE INDEX integrity_nonunique ON notification_seen ("notificationKey", "userId")')
   q.loadedTables=[]
   await assert.rejects(new migrations[0]().up(q),/required uniqueness missing/)
   await q.query('DROP INDEX integrity_nonunique')
   await q.query('CREATE UNIQUE INDEX integrity_partial_unique ON notification_seen ("notificationKey", "userId") WHERE "userId">0')
   q.loadedTables=[]
   await assert.rejects(new migrations[0]().up(q),/required uniqueness missing/)
   await q.query('DROP INDEX integrity_partial_unique');await q.query('CREATE UNIQUE INDEX integrity_different_unique ON notification_seen ("userId")')
   // Clear QueryRunner catalog cache after replacing the fixture index.
   q.loadedTables=[]
   await assert.rejects(new migrations[0]().up(q),/required uniqueness missing/)
  }finally{await q.rollbackTransaction();await q.release()}
 })
 await t.test('legacy notification uniqueness rejects a real invalid concurrent unique index',async()=>{
  const q=source.createQueryRunner();await q.connect()
  try{
   await q.query('DROP INDEX "IDX_d4ccb96c7fb0c8d9b69a8ab24a"')
   await q.query(`INSERT INTO notification_seen ("userId","notificationKey") VALUES (999999,'invalid-index-fixture'),(999999,'invalid-index-fixture')`)
   await assert.rejects(q.query('CREATE UNIQUE INDEX CONCURRENTLY integrity_invalid_unique ON notification_seen ("notificationKey","userId")'),error=>error.code==='23505')
   const [index]=await q.query("SELECT indisvalid FROM pg_index WHERE indexrelid='integrity_invalid_unique'::regclass")
   assert.equal(index.indisvalid,false)
   q.loadedTables=[]
   await assert.rejects(new migrations[0]().up(q),/required uniqueness missing/)
  }finally{
   await q.query('DROP INDEX IF EXISTS integrity_invalid_unique')
   await q.query(`DELETE FROM notification_seen WHERE "userId"=999999 AND "notificationKey"='invalid-index-fixture'`)
   await q.query('CREATE UNIQUE INDEX "IDX_d4ccb96c7fb0c8d9b69a8ab24a" ON notification_seen ("userId","notificationKey")')
   await q.release()
  }
 })
 await t.test('additive notification enum label ordering is compatible but missing labels are rejected',async()=>{
  const labels=(await m.query(`SELECT enumlabel FROM pg_enum WHERE enumtypid='notifications_type_enum'::regtype ORDER BY enumsortorder`)).map(row=>row.enumlabel)
  for(const complete of [true,false]){const q=source.createQueryRunner();await q.connect();await q.startTransaction();try{
   const values=labels.slice().reverse().filter(label=>complete||label!=='MeetingRoomChanged')
   await q.query(`CREATE TYPE integrity_review_enum AS ENUM (${values.map(label=>`'${label}'`).join(',')})`)
   await q.query('ALTER TABLE notifications ALTER COLUMN type TYPE integrity_review_enum USING type::text::integrity_review_enum')
   if(complete)await new migrations[0]().up(q);else await assert.rejects(new migrations[0]().up(q),/Incompatible legacy schema/)
  }finally{await q.rollbackTransaction();await q.release()}}
 })
 await t.test('workspace repair rejects colliding names instead of accepting weak protections',async()=>{
  const corruptions=[
   ['ALTER TABLE workspace_assignments DROP CONSTRAINT workspace_assignments_mode_check', 'ALTER TABLE workspace_assignments ADD CONSTRAINT workspace_assignments_mode_check CHECK (true)'],
   ['ALTER TABLE workspace_assignments DROP CONSTRAINT workspace_assignments_employee_fk', 'ALTER TABLE workspace_assignments ADD CONSTRAINT workspace_assignments_employee_fk FOREIGN KEY ("employeeId") REFERENCES users(id) NOT VALID'],
   ['DROP INDEX workspace_assignments_active_workspace_employee_idx', 'CREATE INDEX workspace_assignments_active_workspace_employee_idx ON workspace_assignments ("employeeId")']
  ]
  for(const statements of corruptions){const q=source.createQueryRunner();await q.connect();await q.startTransaction();try{for(const sql of statements)await q.query(sql);await assert.rejects(new (migrations.at(-1))().up(q),/Incompatible workspace/)}finally{await q.rollbackTransaction();await q.release()}}
 })
 await t.test('migration runner failure rolls back previously created DDL and migration ledger',async()=>{
  class ReviewFailure1796000000000{async up(q){await q.query('CREATE TABLE integrity_rolled_back_ddl (id integer)');throw Error('isolated migration failure')}async down(){throw Error('not used')}}
  const failing=new DataSource({...source.options,migrations:[...migrations,ReviewFailure1796000000000]});await failing.initialize();try{await assert.rejects(failing.runMigrations(),/isolated migration failure/);assert.equal((await m.query("SELECT to_regclass('integrity_rolled_back_ddl') AS name"))[0].name,null);assert.equal((await m.query('SELECT count(*)::int AS n FROM migrations WHERE name=$1',['ReviewFailure1796000000000']))[0].n,0)}finally{await failing.destroy()}
 })
 await t.test('nested stock service work reuses one transaction connection and rolls back with its caller',async()=>{
  const part=await stock(),before=await persisted(part),{inventoryTransaction}=require('../dist/common/inventory-transaction')
  await assert.rejects(source.transaction(async manager=>{const rows=await manager.query('SELECT pg_backend_pid() AS pid');await inventoryTransaction(manager,async scoped=>{assert.equal(scoped,manager);assert.equal((await scoped.query('SELECT pg_backend_pid() AS pid'))[0].pid,rows[0].pid);const nested=new ReservationsService(scoped.getRepository(Reservation),scoped.getRepository(Part),scoped.getRepository(Collaborator));await nested.create(input(part),admin)});throw Error('outer rollback')}),/outer rollback/)
  assert.deepEqual(await persisted(part),before);assert.equal(await r(Reservation).countBy({partId:part.id}),0)
 })
 await t.test('production startup ignores an attempted synchronization override and preserves existing stock',async()=>{
  const legacy=await stock();await r(Part).update(legacy.id,{totalQuantity:0,availableQuantity:0,quantity:4,reference:'PUR-999999',status:'Reserved'});const {spawnSync}=require('node:child_process'),before=await r(Part).find({order:{id:'ASC'}})
  const cli=spawnSync(process.execPath,['node_modules/typeorm/cli.js','migration:run','-d','dist/database/data-source.js'],{cwd:require('node:path').resolve(__dirname,'..'),env:{...process.env,DB_DATABASE:database},encoding:'utf8',timeout:30000});assert.equal(cli.status,0,cli.stderr);assert.match(cli.stdout,/No migrations are pending/)
  const result=spawnSync(process.execPath,['-e',`require('reflect-metadata');const {NestFactory}=require('@nestjs/core'),{DataSource}=require('typeorm'),{AppModule}=require('./dist/app.module');(async()=>{const app=await NestFactory.create(AppModule,{logger:false,abortOnError:false});await app.init();if(app.get(DataSource).options.synchronize!==false)throw Error('Unexpected synchronization');await app.close();process.stdout.write('production synchronization disabled')})().catch(()=>{process.stderr.write('Isolated startup validation failed');process.exitCode=1})`],{cwd:require('node:path').resolve(__dirname,'..'),env:{...process.env,DB_HOST:cfg.host,DB_PORT:String(cfg.port),DB_USERNAME:cfg.username,DB_PASSWORD:cfg.password,DB_DATABASE:database,NODE_ENV:'production',DB_SYNCHRONIZE:'true',JWT_SECRET:randomBytes(32).toString('hex')},encoding:'utf8',timeout:30000})
  assert.equal(result.status,0,result.stderr);assert.equal(result.stdout,'production synchronization disabled');assert.deepEqual(await r(Part).find({order:{id:'ASC'}}),before)
  const preflight=spawnSync(process.execPath,['../tools/legacy-schema-check.cjs'],{cwd:require('node:path').resolve(__dirname,'..'),env:{...process.env,DB_DATABASE:database},encoding:'utf8',timeout:30000});assert.equal(preflight.status,2);assert.match(preflight.stdout,/legacy_quantity_rows/);assert(!preflight.stdout.includes('PUR-999999'));assert.deepEqual(await r(Part).find({order:{id:'ASC'}}),before)
 })
 }finally{if(source?.isInitialized)await source.destroy();if(created){assert.match(database,/^stock_integrity_[a-f0-9]{16}$/);await control.query(`DROP DATABASE "${database}" WITH (FORCE)`)}await control.end()}
})
