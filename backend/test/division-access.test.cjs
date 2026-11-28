const { test } = require('node:test')
const assert = require('node:assert/strict')
require('reflect-metadata')
const policy = require('../dist/common/division-access')

const admin = { role: 'Admin' }
const manager = { role: 'Inventory Manager', division: 'Division 3', managedDivision: 'Division 1' }
const collaborator = { role: 'Collaborator', division: 'Division 1', managedDivision: 'Division 2' }

test('ownership policy uses existing organization divisions and rejects invalid assignments', () => {
  assert.equal(policy.inventoryDivisions.length, 4)
  for (const value of [null, ...policy.inventoryDivisions]) policy.validateAssignedDivision(value)
  for (const value of [undefined, '', 'Admin', 'Division 5', 1, {}]) {
    assert.throws(() => policy.validateAssignedDivision(value), error => error.getStatus() === 400)
  }
})

test('Admin can manage all owners; managers only their managed division', () => {
  for (const assignedDivision of [null, ...policy.inventoryDivisions]) {
    policy.assertCanManagePart({ assignedDivision }, admin)
    if (assignedDivision === 'Division 1') policy.assertCanManagePart({ assignedDivision }, manager)
    else assert.throws(() => policy.assertCanManagePart({ assignedDivision }, manager), error => error.getStatus() === 403)
  }
})

test('collaborators see shared and their own division regardless of managedDivision claims', () => {
  for (const assignedDivision of [null, ...policy.inventoryDivisions]) {
    assert.equal(policy.canViewPart({ assignedDivision }, collaborator), assignedDivision === null || assignedDivision === 'Division 1')
    assert.throws(() => policy.assertCanManagePart({ assignedDivision }, collaborator), error => error.getStatus() === 403)
  }
})

test('missing division fails closed for private inventory and manager operations', () => {
  for (const role of ['Collaborator', 'Inventory Manager', 'Viewer']) {
    const user = { role }
    assert.equal(policy.canViewPart({ assignedDivision: 'Division 1' }, user), false)
    assert.equal(policy.canViewPart({ assignedDivision: null }, user), true)
    assert.equal(policy.canViewDivision(undefined, user), false)
    assert.throws(() => policy.assertCanManagePart({ assignedDivision: null }, user))
    assert.throws(() => policy.assertCanManageDivision('Division 1', user))
  }
})

test('shared allocations are available to any division; private allocations match recipient', () => {
  for (const division of policy.inventoryDivisions) policy.assertPartForDivision({ assignedDivision: null }, division)
  policy.assertPartForDivision({ assignedDivision: 'Division 1' }, 'Division 1')
  assert.throws(() => policy.assertPartForDivision({ assignedDivision: 'Division 2' }, 'Division 1'))
})
