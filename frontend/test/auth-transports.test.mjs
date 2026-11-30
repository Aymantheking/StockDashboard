import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {fileURLToPath} from 'node:url'
import {createServer as createHttpServer} from 'node:http'
import {AuthSession} from '../src/features/auth/authSession.ts'

test('real Axios session adapter isolates old responses and Header never forwards the click event',async t=>{
 const server=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
 try{
  const {apiClient,configureApiClient}=await server.ssrLoadModule('/src/services/api/client.ts')
  await t.test('concurrent Axios 401 responses invalidate once; new-user requests use only the new token',async()=>{
   let calls=0;const old=new AuthSession('old-fixture',()=>calls++),next=new AuthSession('new-fixture',()=>assert.fail('old response affected next user'))
   const pending=[];apiClient.defaults.adapter=config=>new Promise((resolve,reject)=>pending.push({config,resolve,reject}))
   const release=configureApiClient(old)
   try{
    const requests=[apiClient.get('/one').catch(e=>e),apiClient.get('/two').catch(e=>e)]
    assert.equal(pending.length,2);assert.equal(pending[0].config.headers.Authorization,'Bearer old-fixture')
    pending[0].reject({isAxiosError:true,config:pending[0].config,response:{status:401}});await requests[0]
    assert.equal(calls,1);assert(pending[1].config.signal.aborted)
    configureApiClient(next);pending[1].reject({isAxiosError:true,config:pending[1].config,response:{status:401}});await requests[1];assert.equal(calls,1)
    apiClient.defaults.adapter=async config=>({data:config.headers.Authorization,status:200,statusText:'OK',headers:{},config})
    assert.equal((await apiClient.get('/new-user')).data,'Bearer new-fixture')
   }finally{release();old.dispose();next.dispose();configureApiClient(next)();}
  })
  await t.test('Axios stops new unauthenticated/background work and rejects stale successful responses',async()=>{
   const old=new AuthSession('old',()=>assert.fail()),release=configureApiClient(old);let finish
   apiClient.defaults.adapter=config=>new Promise(resolve=>{finish=()=>resolve({data:'old private data',status:200,statusText:'OK',headers:{},config})})
   const request=apiClient.get('/private').catch(e=>e);old.dispose();release();finish();const error=await request;assert(error.__CANCEL__)
   await assert.rejects(apiClient.get('/blocked'));old.dispose()
  })
  await t.test('Axios retains error identity, caller cancellation and binary response mode at the shared boundary',async()=>{
   const session=new AuthSession('binary-fixture',()=>assert.fail('429 must not end session')),release=configureApiClient(session)
   try{
    const {endpoints}=await server.ssrLoadModule('/src/shared/api/endpoints.ts');assert.equal(endpoints.parts,apiClient.defaults.baseURL+'/parts')
    const controller=new AbortController(),bytes=new Uint8Array([0,255,42]).buffer;let signal
    apiClient.defaults.adapter=async config=>{signal=config.signal;assert.equal(config.responseType,'arraybuffer');assert.equal(config.headers.Authorization,'Bearer binary-fixture');return{data:bytes,status:200,statusText:'OK',headers:{},config}}
    assert.equal((await apiClient.get('/export',{responseType:'arraybuffer',signal:controller.signal})).data,bytes);controller.abort();assert(signal.aborted)
    const failure={isAxiosError:true,response:{status:429,data:{message:['Too many attempts']}}};apiClient.defaults.adapter=async config=>{failure.config=config;throw failure}
    await assert.rejects(apiClient.post('/mutation',{quantity:1}),error=>error===failure);assert(session.isCurrent(0))
   }finally{release();session.dispose()}
  })
  await t.test('real HTTP Axios settlement keeps validateStatus, business errors and cancellation semantics',async()=>{
   let requests=0,invalidations=0
   const http=createHttpServer((req,res)=>{requests++;assert.equal(req.headers.authorization,'Bearer wire-fixture');const status=Number(req.url.split('/').at(-1))||200;const send=()=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Retry-After':'17'});res.end(JSON.stringify({message:['Business failure',String(status)]}))}};if(req.url.startsWith('/slow/')){const timer=setTimeout(send,150);res.on('close',()=>clearTimeout(timer))}else send()})
   await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));const url='http://127.0.0.1:'+http.address().port,session=new AuthSession('wire-fixture',()=>invalidations++),release=configureApiClient(session),previous=apiClient.defaults.adapter
   apiClient.defaults.adapter='http'
   try{
    const accepted=await apiClient.get(url+'/401',{validateStatus:()=>true});assert.equal(accepted.status,401);assert.equal(invalidations,0);assert(session.isCurrent(0))
    for(const status of [403,409,429])await assert.rejects(apiClient.post(url+'/'+status,{quantity:1}),error=>{assert.equal(error.response.status,status);assert.equal(error.response.headers['retry-after'],'17');assert.deepEqual(error.response.data.message,['Business failure',String(status)]);return true})
    assert.equal(requests,4);assert.equal(invalidations,0)
    const caller=new AbortController(),pending=apiClient.get(url+'/slow/200',{signal:caller.signal});setTimeout(()=>caller.abort(),10);await assert.rejects(pending,error=>Boolean(error.__CANCEL__));assert(session.isCurrent(0))
    const canceled=apiClient.get(url+'/slow/200');setTimeout(()=>session.dispose(),10);await assert.rejects(canceled,error=>Boolean(error.__CANCEL__))
   }finally{apiClient.defaults.adapter=previous;release();session.dispose();http.closeAllConnections();await new Promise(resolve=>http.close(resolve))}
  })
  await t.test('API base configuration preserves defaults, same-origin and custom trailing-slash inputs',async()=>{
   const previous=process.env.VITE_API_URL
   try{for(const [value,expected] of [['','http://localhost:3000/api'],['/api///','/api'],['https://gateway.example.invalid/custom/api///','https://gateway.example.invalid/custom/api']]){
    process.env.VITE_API_URL=value
    const isolated=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),envFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false},appType:'custom'})
    try{const {apiClient:client}=await isolated.ssrLoadModule('/src/services/api/client.ts'),{endpoints}=await isolated.ssrLoadModule('/src/shared/api/endpoints.ts');assert.equal(client.defaults.baseURL,expected);assert.equal(endpoints.parts,expected+'/parts')}finally{await isolated.close()}
   }}finally{if(previous===undefined)delete process.env.VITE_API_URL;else process.env.VITE_API_URL=previous}
  })
  await t.test('Header logout invokes a no-argument callback even when React provides an event',async()=>{
   const {Header}=await server.ssrLoadModule('/src/app/layout/Header.tsx');let argumentsReceived
   const root=Header({currentUser:{id:1,name:'QA',role:'Admin'},notificationCount:0,onToggleNotifications:()=>{},onNavigateHome:()=>{},onLogout:(...args)=>{argumentsReceived=args}})
   function find(node){if(!node||typeof node!=='object')return null;if(node.props?.['aria-label']==='Logout')return node;for(const child of [node.props?.children].flat(Infinity)){const found=find(child);if(found)return found}return null}
   const button=find(root);assert(button);button.props.onClick({type:'click',nativeEvent:{}});assert.deepEqual(argumentsReceived,[])
  })
 }finally{await server.close()}
})
