import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterAssignments, assignmentStatus, monday, shiftDate, hasLinkedWorkspaceProfile } from '../src/features/office/workspaceView.ts'
const employees = [{id:1,name:'Collaborator A',division:'Division 1'},{id:2,name:'Collaborator B',division:'Division 2'}]
const full = (id, employeeId, workspaceId, startDate, endDate = null) => ({id,employeeId,workspaceId,startDate,endDate,mode:'FULL_ONSITE',cancelled:false})
const assignments = [full(1,1,'WS-012','2026-11-09'), {...full(2,2,'WS-013','2026-12-01'),mode:'HYBRID'}, full(3,1,'B.3','2026-01-01','2026-01-31'), {...full(4,2,'WS-014','2026-11-09'),cancelled:true}]
const filters = { search:'',division:'',mode:'',from:'',to:'',status:'CURRENT' }
const select = changes => filterAssignments(assignments,employees,{...filters,...changes},'2026-11-16').map(a=>a.id)
test('assignment list defaults to active and upcoming; history remains filterable',()=>{
 assert.deepEqual(select({}),[1,2]); assert.deepEqual(select({status:'ENDED'}),[3]); assert.deepEqual(select({status:'CANCELLED'}),[4])
 assert.equal(assignmentStatus(assignments[0],'2026-11-16'),'ACTIVE')
})
test('search supports employee names and workstation IDs with division/mode filters',()=>{
 assert.deepEqual(select({search:'  collaborator b  '}),[2]); assert.deepEqual(select({search:'ws-012'}),[1])
 assert.deepEqual(select({division:'Division 2',mode:'HYBRID'}),[2]); assert.deepEqual(select({division:'Division 1',mode:'HYBRID'}),[])
})
test('inclusive date filtering handles indefinite assignments and boundary dates',()=>{
 assert.deepEqual(select({from:'2099-01-01'}),[1,2])
 assert.deepEqual(select({status:'ALL',from:'2026-01-31',to:'2026-01-31'}),[3])
 assert.deepEqual(select({status:'ALL',from:'2026-02-01',to:'2026-02-01'}),[])
})
test('map date/week navigation and reference Mondays cross year boundaries deterministically',()=>{
 assert.equal(monday('2027-01-01'),'2026-12-28'); assert.equal(shiftDate('2026-12-28',7),'2027-01-04')
})


test('request eligibility requires exactly one existing authenticated employee link',()=>{
 assert.equal(hasLinkedWorkspaceProfile([],'member@example.test'),false)
 assert.equal(hasLinkedWorkspaceProfile([{email:'other@example.test'}],'member@example.test'),false)
 assert.equal(hasLinkedWorkspaceProfile([{email:'MEMBER@example.test'}],'member@example.test'),true)
 assert.equal(hasLinkedWorkspaceProfile([{email:'member@example.test'},{email:'MEMBER@example.test'}],'member@example.test'),false)
})
