const {test}=require('node:test'),assert=require('node:assert/strict')
require('reflect-metadata')
const {findOrCreateInventoryEmployee}=require('../dist/modules/collaborators/inventory-employee')
const {notificationEntities}=require('../dist/modules/notifications/notification-input')

const user={id:8,name:'Synthetic',email:' Mixed@SCALIAN.COM ',role:'Collaborator',group:'Group 2'}
function repository(matches=[]){const writes=[];return{writes,createQueryBuilder:()=>({where(){return this},getMany:async()=>matches}),create:input=>({...input}),save:async input=>{writes.push(input);return{id:91,...input}}}}

test('inventory creation retains the caller division/role policy and canonical email',async()=>{
 const r=repository(),employee=await findOrCreateInventoryEmployee(r,user,'Division 1','Collaborator')
 assert.deepEqual(employee,{id:91,name:'Synthetic',email:'mixed@scalian.com',division:'Division 1',group:'Group 2',role:'Collaborator'})
 assert.equal(r.writes.length,1)
})
test('an existing inventory employee retains stable identity and reporting/history fields without writes',async()=>{
 const existing={id:4,email:'mixed@scalian.com',division:'Division 1',group:'Group 4',role:'Engineer',rating:3,responsibleManagerId:9},r=repository([existing]),before=structuredClone(existing)
 assert.equal(await findOrCreateInventoryEmployee(r,user,'Division 1','Collaborator'),existing)
 assert.deepEqual(existing,before);assert.deepEqual(r.writes,[])
})
test('inventory department mismatch and ambiguous identities reject without writes or reassignment',async()=>{
 const cases = [
  { matches: [{ id: 1, division: 'Division 2' }], status: 403 },
  { matches: [{ id: 1 }, { id: 2 }], status: 409 },
 ]
 for (const { matches, status } of cases) {
  const r = repository(matches), before = structuredClone(matches)
  await assert.rejects(findOrCreateInventoryEmployee(r,user,'Division 1','Collaborator'), error => error.getStatus() === status)
  assert.deepEqual(matches,before)
  assert.deepEqual(r.writes,[])
 }
})
test('inventory missing optional profile fields preserves the established caller fallback values',async()=>{
 const r=repository(),value=await findOrCreateInventoryEmployee(r,{...user,name:'',group:undefined},'Admin','Collaborator')
 assert.equal(value.name,user.email);assert.equal(value.group,'Group 1');assert.equal(value.role,'Collaborator');assert.equal(value.division,'Admin')
})
test('notification construction deduplicates in order, preserves content/targets and never persists independently',()=>{
 const r={create:input=>({...input}),save:()=>assert.fail('Construction must not persist')}
 const input={title:'Synthetic title',message:'Exact message',type:'WorkspaceChanged',targetPage:'Workspace Requests',targetId:3,isActionable:true}
 const before=structuredClone(input),result=notificationEntities(r,[2,1,2],input)
 assert.deepEqual(result,[2,1].map(recipientUserId=>({recipientUserId,...input,targetSection:null})))
 assert.deepEqual(input,before);assert.deepEqual(notificationEntities(r,[],input),[])
 assert.deepEqual(notificationEntities(r,[1],{...input,targetId:0,isActionable:undefined,targetSection:''})[0],{...input,recipientUserId:1,targetId:null,isActionable:false,targetSection:null})
})
