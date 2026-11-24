import { test } from 'node:test'
import assert from 'node:assert/strict'
import { selectMeetingSlots, timeLabel } from '../src/features/office/meetingView.ts'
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
