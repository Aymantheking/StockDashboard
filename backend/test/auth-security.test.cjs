const {test}=require('node:test')
const assert=require('node:assert/strict')
const {randomBytes}=require('node:crypto')
require('reflect-metadata')
const {jwtConfiguration,validateAuthenticationEnvironment}=require('../dist/modules/auth/auth-configuration')
const {adminInitializationInput}=require('../dist/modules/users/admin-initialization')
const {spawnSync}=require('node:child_process')
const path=require('node:path')

test('JWT startup configuration fails closed without leaking invalid values',()=>{
 for(const value of [undefined,'','short','replace-with-a-secure-secret','x'.repeat(64),' '+randomBytes(32).toString('hex')]){
  assert.throws(()=>jwtConfiguration({get:()=>value}),error=>error.message.includes('JWT_SECRET')&&(!value||!error.message.includes(value)))
 }
 const secret=randomBytes(32).toString('hex'),settings=jwtConfiguration({get:()=>secret})
 assert.deepEqual(settings,{secret,algorithm:'HS256',expiresIn:'8h'})
 assert.equal(validateAuthenticationEnvironment({JWT_SECRET:secret}).JWT_SECRET,secret)
})

test('application startup rejects missing JWT configuration before database initialization',()=>{
 const result=spawnSync(process.execPath,['-e',`const {NestFactory}=require('@nestjs/core');const {AppModule}=require('./dist/app.module');NestFactory.create(AppModule,{logger:false,abortOnError:false}).then(()=>{process.exitCode=2}).catch(error=>{process.stderr.write(error.message);process.exitCode=1})`],{cwd:path.resolve(__dirname,'..'),env:{...process.env,JWT_SECRET:'',DB_HOST:'127.0.0.1',DB_PORT:'1'},encoding:'utf8',timeout:10000})
 assert.equal(result.status,1);assert.match(result.stderr,/JWT_SECRET/);assert(!result.stderr.includes('Unable to connect to the database'))
})

test('production startup diagnostics name invalid settings without printing their values',()=>{
 const env={...process.env,NODE_ENV:'production',DB_HOST:'127.0.0.1',DB_PORT:'1',
  DB_USERNAME:'fixture',DB_DATABASE:'fixture',DB_PASSWORD:randomBytes(16).toString('hex'),
  JWT_SECRET:randomBytes(32).toString('hex'),CORS_ORIGIN:'https://fixture.example',TRUSTED_PROXY_CIDRS:''}
 for(const [setting,value] of [['JWT_SECRET','short-startup-fixture'],['DB_PASSWORD','private-short'],['CORS_ORIGIN','invalid-origin-fixture'],['TRUSTED_PROXY_CIDRS','untrusted-proxy-fixture']]){
  const result=spawnSync(process.execPath,['dist/main.js'],{cwd:path.resolve(__dirname,'..'),env:{...env,[setting]:value},encoding:'utf8',timeout:10000})
  assert.equal(result.status,1)
  assert(result.stderr.includes('startup_failed')&&result.stderr.includes(setting))
  assert(!result.stderr.includes(value)&&!result.stdout.includes('database_bootstrap_started'))
 }
})

test('explicit Admin initialization requires complete configuration and bcrypt-safe password length',()=>{
 assert.throws(()=>adminInitializationInput({}),/BOOTSTRAP_ADMIN/)
 const input={BOOTSTRAP_ADMIN_EMAIL:' first@example.test ',BOOTSTRAP_ADMIN_NAME:' First Admin ',BOOTSTRAP_ADMIN_PASSWORD:randomBytes(24).toString('base64url')}
 assert.equal(adminInitializationInput(input).email,'first@example.test')
 for(const password of ['short','Ã©'.repeat(40)])assert.throws(()=>adminInitializationInput({...input,BOOTSTRAP_ADMIN_PASSWORD:password}),/BOOTSTRAP_ADMIN/)
})


test('Admin CLI fails safely before connecting when required initialization settings are absent',()=>{
 const result=spawnSync(process.execPath,[path.resolve(__dirname,'../dist/commands/initialize-admin.js')],{cwd:path.resolve(__dirname,'..'),env:{...process.env,BOOTSTRAP_ADMIN_EMAIL:'',BOOTSTRAP_ADMIN_NAME:'',BOOTSTRAP_ADMIN_PASSWORD:'',DB_HOST:'127.0.0.1',DB_PORT:'1'},encoding:'utf8',timeout:10000})
 assert.equal(result.status,1);assert.match(result.stderr,/Admin initialization failed/);assert.equal(result.stdout,'');assert(!result.stderr.includes('passwordHash'))
})
