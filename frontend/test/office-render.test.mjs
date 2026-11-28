import {test} from 'node:test'
import assert from 'node:assert/strict'
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {createServer} from 'vite'
import {fileURLToPath} from 'node:url'

test('rendered office components preserve interactions and remove only the redundant profile overview',async t=>{
 const server=await createServer({root:fileURLToPath(new URL('..',import.meta.url)),server:{middlewareMode:true},appType:'custom'})
 try{
  const {WorkspaceMap}=await server.ssrLoadModule('/src/features/office/WorkspaceMap.tsx')
  const {OfficeMapDetails}=await server.ssrLoadModule('/src/features/office/OfficeMapDetails.tsx')
  const {WorkspacePanel,WorkspaceProfileContents}=await server.ssrLoadModule('/src/features/office/WorkspacePanel.tsx')
  const {WorkspaceAssignmentForm}=await server.ssrLoadModule('/src/features/office/WorkspaceAssignmentForm.tsx')
  const {MeetingAvailabilityCalendar}=await server.ssrLoadModule('/src/features/office/MeetingRoomsPage.tsx')
  const {MeetingForm}=await server.ssrLoadModule('/src/features/office/MeetingReservationForms.tsx')
  const {OfficeRequestTable,RequestStatus}=await server.ssrLoadModule('/src/features/office/OfficeRequestTable.tsx')
  const user={id:1,name:'Test Admin',email:'test@example.test',role:'Admin'}
  const apiFetch=async()=>{throw Error('Server render should not fetch')}
  const ws={id:'WS-001',kind:'workstation',x:30,y:75,width:49,height:44,island:'A',enabled:true,assignable:true,version:1}
  await t.test('SVG preserves selectable IDs, keyboard labels and selected state',()=>{
   const html=renderToStaticMarkup(React.createElement(WorkspaceMap,{layout:{workspaces:[ws],meetingRooms:[{id:'S.R3',name:'S.R3',capacity:4,x:620,y:415,width:130,height:130}]},selectedId:'WS-001',zoom:1,status:()=> 'available',matches:()=>true,onSelect:()=>{}}))
   assert.match(html,/data-space-id="WS-001"/);assert.match(html,/aria-pressed="true"/);assert.match(html,/tabindex="0"/);assert.match(html,/class="desk-surface"/)
   assert.match(html,/S.R3, meeting room, 4 people/);assert.match(html,/translate\(620 415\)/)
   assert(!html.includes('Kitchenette'));assert(!html.includes('Stockroom'))
  })
  await t.test('assignment page has no embedded employee profile section or manager dropdown',()=>{
   const html=renderToStaticMarkup(React.createElement(WorkspacePanel,{page:'Workstation Assignments',apiFetch,currentUser:user,workspaces:[ws]}))
   assert(!html.includes('Employee workspace profiles'));assert(!html.includes('Responsible Manager'));assert(!html.includes('Workspace &amp; Equipment'))
   assert(html.includes('Assign or change a workspace'));assert(!html.includes('office-assignment-list'));assert(!html.includes('matching assignments'));assert(html.includes('office-mode-card'))
  })
  await t.test('My Workspace contains no profile card and unlinked submissions are disabled contextually',()=>{
   const html=renderToStaticMarkup(React.createElement(WorkspacePanel,{page:'My Workspace',apiFetch,currentUser:{...user,role:'Collaborator'},workspaces:[ws]}))
   assert(!html.includes('Workspace &amp; Equipment'));assert(!html.includes('No linked employee profile.'))
   const form=renderToStaticMarkup(React.createElement(WorkspaceAssignmentForm,{apiFetch,direct:false,employees:[],workspaces:[ws],employeeId:'',onEmployeeChange:()=>{},onSaved:()=>{},linkReady:false}))
   assert(form.includes('An employee profile must be linked'));assert.match(form,/disabled=""[^>]*>Submit request/)
   assert(form.includes('radiogroup'));assert(form.includes('Indefinite assignment'))
  })
  await t.test('meeting calendar and selectors expose only the allowed window, retaining narrower room hours',()=>{
   const slots=Array.from({length:48},(_,i)=>({startTime:`${String(Math.floor(i/2)).padStart(2,'0')}:${i%2?'30':'00'}`,endTime:`${String(Math.floor((i+1)/2)).padStart(2,'0')}:${(i+1)%2?'30':'00'}`,status:'AVAILABLE',pending:false}))
   const room={id:'S.R2',name:'S.R2',capacity:4,opensAt:'08:00',closesAt:'18:00',active:true}
   const html=renderToStaticMarkup(React.createElement(MeetingAvailabilityCalendar,{calendar:{room,date:'2026-12-01',slots,approved:[],pending:[]},selection:null,busy:false,onSelect:()=>{}}))
   assert.equal((html.match(/class="meeting-slot /g)||[]).length,28)
   assert(html.includes('06:00–06:30'));assert(html.includes('19:30–20:00'));assert(!html.includes('05:30'))
   const form=renderToStaticMarkup(React.createElement(MeetingForm,{rooms:[room],initial:{roomId:'S.R2'},busy:false,onSave:()=>{}}))
   assert(form.includes('<option>08:00</option>'));assert(!form.includes('<option>06:00</option>'));assert(!form.includes('20:30'))
  })
  await t.test('request tables render established status badges, view actions and a professional empty state',()=>{
   const html=renderToStaticMarkup(React.createElement(OfficeRequestTable,{rows:[{id:1,status:'PENDING',name:'Test Employee'}],columns:[{key:'name',label:'Employee',render:r=>r.name},{key:'status',label:'Status',render:r=>React.createElement(RequestStatus,{status:r.status})}],title:'Workspace request inbox',description:'Track requests',actions:()=>React.createElement('button',null,'View details'),rowPrefix:'Workspace Requests'}))
   assert(html.includes('<table'));assert(html.includes('Pending'));assert(!html.includes('>PENDING<'));assert(html.includes('View details'))
   const empty=renderToStaticMarkup(React.createElement(OfficeRequestTable,{rows:[],columns:[],title:'Requests',description:'Track requests',actions:()=>null,rowPrefix:'requests'}))
   assert(empty.includes('No requests yet'));assert(empty.includes('office-empty-state'))
  })
  await t.test('workspace profile content retains equipment and grouped attendance with real identifiers',()=>{
   const profile={employee:{id:1,name:'Test Employee'},current:{workspaceId:'WS-001',mode:'FULL_ONSITE',startDate:'2026-11-23',endDate:null},currentAttendance:'OFFICE',nextOfficeWeek:null,canAssign:true,canRequest:false,history:[],upcoming:[],attendance:[{date:'2026-11-23',status:'OFFICE',workspaceId:'WS-001'}],equipment:[{id:1,quantity:1,expectedReturnDate:'2026-12-01',part:{name:'Inventory laptop',reference:'ASSET-TEST',category:'IT'}}]}
   const html=renderToStaticMarkup(React.createElement(WorkspaceProfileContents,{profile,apiFetch}))
   assert(html.includes('Assigned location'));assert(html.includes('ASSET-TEST'));assert(html.includes('Inventory laptop'));assert(html.includes('Four-week attendance calendar'))
   assert(html.includes('schedule-week'));assert(html.includes('Meeting room reservations'))
  })
  await t.test('meeting sidebar has real hourly integration rather than unrestricted booking chips',()=>{
   const html=renderToStaticMarkup(React.createElement(OfficeMapDetails,{room:{id:'S.R3',name:'S.R3',capacity:4},meeting:{room:{active:true,opensAt:'08:00',closesAt:'18:00',features:[]},slots:[{startTime:'10:00',endTime:'10:30',status:'AVAILABLE'}],approved:[]},selectedDate:'2026-11-23',selectedTime:'10:00',week:false,currentUser:{...user,role:'Collaborator'},apiFetch,onNavigate:()=>{},onClear:()=>{},onConfigured:()=>{},managedEmployees:[],availability:null}))
   assert(html.includes('4 people'));assert(html.includes('Hourly availability'));assert(html.includes('Request a meeting room'))
   assert(!html.includes('Confirm booking'));assert(!html.includes('Morning'));assert(!html.includes('Afternoon'))
  })
 }finally{await server.close()}
})
