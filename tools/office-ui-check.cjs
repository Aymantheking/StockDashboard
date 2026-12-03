// Optional local browser acceptance check. Uses a disposable database and a fresh
// Chrome profile; it never signs into or changes the configured application DB.
const path=require('node:path'),os=require('node:os'),fs=require('node:fs'),{createRequire}=require('node:module'),{pathToFileURL}=require('node:url'),{randomBytes}=require('node:crypto'),{spawn}=require('node:child_process'),net=require('node:net'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..'),backend=createRequire(path.join(root,'backend/package.json'))
backend('reflect-metadata');backend('dotenv').config({path:path.join(root,'backend/.env'),quiet:true})
const {Client}=backend('pg'),{DataSource}=backend('typeorm'),{NestFactory}=backend('@nestjs/core'),jwt=backend('jsonwebtoken')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function port(){const server=net.createServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const n=server.address().port;await new Promise(resolve=>server.close(resolve));return n}
async function main(){
 const connection={host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard'}
 const database=`stock_office_ui_${randomBytes(8).toString('hex')}`,control=new Client(connection),out=path.join(root,'artifacts/generated/office-ui')
 fs.mkdirSync(out,{recursive:true})
 const profileDir=path.join(os.tmpdir(),`scalian-office-ui-${randomBytes(8).toString('hex')}`),chrome='C:/Program Files/Google/Chrome/Application/chrome.exe'
 let created=false,app,vite,processChrome,ws,failureScreenshot,debugEval
 try{
  await control.connect();await control.query(`CREATE DATABASE "${database}"`);created=true
  process.env.DB_DATABASE=database;process.env.DB_SYNCHRONIZE='true';process.env.NODE_ENV='test';process.env.JWT_SECRET=randomBytes(32).toString('hex')
  const {AppModule}=backend(path.join(root,'backend/dist/app.module.js'))
  app=await NestFactory.create(AppModule,{logger:false,abortOnError:false});app.setGlobalPrefix('api');app.enableCors({origin:true});await app.listen(0,'127.0.0.1')
  const source=app.get(DataSource),m=source.manager
  const {User}=backend(path.join(root,'backend/dist/modules/users/user.entity.js')),{Collaborator}=backend(path.join(root,'backend/dist/modules/collaborators/collaborator.entity.js'))
  const {WorkspaceService}=backend(path.join(root,'backend/dist/modules/office/workspace.service.js')),{Part}=backend(path.join(root,'backend/dist/modules/parts/part.entity.js')),{Reservation}=backend(path.join(root,'backend/dist/modules/reservations/reservation.entity.js'))
  const {today,day,date}=backend(path.join(root,'backend/dist/modules/office/workspace-schedule.js'))
  async function identity(name,role,managerId=null){const user=await m.save(User,m.create(User,{name,email:`${name.toLowerCase().replaceAll(' ','-')}@example.test`,passwordHash:'local-qa',role,division:'Division 1',group:'Group 1',emailVerificationStatus:'Verified'}));const e=await m.save(Collaborator,m.create(Collaborator,{name,email:user.email,role:'QA fixture',division:'Division 1',group:'Group 1',responsibleManagerId:managerId}));return{user,employeeId:e.id}}
  const admin=await identity('QA Admin','Admin'),manager=await identity('QA Manager','Inventory Manager'),member=await identity('QA Employee','Collaborator',manager.user.id),hybrid=await identity('QA Hybrid','Collaborator',manager.user.id)
  const service=app.get(WorkspaceService),currentDate=today(),reference=date(day(currentDate)-((new Date(currentDate).getUTCDay()+6)%7))
  const full=(employeeId,workspaceId)=>({employeeId,workspaceId,mode:'FULL_ONSITE',startDate:currentDate,endDate:null})
  await service.assign(full(admin.employeeId,'WS-002'),admin.user);await service.assign(full(member.employeeId,'WS-001'),admin.user)
  await service.assign({...full(hybrid.employeeId,'WS-012'),mode:'HYBRID',referenceMonday:reference,officeWeek:'A'},admin.user)
  await m.query(`UPDATE office_workspaces SET assignable=true WHERE id='B.6'`);await service.assign(full(manager.employeeId,'B.6'),admin.user)
  const part=await m.save(Part,m.create(Part,{name:'QA inventory laptop',category:'IT',reference:'QA-ASSET-001',location:'Office',status:'Borrowed',totalQuantity:1,borrowedQuantity:1,availableQuantity:0,quantity:0}))
  await m.save(Reservation,m.create(Reservation,{collaboratorId:admin.employeeId,partId:part.id,quantity:1,status:'Borrowed',expectedReturnDate:date(day(currentDate)+28)}))
  await service.request({workspaceId:'B.5',mode:'FULL_ONSITE',startDate:currentDate,endDate:null,reason:'QA workspace change'},manager.user).catch(async()=>{await m.query("UPDATE office_workspaces SET assignable=true WHERE id='B.5'");await service.request({workspaceId:'B.5',mode:'FULL_ONSITE',startDate:currentDate,endDate:null,reason:'QA workspace change'},manager.user)})
  const unlinked=await m.save(User,m.create(User,{name:'QA Unlinked',email:'qa-unlinked@example.test',passwordHash:'local-qa',role:'Collaborator',division:'Division 1',group:'Group 1',emailVerificationStatus:'Verified'}))
  const token=jwt.sign({id:admin.user.id},process.env.JWT_SECRET,{expiresIn:'10m'})
  process.env.VITE_API_URL=`${await app.getUrl()}/api`
  const {createServer}=await import(pathToFileURL(path.join(root,'frontend/node_modules/vite/dist/node/index.js')).href)
  vite=await createServer({root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:0}});await vite.listen()
  const frontendUrl=vite.resolvedUrls.local[0]
  assert.equal((await fetch(frontendUrl)).status,200)
  const debugPort=await port()
  fs.writeFileSync(path.join(out,'runtime.json'),JSON.stringify({database,nodePid:process.pid,frontendUrl,debugPort,profileDir}))
  processChrome=spawn(chrome,['--headless=new','--disable-gpu','--in-process-gpu','--no-sandbox','--disable-background-networking','--no-first-run',`--remote-debugging-port=${debugPort}`,`--user-data-dir=${profileDir}`,'about:blank'],{windowsHide:true,stdio:'ignore'})
  let version
  for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();break}catch{await wait(100)}}
  if(!version)throw Error('Headless Chrome did not start')
  console.log('Browser ready; opening QA session')
  ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
  let nextId=1;const pending=new Map();const errors=[]
  ws.onmessage=event=>{const message=JSON.parse(event.data);if(message.id){const item=pending.get(message.id);if(item){pending.delete(message.id);message.error?item.reject(Error(message.error.message)):item.resolve(message.result)}}else if(message.method==='Runtime.exceptionThrown')errors.push(message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text)}
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=nextId++;const timer=setTimeout(()=>{pending.delete(id);reject(Error(`Chrome command timed out: ${method}`))},15000);pending.set(id,{resolve:value=>{clearTimeout(timer);resolve(value)},reject:error=>{clearTimeout(timer);reject(error)}});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))})
  const target=await send('Target.createTarget',{url:'about:blank'}),attached=await send('Target.attachToTarget',{targetId:target.targetId,flatten:true}),session=attached.sessionId
  const call=(method,params={})=>send(method,params,session)
  await call('Page.enable');await call('Runtime.enable');await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false})
  let initScript=await call('Page.addScriptToEvaluateOnNewDocument',{source:`try{localStorage.setItem('stockdashboard_token',${JSON.stringify(token)});localStorage.setItem('stockdashboard_user',${JSON.stringify(JSON.stringify(admin.user))});localStorage.setItem('stockdashboard_sidebar_collapsed','false')}catch{}`})
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  const until=async expression=>{for(let i=0;i<100;i++){if(await evaluate(`Boolean(${expression})`))return;await wait(100)}throw Error(`Timed out: ${expression}`)}
  const clickText=async text=>{const clicked=await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(text)}||b.querySelector('span')?.textContent.trim()===${JSON.stringify(text)});b?.click();return !!b})()`);assert(clicked,`Button not found: ${text}`)}
  const screenshot=async name=>{console.log(`Capturing ${name}`);const result=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name),Buffer.from(result.data,'base64'))}
  console.log('Loading application')
  failureScreenshot=screenshot;debugEval=evaluate
  await call('Page.navigate',{url:frontendUrl});await until("document.querySelector('button') && document.body.innerText.includes('Office Map')")
  console.log('Checking office map')
  await clickText('Office Map');await until("document.querySelector('[data-space-id=\"WS-001\"]') && document.querySelector('.occupancy-counts') && document.querySelector('.office-detail')")
  await wait(500)
  // The client/browser clock can differ from the server near midnight. Select
  // the fixture date explicitly through the real date-navigation controls.
  const shownDate=await evaluate("document.querySelector('#office-map-date').value")
  if(shownDate!==currentDate){
    const direction=shownDate<currentDate?'Next day':'Previous day'
    await evaluate(`document.querySelector('[aria-label="${direction}"]').click()`)
    await until(`document.querySelector('#office-map-date').value===${JSON.stringify(currentDate)}`)
    await until("document.querySelectorAll('.occupancy-counts strong')[1]?.textContent !== '0'")
  }
  await evaluate("document.querySelector('[data-space-id=\"S.R3\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
  await until("document.querySelector('.room-hourly-preview')")
  assert((await evaluate("document.querySelector('.office-detail').innerText")).includes('4 people'))
  assert.equal(await evaluate("document.querySelector('[data-space-id=\"S.R3\"]').getAttribute('transform')"),'translate(620 415)')
  assert.equal(await evaluate("document.querySelector('[data-space-id=\"B.6\"]').getAttribute('transform')"),'translate(620 595)')
  await screenshot('desktop-map.png')
  await evaluate("document.querySelector('[data-space-id=\"WS-001\"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))")
  await until("document.querySelector('.office-detail h2')?.textContent==='WS-001'")
  assert((await evaluate("document.querySelector('.office-detail').innerText")).includes('QA Employee'))
  await evaluate("document.querySelector('[aria-label=\"Zoom in\"]').click()")
  assert.equal(await evaluate("document.querySelector('.office-map').style.width"),'120%')
  await evaluate("document.querySelector('[aria-label=\"Reset zoom\"]').click()")
  assert.equal(await evaluate("document.querySelector('.office-map').style.width"),'100%')
  await evaluate("document.querySelector('[aria-label=\"Clear map selection\"]').click()")
  assert((await evaluate("document.querySelector('.office-detail').innerText")).includes('Pick a space'))
  await clickText('Workstation Assignments');await until("document.querySelector('.office-mode-card') && !document.querySelector('.office-assignment-form fieldset').disabled");assert.equal(await evaluate("!!document.querySelector('.office-assignment-list')"),false)
  assert(!(await evaluate('document.body.innerText')).includes('Employee workspace profiles'))
  assert(!(await evaluate('document.body.innerText')).includes('Responsible Manager'))
  await screenshot('desktop-assignments.png')
  await clickText('My Workspace');await until("document.querySelector('.office-context-note')");assert.equal(await evaluate("!!document.querySelector('.workspace-information')"),false)
  await screenshot('desktop-my-workspace.png')
  await clickText('Collaborators');await until("document.body.innerText.includes('QA Admin') && [...document.querySelectorAll('button')].some(b=>b.textContent.includes('Workspace & Equipment'))")
  await evaluate("(()=>{const row=[...document.querySelectorAll('tr')].find(r=>r.innerText.includes('QA Admin'));[...row.querySelectorAll('button')].find(b=>b.textContent.includes('Workspace & Equipment')).click()})()")
  await until("document.querySelector('.employee-workspace-administration select') && document.body.innerText.includes('QA-ASSET-001')")
  assert((await evaluate('document.body.innerText')).includes('Responsible Manager'));assert((await evaluate('document.body.innerText')).includes('QA-ASSET-001'));assert.equal(await evaluate("!!document.querySelector('.employee-assignment-controls')"),true);await screenshot('desktop-employee-profile.png')
  await clickText('Close')
  await clickText('Office Map');await until("document.querySelector('[data-space-id=\"S.R2\"]')")
  await evaluate("document.querySelector('[data-space-id=\"S.R2\"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))")
  await until("document.querySelector('.room-hourly-preview')")
  await clickText('Request a meeting room');await until("document.querySelector('.meeting-room-card.selected')?.innerText.includes('S.R2')")
  await until("document.querySelectorAll('.meeting-slot').length===28")
  for(const name of ['Meeting Room 1','S.R2','S.R3']){await evaluate(`(()=>{const b=[...document.querySelectorAll('.meeting-room-card')].find(b=>b.innerText.includes(${JSON.stringify(name)}));b.click()})()`);await until("document.querySelectorAll('.meeting-slot').length===28");assert((await evaluate("document.querySelector('.meeting-slot').innerText")).includes('06:00'));assert((await evaluate("[...document.querySelectorAll('.meeting-slot')].at(-1).innerText")).includes('20:00'))}
  await evaluate("document.querySelector('[aria-label=\"Next meeting day\"]').click()");await until("document.querySelector('.meeting-slot:not(:disabled)')")
  await evaluate("(()=>{const b=[...document.querySelectorAll('.meeting-slot:not(:disabled)')];b[0].click()})()");await evaluate("(()=>{const b=[...document.querySelectorAll('.meeting-slot:not(:disabled)')];b[1].click()})()");await until("document.querySelector('.meeting-selection-summary').innerText.includes('60 minutes')");await screenshot('desktop-meetings.png')
  await clickText('Workspace Requests');await until("document.querySelector('.office-request-table')");await screenshot('desktop-workspace-requests.png')
  await evaluate("document.querySelector('[aria-label=\"View request details\"]').click()");await until("document.body.innerText.includes('QA workspace change')");await clickText('Close');await evaluate("document.querySelector('[aria-label=\"Approve workspace request\"]').click()");await until("document.body.innerText.includes('Approve workspace change?')");await clickText('Approve request');await until("document.querySelector('.office-request-status.approved')")
  await clickText('Office Map');await until("document.querySelector('.office-map-layout')")
  await evaluate("document.querySelector('[aria-label=\"Collapse sidebar\"]')?.click()")
  await call('Emulation.setDeviceMetricsOverride',{width:390,height:1000,deviceScaleFactor:1,mobile:true})
  await wait(350);await screenshot('mobile-map.png')
  const mobile=await evaluate("({viewport:innerWidth,body:document.documentElement.scrollWidth,columns:getComputedStyle(document.querySelector('.office-map-layout')).gridTemplateColumns,sidebar:getComputedStyle(document.querySelector('.office-map-sidebar')).display})")
  assert(mobile.body<=mobile.viewport+1,`Mobile document overflow: ${JSON.stringify(mobile)}`)
  assert.equal(mobile.sidebar,'flex')
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:initScript.identifier})
  async function loginAs(user){const actorToken=jwt.sign({id:user.id},process.env.JWT_SECRET,{expiresIn:'10m'});initScript=await call('Page.addScriptToEvaluateOnNewDocument',{source:`localStorage.setItem('stockdashboard_token',${JSON.stringify(actorToken)});localStorage.setItem('stockdashboard_user',${JSON.stringify(JSON.stringify(user))});localStorage.setItem('stockdashboard_sidebar_collapsed','true')`});await call('Page.reload');await until(`document.querySelector('header')?.textContent.includes(${JSON.stringify(user.name)}) && JSON.parse(localStorage.getItem('stockdashboard_user')||'{}').id===${user.id}`);if(user.id===unlinked.id){
    // The preserved inventory GET/my loader creates a profile. Remove only that
    // new synthetic empty profile in this disposable DB to exercise Office's
    // legitimate unlinked state, rather than racing the root background loader.
    let generated;for(let i=0;i<50;i++){generated=await m.findOneBy(Collaborator,{email:unlinked.email});if(generated)break;await wait(100)}
    assert(generated,'Expected isolated inventory auto-profile fixture');await m.delete(Collaborator,{id:generated.id})
   }await until("document.querySelector('[aria-label=\"Expand sidebar\"]')");await evaluate("document.querySelector('[aria-label=\"Expand sidebar\"]').click()");await until("document.body.innerText.includes('My Workspace')");await clickText('My Workspace');await until("document.querySelector('.office-workspace-form') && (document.querySelector('.office-context-note') || !document.querySelector('.office-workspace-form fieldset').disabled)");await evaluate("document.querySelector('[aria-label=\"Collapse sidebar\"]').click()")}
  await loginAs(member.user);await wait(500);assert.equal(await evaluate("!!document.querySelector('.workspace-information')"),false);assert.equal(await evaluate("!!document.querySelector('.office-context-note')"),false)

  const profileWidth=await evaluate('document.documentElement.scrollWidth')
  assert(profileWidth<=390,`Mobile profile overflow: ${profileWidth}`)
  await screenshot('mobile-my-workspace.png')
  await call('Page.removeScriptToEvaluateOnNewDocument',{identifier:initScript.identifier});await loginAs(unlinked);await until("document.querySelector('.office-context-note')");assert.equal(await evaluate("document.querySelector('.office-workspace-form button[type=submit]').disabled"),true);assert(!(await evaluate('document.body.innerText')).includes('No linked employee profile.'));await screenshot('mobile-unlinked-workspace.png')
  assert.equal(errors.length,0,`Browser runtime errors: ${errors.join(', ')}`)
  fs.rmSync(path.join(out,'failed.png'),{force:true})
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({desktop:{width:1440,height:1100},mobile:{...mobile,profileWidth},checks:['room geometry and identities','workstation keyboard selection','authorized occupant detail','zoom/reset/clear','redundant profile removal','My Workspace request form without profile card','linked and unlinked request guards','employee profile equipment retained','all three calendars have 28 slots','consecutive meeting selection and duration','workspace request table and details','Admin workspace approval through shared confirmation','employee administration responsible-manager control','meeting calendar integration','responsive document width','no runtime exceptions'],database:'Disposable QA database removed on completion'},null,2))
  console.log('Office browser acceptance passed at desktop and mobile widths. Screenshots: artifacts/generated/office-ui')
 }catch(error){
  if(failureScreenshot)try{await failureScreenshot('failed.png')}catch{}
  if(debugEval)try{console.log(await debugEval('JSON.stringify({url:location.href,text:document.body.innerText.slice(0,4000)})'))}catch{}
  throw error
 }finally{
  if(ws){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));await wait(200)}catch{}ws.close()}
  if(processChrome){processChrome.kill();await wait(200)}
  if(vite){vite.httpServer?.closeAllConnections();await Promise.race([vite.close(),wait(3000)])}if(app)await Promise.race([app.close(),wait(3000)])
  if(created){assert.match(database,/^stock_office_ui_[a-f0-9]{16}$/);await control.query(`DROP DATABASE "${database}" WITH (FORCE)`)}
  await control.end()
  try{fs.unlinkSync(path.join(out,'runtime.json'))}catch{}
  const resolvedProfile=path.resolve(profileDir),allowedRoot=path.resolve(os.tmpdir())+path.sep
  if(resolvedProfile.startsWith(allowedRoot) && path.basename(resolvedProfile).startsWith('scalian-office-ui-')){try{fs.rmSync(resolvedProfile,{recursive:true,force:true,maxRetries:2,retryDelay:200})}catch{}}
 }
}
main().then(()=>process.exit(0)).catch(error=>{console.error(error.message);process.exit(1)})
