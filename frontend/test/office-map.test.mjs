import {test} from 'node:test'
import assert from 'node:assert/strict'
import {occupancyStatistics,workspaceMapStatus,meetingMapStatus,matchesMapSpace,mapZoom,workspaceActions,calendarWeeks} from '../src/features/office/officeMapView.ts'
const desk=(id,extra={})=>({id,kind:'workstation',enabled:true,assignable:true,x:0,y:0,width:49,height:44,...extra})
const free={occupied:false,occupants:[],occupiedDates:[],periodDays:7}
const partial={...free,occupied:true,occupiedDates:['2026-11-23','2026-11-24']}
test('statistics count the configured 80 desks only, including partial weeks without inventing loading availability',()=>{
 const desks=Array.from({length:80},(_,i)=>desk(`WS-${String(i+1).padStart(3,'0')}`,i===79?{enabled:false}:{}))
 const all=[...desks,desk('B.6',{kind:'office'})]
 const occupancy=Object.fromEntries(all.map(w=>[w.id,free]));occupancy['WS-001']=partial;occupancy['B.6']=partial
 assert.deepEqual(occupancyStatistics(all,occupancy),{available:78,occupied:1,blocked:1,partial:1,total:80,percentage:1})
 assert.equal(occupancyStatistics(all,null),null);assert.equal(occupancyStatistics(all,{}),null)
 assert.equal(workspaceMapStatus(desks[0],partial),'partial')
 // Disabled workspaces with real occupants still count as occupied, not twice.
 assert.equal(workspaceMapStatus(desks[79],partial),'partial')
})
test('search and filters combine without exposing identities or fabricating room statuses',()=>{
 const w=desk('WS-012'),room={id:'MR1',name:'Meeting Room 1',capacity:14}
 assert(matchesMapSpace(w,'available',' ws-012 ','available'))
 assert(!matchesMapSpace(w,'occupied','','available'))
 assert(matchesMapSpace(w,'partial','','occupied'))
 assert(matchesMapSpace(room,'available','meeting room','meeting'))
 assert(!matchesMapSpace(w,'available','','meeting'))
 assert.equal(meetingMapStatus(undefined,'10:00'),'unknown')
 assert.equal(meetingMapStatus({room:{active:true},slots:[{startTime:'10:00',status:'APPROVED'}]},'10:00'),'occupied')
})
test('zoom bounds and role actions preserve assignment/private-office restrictions',()=>{
 assert.equal(mapZoom(.1),.7);assert.equal(mapZoom(5),2);assert.equal(mapZoom(.999),1)
 assert(workspaceActions('Admin','office',true).assign)
 assert(!workspaceActions('Inventory Manager','office',true).assign)
 assert(workspaceActions('Inventory Manager','workstation',true).assign)
 assert(!workspaceActions('Collaborator','workstation',true).assign)
 assert(workspaceActions('Collaborator','workstation',true).request)
 assert(!workspaceActions('Admin','workstation',false).assign)
})
test('calendar groups backend attendance by Monday and retains hybrid, unassigned and conflict states exactly',()=>{
 const days=[{date:'2026-11-29',status:'OFFICE'},{date:'2026-11-30',status:'REMOTE'},{date:'2026-12-01',status:'UNASSIGNED'},{date:'2026-12-02',status:'CONFLICT'}]
 const weeks=calendarWeeks(days)
 assert.deepEqual(weeks.map(w=>w.monday),['2026-11-23','2026-11-30'])
 assert.equal(weeks[0].days[6].status,'OFFICE');assert.equal(weeks[1].days[0].status,'REMOTE')
 assert.equal(weeks.flatMap(w=>w.days).filter(Boolean).length,4)
})
