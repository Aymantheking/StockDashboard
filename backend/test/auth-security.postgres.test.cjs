const {test}=require('node:test')
const assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
const {Client}=require('pg')
require('reflect-metadata')
require('dotenv').config({quiet:true})
const {DataSource}=require('typeorm')
const {NestFactory}=require('@nestjs/core')
const jwt=require('jsonwebtoken'),bcrypt=require('bcryptjs')

test('isolated authentication, explicit bootstrap and existing-account preservation',{timeout:120000},async t=>{
 const connection={host:process.env.DB_HOST||'localhost',port:Number(process.env.DB_PORT||5432),user:process.env.DB_USERNAME||'postgres',password:process.env.DB_PASSWORD||'postgres',database:process.env.DB_DATABASE||'stock_dashboard',connectionTimeoutMillis:3000}
 const database=`stock_auth_test_${randomBytes(8).toString('hex')}`,control=new Client(connection)
 let app,created=false
 try{
  await control.connect();await control.query(`CREATE DATABASE "${database}"`);created=true
  const secret=randomBytes(32).toString('hex')
  process.env.DB_DATABASE=database;process.env.DB_SYNCHRONIZE='true';process.env.NODE_ENV='test';process.env.JWT_SECRET=secret
  const {AppModule}=require('../dist/app.module'),{User}=require('../dist/modules/users/user.entity')
  const {initializeFirstAdmin}=require('../dist/modules/users/admin-initialization')
  async function start(){app=await NestFactory.create(AppModule,{logger:false,abortOnError:false});app.setGlobalPrefix('api');await app.listen(0,'127.0.0.1');return app.get(DataSource)}
  let source=await start(),admin,password=randomBytes(24).toString('base64url')
  const input={BOOTSTRAP_ADMIN_EMAIL:'first-admin@example.test',BOOTSTRAP_ADMIN_NAME:'First Admin',BOOTSTRAP_ADMIN_PASSWORD:password}
  await t.test('startup creates no account; missing explicit bootstrap configuration changes nothing',async()=>{
   assert.equal(await source.manager.count(User),0)
   await assert.rejects(initializeFirstAdmin(source,{}),/BOOTSTRAP_ADMIN/)
   assert.equal(await source.manager.count(User),0)
  })
  await t.test('first Admin command is concurrent-safe, idempotent and securely hashes the supplied password',async()=>{
   const results=await Promise.all([initializeFirstAdmin(source,input),initializeFirstAdmin(source,input)])
   assert.equal(results.filter(r=>r.created).length,1)
   admin=await source.manager.findOneByOrFail(User,{email:input.BOOTSTRAP_ADMIN_EMAIL})
   assert.equal(admin.role,'Admin');assert.equal(admin.emailVerificationStatus,'Verified')
   assert.notEqual(admin.passwordHash,password);assert(await bcrypt.compare(password,admin.passwordHash));assert.equal(bcrypt.getRounds(admin.passwordHash),10)
   assert.deepEqual(await initializeFirstAdmin(source,{...input,BOOTSTRAP_ADMIN_PASSWORD:randomBytes(24).toString('base64url')}),{created:false})
   assert.equal((await source.manager.findOneByOrFail(User,{id:admin.id})).passwordHash,admin.passwordHash)
  })
  async function api(method,path,body,token){const r=await fetch(`${await app.getUrl()}/api${path}`,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});return{status:r.status,body:await r.json()}}
  let login
  await t.test('login accepts existing credentials, signs the unchanged role payload and preserves eight-hour expiry',async()=>{
   login=await api('POST','/auth/login',{email:admin.email,password})
   assert.equal(login.status,201);assert.equal(login.body.user.role,'Admin');assert.equal(login.body.user.passwordHash,undefined)
   const payload=jwt.verify(login.body.accessToken,secret,{algorithms:['HS256']})
   assert.equal(payload.id,admin.id);assert.equal(payload.role,'Admin');assert.equal(payload.exp-payload.iat,8*3600)
   assert.equal((await api('GET','/auth/profile',null,login.body.accessToken)).status,200)
   assert.equal((await api('POST','/auth/login',{email:admin.email,password:'incorrect'})).status,401)
  })
  await t.test('wrong-key, expired and incompatible-algorithm tokens are rejected; missing authentication is rejected',async()=>{
   for(const token of [jwt.sign({id:admin.id},randomBytes(32).toString('hex')),jwt.sign({id:admin.id},secret,{expiresIn:-1}),jwt.sign({id:admin.id},secret,{algorithm:'HS384'})])assert.equal((await api('GET','/auth/profile',null,token)).status,401)
   assert.equal((await api('GET','/auth/profile')).status,401)
  })
  let manager,member
  await t.test('Admin, Manager and Collaborator guards and registration verification rules remain authoritative',async()=>{
   async function account(name,role){return source.manager.save(User,source.manager.create(User,{name,email:`${name}@example.test`,passwordHash:await bcrypt.hash(randomBytes(24).toString('hex'),4),role,division:'Division 1',group:'Group 1',managedDivision:role==='Inventory Manager'?'Division 1':null,emailVerificationStatus:'Verified'}))}
   manager=await account('auth-manager','Inventory Manager');member=await account('auth-member','Collaborator')
   assert.equal((await api('GET','/users',null,login.body.accessToken)).status,200)
   for(const account of [manager,member]){
    const token=jwt.sign({id:account.id,role:'Admin'},secret,{expiresIn:'5m'})
    assert.equal((await api('GET','/users',null,token)).status,403)
    assert.equal((await api('GET','/parts',null,token)).status,200)
    assert.equal((await api('GET','/auth/profile',null,token)).body.role,account.role)
   }
   const registration=await api('POST','/auth/register',{name:'Registration fixture',email:'auth-register@scalian.com',password:randomBytes(24).toString('hex'),division:'Division 1',group:'Group 1',role:'Admin'})
   assert.equal(registration.status,201);assert.equal(registration.body.accessToken,'');assert.equal(registration.body.user.role,'Collaborator');assert.equal(registration.body.user.emailVerificationStatus,'Pending')
  })
  await t.test('restart in production leaves every existing account, password and assignment unchanged',async()=>{
   // Legacy email and missing manager assignment must not be rewritten at boot.
   await source.manager.update(User,{id:manager.id},{email:'legacy-manager@bertrandt.com',managedDivision:null})
   const before=JSON.stringify(await source.manager.find(User,{order:{id:'ASC'}}))
   await app.close();app=null;process.env.NODE_ENV='production';process.env.DB_SYNCHRONIZE='false'
   source=await start()
   assert.equal(JSON.stringify(await source.manager.find(User,{order:{id:'ASC'}})),before)
   assert.equal((await api('GET','/auth/profile',null,login.body.accessToken)).status,200)
   assert.deepEqual(await initializeFirstAdmin(source,input),{created:false})
  })
  await t.test('a removed Admin is not recreated on restart or by first-install initialization with other users present',async()=>{
   // Deletion is confined to this disposable test fixture.
   await source.manager.delete(User,{id:admin.id});await app.close();app=null;source=await start()
   assert.equal(await source.manager.countBy(User,{id:admin.id}),0)
   assert.deepEqual(await initializeFirstAdmin(source,input),{created:false})
   assert.equal((await api('GET','/auth/profile',null,login.body.accessToken)).status,401)
  })
 }finally{
  if(app)await app.close()
  if(created){assert.match(database,/^stock_auth_test_[a-f0-9]{16}$/);await control.query(`DROP DATABASE "${database}" WITH (FORCE)`)}
  await control.end()
 }
})
