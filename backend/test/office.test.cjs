const { test } = require('node:test')
const assert = require('node:assert/strict')
require('reflect-metadata')
const { workspaces, meetingRooms } = require('../dist/modules/office/office-layout')
const { OfficeService } = require('../dist/modules/office/office.service')
const { OfficeController } = require('../dist/modules/office/office.controller')
const { RolesGuard } = require('../dist/common/roles.guard')
const { Reflector } = require('@nestjs/core')

test('architectural layout has exactly 80 numbered desks, seven offices, and three separate rooms', () => {
  const desks = workspaces.filter(item => item.kind === 'workstation')
  assert.deepEqual(desks.map(item => item.id), Array.from({ length: 80 }, (_, i) => `WS-${String(i + 1).padStart(3, '0')}`))
  assert.deepEqual(['A','B','C','D','E','F','G','H'].map(island => desks.filter(item => item.island === island).length), [10,10,8,10,10,8,12,12])
  assert.deepEqual(workspaces.filter(item => item.kind === 'office').map(item => item.id).sort(), ['B.1','B.2','B.3','B.4','B.5','B.6','D.G'])
  assert.deepEqual(meetingRooms.map(room => [room.name, room.capacity]), [['S.R3',4], ['S.R2',4], ['Meeting Room 1',14]])
  assert.equal(new Set([...workspaces, ...meetingRooms].map(item => item.id)).size, 90)
  // Catch accidental geometry collisions while preserving corridor gaps.
  const spaces = [...workspaces, ...meetingRooms]
  for (let i = 0; i < spaces.length; i++) for (let j = i + 1; j < spaces.length; j++) {
    const a = spaces[i], b = spaces[j]
    assert(!(a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y), `${a.id} overlaps ${b.id}`)
  }
})

test('workspace configuration validates types, fails closed and excludes meeting rooms', async () => {
  let writes = 0
  const service = new OfficeService({ find: async () => [], update: async () => { writes++; return { affected: 1 } } })
  const layout = await service.getLayout()
  assert(layout.workspaces.every(item => !item.enabled && !item.assignable && item.version === 0))
  assert(layout.meetingRooms.every(item => !('assignable' in item)))
  for (const input of [null, [], {}, { enabled: 'false', assignable: true, version: 1 }, { enabled: true, assignable: true, version: 0 }, { enabled: true, assignable: true, version: 1, occupied: true }]) {
    await assert.rejects(service.configure('B.1', input), error => error.getStatus() === 400)
  }
  await assert.rejects(service.configure('WS-001', { enabled: true, assignable: false, version: 1 }), error => error.getStatus() === 400)
  await assert.rejects(service.configure('MR1', { enabled: true, assignable: true, version: 1 }), error => error.getStatus() === 404)
  assert.equal(writes, 0)
})

test('configuration uses version matching and reports stale writes', async () => {
  let received
  const service = new OfficeService({ find: async () => [], update: async (...args) => { received = args; return { affected: 1 } } })
  await service.configure('B.1', { enabled: true, assignable: true, version: 4 })
  assert.deepEqual(received, [{ id: 'B.1', version: 4 }, { enabled: true, assignable: true, version: 5 }])
  service.repository.update = async () => ({ affected: 0 })
  await assert.rejects(service.configure('B.1', { enabled: true, assignable: true, version: 4 }), error => error.getStatus() === 409)
})

test('all existing roles can read map; only Admin can configure', () => {
  const guard = new RolesGuard(new Reflector())
  for (const role of ['Admin', 'Inventory Manager', 'Collaborator', 'Viewer']) {
    const context = handler => ({ getHandler: () => OfficeController.prototype[handler], getClass: () => OfficeController, switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }) })
    assert.equal(guard.canActivate(context('layout')), true)
    assert.equal(guard.canActivate(context('configure')), role === 'Admin')
  }
})


test('room correction swaps only the upper-right room rows and preserves identities/capacities', () => {
  const office = id => workspaces.find(w => w.id === id)
  const room = id => meetingRooms.find(r => r.id === id)
  assert.deepEqual([room('S.R3').x, room('S.R3').y, room('S.R2').x, room('S.R2').y], [620,415,750,415])
  assert.deepEqual([office('B.6').x, office('B.6').y, office('B.5').x, office('B.5').y], [620,595,750,595])
  assert.equal(room('S.R3').capacity,4);assert.equal(room('S.R2').capacity,4)
  assert.equal(office('B.6').kind,'office');assert.equal(office('B.5').kind,'office')
  assert.equal(office('WS-001').x,30);assert.equal(office('WS-001').y,75)
  assert.equal(office('WS-080').x,295);assert.equal(office('WS-080').y,643)
})
