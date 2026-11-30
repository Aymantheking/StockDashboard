import {test} from 'node:test'
import assert from 'node:assert/strict'
import {AuthSession,clearStoredSession,readStoredSession,saveStoredSession} from '../src/features/auth/authSession.ts'

function storage(){const values=new Map();return{getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}}
const user={id:1,email:'fixture@example.test',name:'Fixture',role:'Admin'}

test('login storage restores a complete session; logout and corrupt storage fail closed',()=>{
 const s=storage();assert.equal(readStoredSession(s),null)
 saveStoredSession(s,{accessToken:'fixture-token',user});assert.deepEqual(readStoredSession(s),{accessToken:'fixture-token',user})
 clearStoredSession(s);assert.equal(readStoredSession(s),null)
 s.setItem('stockdashboard_user','invalid');s.setItem('stockdashboard_token','stale');assert.equal(readStoredSession(s),null);assert.equal(s.getItem('stockdashboard_token'),null)
})

test('logout aborts in-flight requests, rejects late responses and prevents new background requests',async()=>{
 const original=globalThis.fetch;let finish,signal,calls=0
 globalThis.fetch=(_url,options)=>{calls++;signal=options.signal;return new Promise(resolve=>{finish=resolve})}
 const session=new AuthSession('first-token',()=>assert.fail('Manual logout must not invoke unauthorized'))
 try{
  const request=session.fetch('/api/parts');session.dispose();assert(signal.aborted)
  finish(new Response(JSON.stringify({private:'old user'})))
  await assert.rejects(request,{name:'AbortError'});await assert.rejects(session.fetch('/api/parts'),{name:'AbortError'});assert.equal(calls,1)
 }finally{session.dispose();globalThis.fetch=original}
})

test('simultaneous unauthorized responses end a session once and cannot log out the next user',async()=>{
 const original=globalThis.fetch,resolvers=[];let expired=0
 globalThis.fetch=()=>new Promise(resolve=>resolvers.push(resolve))
 const old=new AuthSession('old',()=>expired++),next=new AuthSession('new',()=>assert.fail('Old 401 affected new user'))
 try{
  const requests=[old.fetch('/api/one'),old.fetch('/api/two')];resolvers[0](new Response('{}',{status:401}));await requests[0]
  resolvers[1](new Response('{}',{status:401}));await assert.rejects(requests[1],{name:'AbortError'});assert.equal(expired,1)
  assert.equal(next.beginRequest().token,'new');old.unauthorized(0);assert.equal(expired,1)
 }finally{old.dispose();next.dispose();globalThis.fetch=original}
})

test('expired JWT signs out without a protected request; effect replay rejects previous-generation responses',async()=>{
 let expired=0;const token=`header.${btoa(JSON.stringify({exp:Math.floor(Date.now()/1000)-1}))}.signature`
 const session=new AuthSession(token,()=>expired++);session.activate();session.activate();assert.equal(expired,1);assert.throws(()=>session.beginRequest(),{name:'AbortError'});session.dispose()
 const replay=new AuthSession('opaque',()=>assert.fail());const first=replay.beginRequest(),firstCheckpoint=replay.checkpoint();replay.dispose();replay.activate();assert(!firstCheckpoint());assert(replay.checkpoint()());assert(first.signal.aborted);assert(!replay.isCurrent(first.generation));assert(!replay.beginRequest().signal.aborted);replay.dispose()
})

test('Fetch combines caller cancellation with logout cancellation and preserves bearer authentication',async()=>{
 const original=globalThis.fetch;let received
 globalThis.fetch=async(_url,options)=>{received=options;return new Response('{}')}
 const session=new AuthSession('current-token',()=>assert.fail()),caller=new AbortController()
 try{await session.fetch('/api/profile',{signal:caller.signal,headers:{'X-Test':'value'}});assert.equal(received.headers.get('Authorization'),'Bearer current-token');assert.equal(received.headers.get('X-Test'),'value');caller.abort();assert(received.signal.aborted)}finally{session.dispose();globalThis.fetch=original}
})

test('Fetch preserves rate-limit messages and binary bodies without retries or session invalidation',async()=>{
 const original=globalThis.fetch;let calls=0,unauthorized=0
 const session=new AuthSession('fixture',()=>unauthorized++)
 try{
  globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({message:['Too many attempts','Try later']}),{status:429,headers:{'Retry-After':'30'}})}
  const limited=await session.fetch('/api/requests',{method:'POST',body:JSON.stringify({quantity:1})});assert.equal(limited.status,429);assert.equal(limited.headers.get('Retry-After'),'30');assert.deepEqual(await limited.json(),{message:['Too many attempts','Try later']});assert.equal(calls,1);assert.equal(unauthorized,0)
  const bytes=new Uint8Array([0,255,42,80]);globalThis.fetch=async()=>new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}})
  assert.deepEqual(new Uint8Array(await(await session.fetch('/export')).arrayBuffer()),bytes)
 }finally{session.dispose();globalThis.fetch=original}
})
