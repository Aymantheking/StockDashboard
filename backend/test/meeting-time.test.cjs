const { test } = require('node:test')
const assert = require('node:assert/strict')
const { minutes, period, localInstant, localParts, intersects } = require('../dist/modules/meeting-rooms/meeting-time')
const { reservationDto, roomDto } = require('../dist/modules/meeting-rooms/meeting.dto')
test('meeting periods validate half-hour increments and half-open boundaries',()=>{
  const a=period({date:'2026-11-20',startTime:'10:00',endTime:'11:00'})
  assert.equal(a.startAt.toISOString(),'2026-11-20T09:00:00.000Z')
  assert.equal(intersects(a,period({date:'2026-11-20',startTime:'11:00',endTime:'12:00'})),false)
  assert(intersects(a,period({date:'2026-11-20',startTime:'10:30',endTime:'11:30'})))
  assert.equal(minutes('24:00',true),1440)
  for(const time of ['10:15','10:00:00','24:30','-1:00',10,null])assert.throws(()=>minutes(time))
  for(const input of [{date:'2026-02-30',startTime:'10:00',endTime:'11:00'},{date:'2026-11-20',startTime:'11:00',endTime:'10:00'},{date:'2026-11-20',startTime:'10:00',endTime:'10:00'}])assert.throws(()=>period(input))
})
test('Casablanca conversion follows Ramadan offset changes and rejects ambiguous/nonexistent wall times',()=>{
  assert.equal(localInstant('2026-02-16','10:00').toISOString(),'2026-02-16T10:00:00.000Z')
  assert.equal(localInstant('2026-03-23','10:00').toISOString(),'2026-03-23T09:00:00.000Z')
  assert.throws(()=>localInstant('2026-02-15','02:30'),/ambiguous or unavailable/)
  assert.throws(()=>localInstant('2026-03-22','02:30'),/ambiguous or unavailable/)
  assert.equal(localParts(new Date('2026-11-20T09:00:00Z')).time,'10:00')
  assert.equal(localInstant('2026-11-20','24:00').toISOString(),'2026-11-20T23:00:00.000Z')
})
test('meeting DTOs reject forged identity, status, fractional capacities and malformed configuration',()=>{
  const valid={roomId:'S.R2',date:'2026-11-20',startTime:'10:00',endTime:'11:00',participants:4,title:'Team review'}
  assert.equal(reservationDto(valid).participants,4)
  for(const extra of [{employeeId:1},{status:'APPROVED'},{participants:1.5},{title:''},{description:{}},{startTime:'10:15'}])assert.throws(()=>reservationDto({...valid,...extra}))
  assert.throws(()=>reservationDto([]))
  assert.throws(()=>roomDto({name:'Room',capacity:4,active:true,opensAt:'18:00',closesAt:'08:00',version:1,features:[]}))
})


test('new booking and room settings DTOs enforce the 06:00-20:00 maximum window',()=>{
 const draft={roomId:'S.R2',date:'2026-12-01',title:'Boundary test',participants:2,startTime:'06:00',endTime:'06:30'}
 assert.equal(reservationDto(draft).startTime,'06:00')
 assert.equal(reservationDto({...draft,startTime:'19:30',endTime:'20:00'}).endTime,'20:00')
 for(const [startTime,endTime] of [['05:30','06:30'],['19:30','20:30'],['00:00','01:00']])assert.throws(()=>reservationDto({...draft,startTime,endTime}),/06:00/)
 assert.throws(()=>roomDto({name:'Room',capacity:4,active:true,opensAt:'05:30',closesAt:'20:00',version:1,features:[]}),/06:00/)
})
