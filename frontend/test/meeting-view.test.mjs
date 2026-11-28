import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectMeetingSlots, timeLabel, visibleMeetingSlots, roomTimeOptions, MEETING_START_TIMES, MEETING_END_TIMES } from '../src/features/office/meetingView.ts'
const slots=Array.from({length:8},(_,i)=>({startTime:timeLabel(600+i*30),endTime:timeLabel(630+i*30),status:'AVAILABLE',pending:i===1}))
test('available interval selection supports multi-hour meetings and permits authorized pending slots',()=>{
 assert.deepEqual(selectMeetingSlots(slots,0,null),[0,0])
 assert.deepEqual(selectMeetingSlots(slots,3,[0,0]),[0,3])
 assert.deepEqual(selectMeetingSlots(slots,1,null),[1,1])
})
test('approved and blocked slots cannot be selected or bridged',()=>{
 const busy=slots.map((s,i)=>({...s,status:i===2?'APPROVED':i===4?'BLOCKED':s.status}))
 assert.equal(selectMeetingSlots(busy,2,null),null)
 assert.equal(selectMeetingSlots(busy,4,null),null)
 assert.deepEqual(selectMeetingSlots(busy,3,[0,0]),[3,3])
})


test('time selectors and map/calendar slots share the 06:00-20:00 window',()=>{
 assert.equal(MEETING_START_TIMES.length,28);assert.equal(MEETING_END_TIMES.length,28)
 assert.equal(MEETING_START_TIMES[0],'06:00');assert.equal(MEETING_START_TIMES.at(-1),'19:30')
 assert.equal(MEETING_END_TIMES[0],'06:30');assert.equal(MEETING_END_TIMES.at(-1),'20:00')
 assert.equal(visibleMeetingSlots([{startTime:'05:30',endTime:'06:00'},{startTime:'06:00',endTime:'06:30'},{startTime:'19:30',endTime:'20:00'},{startTime:'20:00',endTime:'20:30'}]).length,2)
 const narrow=roomTimeOptions({opensAt:'09:00',closesAt:'17:00'})
 assert.equal(narrow.starts[0],'09:00');assert.equal(narrow.ends.at(-1),'17:00')
 const wide=roomTimeOptions({opensAt:'04:00',closesAt:'22:00'})
 assert.equal(wide.starts[0],'06:00');assert.equal(wide.ends.at(-1),'20:00')
})
