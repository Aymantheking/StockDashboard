// Authentication browser regression. Only a disposable DB/profile is mutated.
// No credentials, JWTs or password hashes are written to logs or evidence.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net')
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url'),{randomBytes}=require('node:crypto'),{spawn,spawnSync}=require('node:child_process'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..'),backend=createRequire(path.join(root,'backend/package.json'))
backend('reflect-metadata');backend('dotenv').config({path:path.join(root,'backend/.env'),quiet:true})
const {Client}=backend('pg'),{DataSource}=backend('typeorm'),{NestFactory}=backend('@nestjs/core'),jwt=backend('jsonwebtoken'),bcrypt=backend('bcryptjs')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p}

async function main(){
 const database=`stock_auth_ui_${randomBytes(8).toString('hex')}`,control=new Client({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard',connectionTimeoutMillis:3000})
 const out=path.join(root,'artifacts/auth-security'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'stock-auth-browser-'))
 fs.mkdirSync(out,{recursive:true})
 let app,vite,staticServer,chrome,ws,created=false,screenshot
 const browserErrors=[],browserLogs=[],securityViolations=[]
 const staticMode=process.env.AUTH_SECURITY_STATIC==='1',frontPort=await port()
 try{
  await control.connect();await control.query(`CREATE DATABASE "${database}"`);created=true
  const secret=randomBytes(32).toString('hex')
  process.env.DB_DATABASE=database;process.env.DB_SYNCHRONIZE='true';process.env.NODE_ENV='test';process.env.JWT_SECRET=secret
  const {AppModule}=backend(path.join(root,'backend/dist/app.module'))
  app=await NestFactory.create(AppModule,{logger:false,abortOnError:false,bodyParser:false});app.setGlobalPrefix('api');backend(path.join(root,'backend/dist/common/http-security')).configureHttpSecurity(app,backend(path.join(root,'backend/dist/common/http-security')).securityConfiguration({...process.env,NODE_ENV:'test',CORS_ORIGIN:`http://127.0.0.1:${frontPort}`}));await app.listen(0,'127.0.0.1')
  const m=app.get(DataSource).manager,{User}=backend(path.join(root,'backend/dist/modules/users/user.entity')),{Collaborator}=backend(path.join(root,'backend/dist/modules/collaborators/collaborator.entity')),{Part}=backend(path.join(root,'backend/dist/modules/parts/part.entity'))
  const {UsersService}=backend(path.join(root,'backend/dist/modules/users/users.service'))
  assert.equal(await m.count(User),0,'Startup must not seed accounts')
  async function identity(name,role,managerId=null){const password=randomBytes(24).toString('base64url');const u=await m.save(User,m.create(User,{name,email:`${name.toLowerCase().replaceAll(' ','-')}@example.test`,passwordHash:await bcrypt.hash(password,4),role,division:role==='Admin'?'Admin':'Division 1',group:'Group 1',managedDivision:role==='Inventory Manager'?'Division 1':null,emailVerificationStatus:'Verified'}));const profile=await m.save(Collaborator,m.create(Collaborator,{name,email:u.email,role,division:u.division,group:'Group 1',responsibleManagerId:managerId}));return{employeeId:profile.id,user:app.get(UsersService).toPublicUser(u),password}}
  const admin=await identity('QA Security Admin','Admin'),manager=await identity('QA Security Manager','Inventory Manager'),member=await identity('QA Security Member','Collaborator',manager.user.id)
  const {Notification}=backend(path.join(root,'backend/dist/modules/notifications/notification.entity'))
  await m.save(Notification,m.create(Notification,{recipientUserId:admin.user.id,title:'QA navigation fixture',message:'Synthetic notification',type:'WorkspaceChanged',targetPage:'Inventory',targetSection:'Inventory',targetId:42}))
  await m.save(Notification,m.create(Notification,{recipientUserId:admin.user.id,title:'QA lazy navigation fixture',message:'Synthetic notification',type:'WorkspaceChanged',targetPage:'Requests',targetSection:'PartRequests',targetId:42}))
  const privateMarker='QA previous account private stock'
  await m.save(Part,m.create(Part,{name:privateMarker,category:'Tools',reference:'QA-AUTH-PRIVATE',assignedDivision:'Division 2',location:'Office',totalQuantity:1,availableQuantity:1,quantity:1}))
  process.env.VITE_API_URL=`${await app.getUrl()}/api`
  let url
  if(staticMode){
   const directory=path.join(root,'.tmp/security-frontend')
   const build=spawnSync(process.execPath,[path.join(root,'frontend/node_modules/vite/bin/vite.js'),'build','--outDir',directory],{cwd:path.join(root,'frontend'),env:{...process.env,NODE_ENV:'production',VITE_API_URL:'/api'},encoding:'utf8',windowsHide:true,timeout:120000})
   assert.equal(build.status,0,'Isolated frontend build failed')
   const http=require('node:http'),api=new URL(await app.getUrl())
   const headers=Object.fromEntries([...fs.readFileSync(path.join(root,'frontend/nginx.conf'),'utf8').matchAll(/add_header ([\w-]+) "([^"]+)" always;/g)].map(match=>[match[1],match[2].replace('${CSP_CONNECT_SRC}',"'self'")]))
   staticServer=http.createServer((request,response)=>{
    if(request.url.startsWith('/api/')){const proxy=http.request({hostname:api.hostname,port:api.port,path:request.url,method:request.method,headers:{...request.headers,'x-forwarded-for':request.socket.remoteAddress}},incoming=>{response.writeHead(incoming.statusCode,{...incoming.headers,...headers});incoming.pipe(response)});proxy.on('error',()=>{response.writeHead(502);response.end()});request.pipe(proxy);return}
    let file=path.resolve(directory,'.'+decodeURIComponent(new URL(request.url,'http://localhost').pathname));if(!file.startsWith(directory+path.sep)||!fs.existsSync(file)||fs.statSync(file).isDirectory())file=path.join(directory,'index.html')
    const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'}
    response.writeHead(200,{...headers,'Content-Type':types[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(response)
   });await new Promise(resolve=>staticServer.listen(frontPort,'127.0.0.1',resolve));url=`http://127.0.0.1:${frontPort}/`
  }else{
   const {createServer}=await import(pathToFileURL(path.join(root,'frontend/node_modules/vite/dist/node/index.js')).href)
   vite=await createServer({root:path.join(root,'frontend'),cacheDir:path.join(root,'.tmp/auth-security-vite-cache'),server:{host:'127.0.0.1',port:frontPort,strictPort:true}});await vite.listen();url=vite.resolvedUrls.local[0]
  }
  const debug=await port()
  chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--in-process-gpu','--no-sandbox','--disable-background-networking','--no-first-run',`--remote-debugging-port=${debug}`,`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'})
  let version;for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${debug}/json/version`)).json();break}catch{await wait(100)}}
  assert(version,'Chrome unavailable');ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
  let nextId=1;const pending=new Map(),errors=browserErrors,requests=[],paused=[],cancelled=[]
  ws.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.id){const item=pending.get(msg.id);if(item){pending.delete(msg.id);msg.error?item.reject(Error(msg.error.message)):item.resolve(msg.result)}}else if(msg.method==='Runtime.bindingCalled'&&msg.params.name==='qaReportCsp')securityViolations.push(msg.params.payload);else if(msg.method==='Log.entryAdded'&&msg.params.entry.level==='error')browserLogs.push(msg.params.entry.text);else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);else if(msg.method==='Network.requestWillBeSent'&&msg.params.request.url.includes('/api/'))requests.push({id:msg.params.requestId,path:new URL(msg.params.request.url).pathname});else if(msg.method==='Fetch.requestPaused')paused.push(msg.params.requestId);else if(msg.method==='Network.loadingFailed'&&msg.params.canceled)cancelled.push(msg.params.requestId)}
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=nextId++,timer=setTimeout(()=>{pending.delete(id);reject(Error(`CDP timeout: ${method}`))},15000);pending.set(id,{resolve:r=>{clearTimeout(timer);resolve(r)},reject:e=>{clearTimeout(timer);reject(e)}});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))})
  const target=await send('Target.createTarget',{url:'about:blank'}),attached=await send('Target.attachToTarget',{targetId:target.targetId,flatten:true})
  const call=(method,params={})=>send(method,params,attached.sessionId)
  await call('Log.enable');await call('Runtime.addBinding',{name:'qaReportCsp'});await call('Page.enable');await call('Page.addScriptToEvaluateOnNewDocument',{source:"window.qaPolicyViolations=[];document.addEventListener('securitypolicyviolation',event=>{window.qaPolicyViolations.push(event.violatedDirective);window.qaReportCsp(event.violatedDirective)})"});await call('Runtime.enable');await call('Network.enable');await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false})
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  async function until(expression){for(let i=0;i<100;i++){if(await evaluate(`Boolean(${expression})`))return;await wait(100)}throw Error(`Timed out: ${expression}`)}
  async function click(text){assert(await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()===${JSON.stringify(text)}||b.querySelector('span')?.textContent.trim()===${JSON.stringify(text)}).at(-1);b?.click();return !!b})()`),`Missing button ${text}`)}
  screenshot=async name=>{const r=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name),Buffer.from(r.data,'base64'))}
  async function login(account){await until("document.querySelector('input[type=email]')");await evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;const e=document.querySelector('input[type=email]'),p=document.querySelector('input[type=password]');set.call(e,${JSON.stringify(account.user.email)});e.dispatchEvent(new Event('input',{bubbles:true}));set.call(p,${JSON.stringify(account.password)});p.dispatchEvent(new Event('input',{bubbles:true}))})()`);await click('Login');await until(`document.querySelector('[aria-label=Logout]') && document.body.innerText.includes(${JSON.stringify(account.user.name)})`)}
  async function signedOut(){await until("document.querySelector('input[type=email]') && !document.querySelector('[aria-label=Logout]')");assert(await evaluate("!localStorage.getItem('stockdashboard_token')&&!localStorage.getItem('stockdashboard_user')"));await wait(350);const count=requests.length;await wait(250);assert.equal(requests.length,count,'Background API requests continued after logout');assert(!await evaluate("!!document.querySelector('.office-map')"))}
  async function logout(){await evaluate("document.querySelector('[aria-label=Logout]').click()");await signedOut()}
  await call('Page.navigate',{url})
  if(staticMode){
   await until("document.querySelector('input[type=email]')");await until("[...document.images].every(image=>image.complete&&image.naturalWidth>0)")
   await click('Create a collaborator account')
   const signupPassword=randomBytes(24).toString('base64url')
   await evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const [element,value] of [[document.querySelector('form input:not([type])'),'QA Browser Registration'],[document.querySelector('input[type=email]'),'qa-browser-registration@scalian.com'],...[...document.querySelectorAll('input[type=password]')].map(element=>[element,${JSON.stringify(signupPassword)}])]){set.call(element,value);element.dispatchEvent(new Event('input',{bubbles:true}))}})()`)
   await click('Sign Up');await until("document.body.innerText.includes('administrator verification')")
  }
  // Hold the body from the initial settings request past the save and reload.
  await evaluate(`(() => {
    const original = window.fetch
    window.fetch = async function (input, init) {
      if (!String(input).endsWith('/api/settings') || (init?.method && init.method !== 'GET')) return original.call(this, input, init)
      const response = await original.call(this, input, init)
      const oldSettings = await response.json()
      window.fetch = original
      response.json = () => new Promise(resolve => {
        window.qaReleaseSettings = () => resolve(oldSettings)
      })
      return response
    }
  })()`)
  await login(admin)
  await until("typeof window.qaReleaseSettings === 'function'")
  await click('Settings')
  await until("document.querySelector('input[type=number]')")
  await evaluate(`(() => {
    const threshold = document.querySelector('input[type=number]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(threshold, '6')
    threshold.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await click('Save Threshold')
  await until("document.body.innerText.includes('Low stock threshold saved.')")
  await evaluate("window.qaReleaseSettings(); delete window.qaReleaseSettings")
  await click('Inventory')
  await until("document.body.innerText.includes('low stock threshold 6')")
  await click('+ Add Part')
  await until("document.querySelector('.fixed.z-50 label input')")
  await evaluate(`(() => {
    const input = document.querySelector('.fixed.z-50 label input')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'Discard this draft')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  assert.equal(await evaluate("document.querySelector('.fixed.z-50 label input').value"),'Discard this draft')
  await click('Cancel')
  await until("!document.querySelector('.fixed.z-50 label input')")
  await click('+ Add Part')
  assert.equal(await evaluate("document.querySelector('.fixed.z-50 label input').value"),'')
  await click('Cancel')
  await click('Dashboard')
  if(staticMode){
   const downloads=fs.mkdtempSync(path.join(out,'downloads-'));await send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:downloads,eventsEnabled:true})
   const fetchedAsset=prefix=>evaluate(`performance.getEntriesByType('resource').some(e=>new URL(e.name).pathname.startsWith('/assets/'+${JSON.stringify(prefix)}))`)
   assert.equal(await fetchedAsset('AnalyticsPage-'),false)
   async function browserApi(endpoint,method,body){return evaluate(`fetch('/api'+${JSON.stringify(endpoint)},{method:${JSON.stringify(method)},headers:{'Content-Type':'application/json',Authorization:'Bearer '+localStorage.getItem('stockdashboard_token')},body:${JSON.stringify(JSON.stringify(body))}}).then(async r=>({status:r.status,data:await r.json()}))`)}
   const part=await browserApi('/parts','POST',{name:'QA CSP Inventory',category:'Tools',assignedDivision:null,availableQuantity:2,location:'Office',imageData:'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="purple"/></svg>'});assert.equal(part.status,201)
   const assignment=await browserApi('/office/assignments','POST',{employeeId:manager.employeeId,workspaceId:'WS-010',mode:'FULL_ONSITE',startDate:'2099-12-01',endDate:null});assert.equal(assignment.status,201)
   const meeting=await browserApi('/office/meeting-room-requests','POST',{roomId:'S.R2',title:'QA Security Meeting',description:'Synthetic fixture',participants:2,date:'2099-12-01',startTime:'10:00',endTime:'11:00'});assert.equal(meeting.status,201)
   await call('Page.reload');await until("document.querySelector('[aria-label=Logout]')");await click('Inventory');await until("document.body.innerText.includes('QA CSP Inventory')")
   await evaluate("[...document.querySelectorAll('tr')].find(row=>row.innerText.includes('QA CSP Inventory')).querySelector('[title=\"View part details\"]').click()");await until("document.querySelector('img[alt=\"QA CSP Inventory\"]')?.naturalWidth>0");await click('Close')
   await click('Collaborators');await until("[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Workspace & Equipment')");await click('Workspace & Equipment');await until("document.body.innerText.includes('Employee profile')");await click('Close')
   await click('Office Map');await until("document.querySelector('[data-space-id=\"WS-001\"]')");assert.equal(await evaluate("document.querySelectorAll('[data-space-id^=WS-]').length>=80"),true)
   await call('Fetch.enable',{patterns:[{urlPattern:'*/api/office/layout',requestStage:'Request'}]})
   await click('Workstation Assignments')
   await until("document.querySelector('#office-title')?.textContent === 'Workstation Assignments'")
   await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
   assert.equal(paused.length,0,'Workspace reused the layout already loaded by the map')
   await evaluate("window.dispatchEvent(new Event('office:changed'))")
   for(let i=0;i<100&&!paused.length;i++)await wait(30)
   assert.equal(paused.length,1,'An Office revision must refresh the shared layout')
   await call('Fetch.continueRequest',{requestId:paused.pop()})
   await call('Fetch.disable')
   await click('Meeting Room Reservations');await until("document.querySelector('.meeting-booking-layout')")
   await click('Analytics');await until("document.querySelector('.recharts-wrapper svg')")
   assert.equal(await fetchedAsset('AnalyticsPage-'),true)
   assert.equal(await fetchedAsset('jspdf.es.min-'),false)
   await click('Download PDF Report');await wait(1500)
   assert.equal(await fetchedAsset('jspdf.es.min-'),true)
   const purchase=await browserApi('/purchases','POST',{itemName:'QA CSP Purchase',category:'Tools',quantity:1,reason:'Synthetic export',priority:'Medium',division:'Admin',unitPrice:1,totalPrice:1,supplierName:'QA Supplier',supplierContact:'Fixture contact',expectedArrivalDate:'2099-12-01'});assert.equal(purchase.status,201)
   for(const action of ['order','in-transit','receive']){const response=await browserApi(`/purchases/${purchase.data.id}/${action}`,'PUT',{});assert.equal(response.status,200)}
   await call('Page.reload');await until("document.querySelector('[aria-label=Logout]')");await click('Purchase');await until("document.querySelector('[title=\"Download purchase report\"]') || document.querySelector('[aria-label=\"Download purchase report\"]')")
   await evaluate("(document.querySelector('[title=\"Download purchase report\"]')||document.querySelector('[aria-label=\"Download purchase report\"]')).click()")
   assert.equal(await fetchedAsset('xlsx.min-'),false)
   await click('Download XLSX');await wait(700)
   assert.equal(await fetchedAsset('xlsx.min-'),true)
   assert(fs.readdirSync(downloads).some(name=>name.endsWith('.pdf')),'PDF export did not download');assert(fs.readdirSync(downloads).some(name=>name.endsWith('.xlsx')),'XLSX export did not download')
   assert.equal(await fetchedAsset('RequestsPage-'),false)
   await call('Fetch.enable',{patterns:[{urlPattern:'*/assets/RequestsPage-*.js',requestStage:'Request'}]})
   await evaluate("document.querySelector('[title=Notifications]').click()")
   await until("document.body.innerText.includes('QA lazy navigation fixture')")
   await evaluate(`(() => {
    const scroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function(...args) {
     if (this.id === 'PartRequests') window.qaLazyNotificationScrolled = true
     if (this.id === 'PartRequests-42') window.qaLateTargetScrolled = true
     return scroll.apply(this, args)
    }
    const notice = [...document.querySelectorAll('button p')].find(p => p.textContent === 'QA lazy navigation fixture')
    notice.closest('button').click()
   })()`)
   for(let i=0;i<100&&!paused.length;i++)await wait(30)
   assert.equal(paused.length,1,'Expected the Requests route chunk to be deferred')
   await wait(250)
   assert.equal(await evaluate("!!document.getElementById('PartRequests')"),false)
   await call('Fetch.continueRequest',{requestId:paused.pop()})
   await call('Fetch.disable')
   await until('window.qaLazyNotificationScrolled')
   await evaluate(`(() => {
     const row = document.createElement('div')
     row.id = 'PartRequests-42'
     document.getElementById('PartRequests').append(row)
   })()`)
   await until('window.qaLateTargetScrolled')
   assert.deepEqual(await evaluate('window.qaPolicyViolations'),[],'CSP blocked application resources')
   await click('Dashboard')
   await call('Fetch.enable',{patterns:[{urlPattern:'*/assets/SuppliersPage-*.js',requestStage:'Request'}]})
   await click('Suppliers')
   for(let i=0;i<100&&!paused.length;i++)await wait(30)
   assert.equal(paused.length,1,'Expected the Suppliers route chunk to be deferred')
   await logout()
   await login(member)
   await call('Fetch.continueRequest',{requestId:paused.pop()})
   await call('Fetch.disable')
   await until("performance.getEntriesByType('resource').some(entry => new URL(entry.name).pathname.startsWith('/assets/SuppliersPage-'))")
   assert.equal(await evaluate("[...document.querySelectorAll('h2')].some(heading => heading.textContent.trim() === 'Suppliers')"),false)
   assert.equal(await evaluate("JSON.parse(localStorage.getItem('stockdashboard_user')).role"),'Collaborator')
   await logout()
   await login(admin)
   const supplierTimingCount="performance.getEntriesByType('resource').filter(entry=>new URL(entry.name).pathname==='/api/suppliers').length"
   const initialSupplierTimings=await evaluate(supplierTimingCount)
   await call('Fetch.enable',{patterns:[{urlPattern:'*/api/suppliers',requestStage:'Response'}]})
   await click('Purchase')
   for(let i=0;i<100&&paused.length<1;i++)await wait(30)
   assert.equal(paused.length,1,'Expected the Purchase supplier response to be held')
   const {Supplier}=backend(path.join(root,'backend/dist/modules/suppliers/supplier.entity'))
   await m.getRepository(Supplier).insert({name:'QA latest supplier'})
   await click('Suppliers')
   for(let i=0;i<100&&paused.length<2;i++)await wait(30)
   assert.equal(paused.length,2,'Expected a fresh supplier read on navigation')
   await call('Fetch.continueRequest',{requestId:paused.pop()})
   await until("document.body.innerText.includes('QA latest supplier')")
   await call('Fetch.continueRequest',{requestId:paused.pop()})
   await call('Fetch.disable')
   await until(`(${supplierTimingCount}) >= ${initialSupplierTimings+2}`)
   await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
   assert(await evaluate("document.body.innerText.includes('QA latest supplier')"),'An older supplier response overwrote the newer list')
   await click('Analytics')
   await until("document.querySelector('.recharts-wrapper svg')")
   await call('Network.setCacheDisabled',{cacheDisabled:true})
   await call('Fetch.enable',{patterns:[{urlPattern:'*/assets/downloadAnalyticsPdf-*.js',requestStage:'Request'}]})
   await click('Download PDF Report')
   for(let i=0;i<100&&!paused.length;i++)await wait(30)
   assert.equal(paused.length,1,'Expected analytics export code to load on click')
   await call('Fetch.failRequest',{requestId:paused.pop(),errorReason:'Failed'})
   await call('Fetch.disable')
   await call('Network.setCacheDisabled',{cacheDisabled:false})
   await until("[...document.querySelectorAll('[role=alert]')].some(alert=>alert.textContent.includes('Failed to download the analytics report'))")
   await click('Dashboard')
   console.log('Built frontend CSP, charts, employee profile, inventory, assignments, meeting and export checks passed')
  }
  const oldToken=await evaluate("localStorage.getItem('stockdashboard_token')")
  await evaluate("document.querySelector('[title=Notifications]').click()");await wait(100);await logout();await screenshot('after-dashboard-logout.png')
  const oldTokenResponse=await fetch(`${await app.getUrl()}/api/auth/profile`,{headers:{Authorization:`Bearer ${oldToken}`}});assert.equal(oldTokenResponse.status,200,'Logout is client-only; do not claim server revocation')
  await call('Page.reload');await signedOut()
  await call('Page.navigate',{url:url+'?page=Office%20Map'});await signedOut()
  console.log('Dashboard/notifications logout, refresh and protected-content checks passed')
  await login(admin)
  await evaluate("document.querySelector('[title=Notifications]').click()")
  await until("document.body.innerText.includes('QA navigation fixture')")
  await evaluate(`(() => {
    const schedule = window.setTimeout, cancel = window.clearTimeout
    let delayedScroll
    const testTimer = schedule(() => {}, 30000)
    window.setTimeout = (callback, delay, ...args) => {
      if (delay !== 100) return schedule(callback, delay, ...args)
      delayedScroll = callback
      return testTimer
    }
    window.clearTimeout = timer => {
      if (timer === testTimer) delayedScroll = undefined
      cancel(timer)
    }
    const notification = [...document.querySelectorAll('button p')].find(p => p.textContent === 'QA navigation fixture')
    notification.closest('button').click()
    window.setTimeout = schedule
    if (!delayedScroll) throw Error('Expected notification scroll to be scheduled')
    window.qaFlushNotificationScroll = () => {
      const wasPending = Boolean(delayedScroll)
      delayedScroll?.()
      cancel(testTimer)
      window.clearTimeout = cancel
      return wasPending
    }
  })()`)
  await until("document.body.innerText.includes('low stock threshold 6')")
  await logout()
  await login(member)
  assert.equal(await evaluate("window.qaFlushNotificationScroll()"),false,'The old account retained a notification scroll after logout')
  await logout()
  console.log('Settings refresh ordering and notification navigation cleanup passed')
  await login(admin);await click('Office Map');await until("document.querySelector('[data-space-id=\"WS-001\"]')");await logout();await screenshot('after-office-logout.png')
  await call('Fetch.enable',{patterns:[{urlPattern:'*/api/parts',requestStage:'Request'}]});await login(admin)
  for(let i=0;i<100&&!paused.length;i++)await wait(100)
  assert(paused.length,'Pending inventory request was not intercepted');await logout()
  await call('Fetch.disable');await screenshot('after-pending-logout.png')
  assert(cancelled.length>0,'Logout did not cancel network work')
  await login(manager);await click('Inventory');await until("[...document.querySelectorAll('h2')].some(h=>h.textContent==='Inventory')");await wait(350)
  assert(!(await evaluate('document.body.innerText')).includes(privateMarker));assert(!(await evaluate('document.body.innerText')).includes('Failed to load parts from backend'),'Canceled initial load must not show a stale error');await screenshot('manager-after-switch.png');await logout()
  await login(member);await click('Inventory');await until("[...document.querySelectorAll('h2')].some(h=>h.textContent==='Inventory')");await wait(350)
  assert(!(await evaluate('document.body.innerText')).includes(privateMarker));assert(!(await evaluate('document.body.innerText')).includes('Failed to load parts from backend'),'Canceled initial load must not show a stale error');assert(!await evaluate("[...document.querySelectorAll('button')].some(b=>b.textContent.trim()==='Workstation Assignments')"));await screenshot('collaborator-after-switch.png');await logout()
  console.log('Office/pending-request logout and Manager/Collaborator user isolation passed')
  async function invalidSession(token){await evaluate(`localStorage.setItem('stockdashboard_token',${JSON.stringify(token)});localStorage.setItem('stockdashboard_user',${JSON.stringify(JSON.stringify(admin.user))})`);await call('Page.reload');await wait(300);await signedOut();assert((await evaluate('document.body.innerText')).includes('session has expired'))}
  await invalidSession(jwt.sign({id:admin.user.id},randomBytes(32).toString('hex'),{expiresIn:'5m'}));await screenshot('invalid-token-login.png')
  await invalidSession(jwt.sign({id:admin.user.id},secret,{expiresIn:-1}));await login(member);await logout()
  assert.deepEqual(securityViolations,[],'Security policy violation across page reloads');assert.deepEqual(await evaluate('window.qaPolicyViolations'),[],'Security policy violation');assert.equal(errors.length,0,`Runtime exceptions: ${errors.join('; ')}`)
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({frontendMode:staticMode?'built frontend with Nginx CSP (Node QA server)':'Vite development',checks:[...(staticMode?['browser registration','inventory image and CRUD','employee profile modal','workspace assignment and meeting creation','analytics charts','PDF and XLSX downloads','no CSP violations across reloads']:[]),'actual Admin login','dashboard and notifications logout','storage cleared','refresh and protected content after logout','Office logout','pending API cancellation','Manager login after logout','Collaborator login and prior-user data isolation','invalid token automatic logout','expired token automatic logout','no unauthorized loop','no runtime exceptions','client-only logout does not revoke issued JWT'],cancelledRequests:cancelled.length,database:'Disposable fixture database removed on completion',trackedOfficeScreenshotsChanged:false},null,2))
  fs.rmSync(path.join(out,'failure.png'),{force:true})
  console.log('Authentication browser regression passed; evidence: artifacts/auth-security')
 }catch(error){if(browserLogs.length)console.error('Browser log errors: '+browserLogs.join('; ').slice(0,1500));if(browserErrors.length)console.error('Browser exception types: '+browserErrors.map(value=>value.split('\n')[0]).join('; '));if(screenshot)try{await screenshot('failure.png')}catch{}throw error}
 finally{
  if(ws){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));await wait(200)}catch{}ws.close()}
  if(chrome){chrome.kill();await wait(200)}
  if(staticServer){staticServer.closeAllConnections();await new Promise(resolve=>staticServer.close(resolve))}
  if(vite){vite.httpServer?.closeAllConnections();await Promise.race([vite.close(),wait(3000)])}
  if(app)await app.close()
  if(created){assert.match(database,/^stock_auth_ui_[a-f0-9]{16}$/);await control.query(`DROP DATABASE "${database}" WITH (FORCE)`)}
  await control.end()
  const allowed=path.resolve(os.tmpdir())+path.sep,resolved=path.resolve(profile)
  if(resolved.startsWith(allowed)&&path.basename(resolved).startsWith('stock-auth-browser-'))try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:2,retryDelay:200})}catch{}
 }
}
main().then(()=>process.exit(0)).catch(error=>{console.error(error.message);process.exit(1)})
