// Authentication browser regression. Only a disposable DB/profile is mutated.
// No credentials, JWTs or password hashes are written to logs or evidence.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),net=require('node:net')
const {createRequire}=require('node:module'),{pathToFileURL}=require('node:url'),{randomBytes}=require('node:crypto'),{spawn}=require('node:child_process'),assert=require('node:assert/strict')
const root=path.resolve(__dirname,'..'),backend=createRequire(path.join(root,'backend/package.json'))
backend('reflect-metadata');backend('dotenv').config({path:path.join(root,'backend/.env'),quiet:true})
const {Client}=backend('pg'),{DataSource}=backend('typeorm'),{NestFactory}=backend('@nestjs/core'),jwt=backend('jsonwebtoken'),bcrypt=backend('bcryptjs')
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function port(){const s=net.createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p}

async function main(){
 const database=`stock_auth_ui_${randomBytes(8).toString('hex')}`,control=new Client({host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard',connectionTimeoutMillis:3000})
 const out=path.join(root,'artifacts/auth-security'),profile=fs.mkdtempSync(path.join(os.tmpdir(),'stock-auth-browser-'))
 fs.mkdirSync(out,{recursive:true})
 let app,vite,chrome,ws,created=false,screenshot
 try{
  await control.connect();await control.query(`CREATE DATABASE "${database}"`);created=true
  const secret=randomBytes(32).toString('hex')
  process.env.DB_DATABASE=database;process.env.DB_SYNCHRONIZE='true';process.env.NODE_ENV='test';process.env.JWT_SECRET=secret
  const {AppModule}=backend(path.join(root,'backend/dist/app.module'))
  app=await NestFactory.create(AppModule,{logger:false,abortOnError:false});app.setGlobalPrefix('api');app.enableCors({origin:true});await app.listen(0,'127.0.0.1')
  const m=app.get(DataSource).manager,{User}=backend(path.join(root,'backend/dist/modules/users/user.entity')),{Collaborator}=backend(path.join(root,'backend/dist/modules/collaborators/collaborator.entity')),{Part}=backend(path.join(root,'backend/dist/modules/parts/part.entity'))
  const {UsersService}=backend(path.join(root,'backend/dist/modules/users/users.service'))
  assert.equal(await m.count(User),0,'Startup must not seed accounts')
  async function identity(name,role,managerId=null){const password=randomBytes(24).toString('base64url');const u=await m.save(User,m.create(User,{name,email:`${name.toLowerCase().replaceAll(' ','-')}@example.test`,passwordHash:await bcrypt.hash(password,4),role,division:role==='Admin'?'Admin':'Division 1',group:'Group 1',managedDivision:role==='Inventory Manager'?'Division 1':null,emailVerificationStatus:'Verified'}));await m.save(Collaborator,m.create(Collaborator,{name,email:u.email,role,division:u.division,group:'Group 1',responsibleManagerId:managerId}));return{user:app.get(UsersService).toPublicUser(u),password}}
  const admin=await identity('QA Security Admin','Admin'),manager=await identity('QA Security Manager','Inventory Manager'),member=await identity('QA Security Member','Collaborator',manager.user.id)
  const privateMarker='QA previous account private stock'
  await m.save(Part,m.create(Part,{name:privateMarker,category:'Tools',reference:'QA-AUTH-PRIVATE',assignedDivision:'Division 2',location:'Office',totalQuantity:1,availableQuantity:1,quantity:1}))
  process.env.VITE_API_URL=`${await app.getUrl()}/api`
  const {createServer}=await import(pathToFileURL(path.join(root,'frontend/node_modules/vite/dist/node/index.js')).href)
  vite=await createServer({root:path.join(root,'frontend'),server:{host:'127.0.0.1',port:0}});await vite.listen();const url=vite.resolvedUrls.local[0],debug=await port()
  chrome=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-gpu','--in-process-gpu','--no-sandbox','--disable-background-networking','--no-first-run',`--remote-debugging-port=${debug}`,`--user-data-dir=${profile}`,'about:blank'],{windowsHide:true,stdio:'ignore'})
  let version;for(let i=0;i<100;i++){try{version=await(await fetch(`http://127.0.0.1:${debug}/json/version`)).json();break}catch{await wait(100)}}
  assert(version,'Chrome unavailable');ws=new WebSocket(version.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject})
  let nextId=1;const pending=new Map(),errors=[],requests=[],paused=[],cancelled=[]
  ws.onmessage=e=>{const msg=JSON.parse(e.data);if(msg.id){const item=pending.get(msg.id);if(item){pending.delete(msg.id);msg.error?item.reject(Error(msg.error.message)):item.resolve(msg.result)}}else if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);else if(msg.method==='Network.requestWillBeSent'&&msg.params.request.url.includes('/api/'))requests.push({id:msg.params.requestId,path:new URL(msg.params.request.url).pathname});else if(msg.method==='Fetch.requestPaused')paused.push(msg.params.requestId);else if(msg.method==='Network.loadingFailed'&&msg.params.canceled)cancelled.push(msg.params.requestId)}
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=nextId++,timer=setTimeout(()=>{pending.delete(id);reject(Error(`CDP timeout: ${method}`))},15000);pending.set(id,{resolve:r=>{clearTimeout(timer);resolve(r)},reject:e=>{clearTimeout(timer);reject(e)}});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))})
  const target=await send('Target.createTarget',{url:'about:blank'}),attached=await send('Target.attachToTarget',{targetId:target.targetId,flatten:true})
  const call=(method,params={})=>send(method,params,attached.sessionId)
  await call('Page.enable');await call('Runtime.enable');await call('Network.enable');await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false})
  const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value}
  async function until(expression){for(let i=0;i<100;i++){if(await evaluate(`Boolean(${expression})`))return;await wait(100)}throw Error(`Timed out: ${expression}`)}
  async function click(text){assert(await evaluate(`(()=>{const b=[...document.querySelectorAll('button')].filter(b=>b.textContent.trim()===${JSON.stringify(text)}).at(-1);b?.click();return !!b})()`),`Missing button ${text}`)}
  screenshot=async name=>{const r=await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});fs.writeFileSync(path.join(out,name),Buffer.from(r.data,'base64'))}
  async function login(account){await until("document.querySelector('input[type=email]')");await evaluate(`(()=>{const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;const e=document.querySelector('input[type=email]'),p=document.querySelector('input[type=password]');set.call(e,${JSON.stringify(account.user.email)});e.dispatchEvent(new Event('input',{bubbles:true}));set.call(p,${JSON.stringify(account.password)});p.dispatchEvent(new Event('input',{bubbles:true}))})()`);await click('Login');await until(`document.querySelector('[aria-label=Logout]') && document.body.innerText.includes(${JSON.stringify(account.user.name)})`)}
  async function signedOut(){await until("document.querySelector('input[type=email]') && !document.querySelector('[aria-label=Logout]')");assert(await evaluate("!localStorage.getItem('stockdashboard_token')&&!localStorage.getItem('stockdashboard_user')"));await wait(350);const count=requests.length;await wait(250);assert.equal(requests.length,count,'Background API requests continued after logout');assert(!await evaluate("!!document.querySelector('.office-map')"))}
  async function logout(){await evaluate("document.querySelector('[aria-label=Logout]').click()");await signedOut()}
  await call('Page.navigate',{url});await login(admin)
  const oldToken=await evaluate("localStorage.getItem('stockdashboard_token')")
  await evaluate("document.querySelector('[title=Notifications]').click()");await wait(100);await logout();await screenshot('after-dashboard-logout.png')
  const oldTokenResponse=await fetch(`${await app.getUrl()}/api/auth/profile`,{headers:{Authorization:`Bearer ${oldToken}`}});assert.equal(oldTokenResponse.status,200,'Logout is client-only; do not claim server revocation')
  await call('Page.reload');await signedOut()
  await call('Page.navigate',{url:url+'?page=Office%20Map'});await signedOut()
  console.log('Dashboard/notifications logout, refresh and protected-content checks passed')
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
  assert.equal(errors.length,0,`Runtime exceptions: ${errors.join('; ')}`)
  fs.writeFileSync(path.join(out,'verification.json'),JSON.stringify({checks:['actual Admin login','dashboard and notifications logout','storage cleared','refresh and protected content after logout','Office logout','pending API cancellation','Manager login after logout','Collaborator login and prior-user data isolation','invalid token automatic logout','expired token automatic logout','no unauthorized loop','no runtime exceptions','client-only logout does not revoke issued JWT'],cancelledRequests:cancelled.length,database:'Disposable fixture database removed on completion',trackedOfficeScreenshotsChanged:false},null,2))
  fs.rmSync(path.join(out,'failure.png'),{force:true})
  console.log('Authentication browser regression passed; evidence: artifacts/auth-security')
 }catch(error){if(screenshot)try{await screenshot('failure.png')}catch{}throw error}
 finally{
  if(ws){try{ws.send(JSON.stringify({id:999999,method:'Browser.close'}));await wait(200)}catch{}ws.close()}
  if(chrome){chrome.kill();await wait(200)}
  if(vite){vite.httpServer?.closeAllConnections();await Promise.race([vite.close(),wait(3000)])}
  if(app)await app.close()
  if(created){assert.match(database,/^stock_auth_ui_[a-f0-9]{16}$/);await control.query(`DROP DATABASE "${database}" WITH (FORCE)`)}
  await control.end()
  const allowed=path.resolve(os.tmpdir())+path.sep,resolved=path.resolve(profile)
  if(resolved.startsWith(allowed)&&path.basename(resolved).startsWith('stock-auth-browser-'))try{fs.rmSync(resolved,{recursive:true,force:true,maxRetries:2,retryDelay:200})}catch{}
 }
}
main().then(()=>process.exit(0)).catch(error=>{console.error(error.message);process.exit(1)})
