import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {fileURLToPath} from 'node:url'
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
  await t.test('Header logout invokes a no-argument callback even when React provides an event',async()=>{
   const {Header}=await server.ssrLoadModule('/src/app/layout/Header.tsx');let argumentsReceived
   const root=Header({currentUser:{id:1,name:'QA',role:'Admin'},notificationCount:0,onToggleNotifications:()=>{},onNavigateHome:()=>{},onLogout:(...args)=>{argumentsReceived=args}})
   function find(node){if(!node||typeof node!=='object')return null;if(node.props?.['aria-label']==='Logout')return node;for(const child of [node.props?.children].flat(Infinity)){const found=find(child);if(found)return found}return null}
   const button=find(root);assert(button);button.props.onClick({type:'click',nativeEvent:{}});assert.deepEqual(argumentsReceived,[])
  })
 }finally{await server.close()}
})
