// Uses a disposable database. Never runs schema sync or migrations against the
// configured application database. The configured DB user needs CREATEDB.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomBytes } = require('node:crypto')
const { Client } = require('pg')
require('reflect-metadata')
require('dotenv').config({ quiet: true })
const { DataSource } = require('typeorm')
const { NestFactory } = require('@nestjs/core')
const jwt = require('jsonwebtoken')
const bcrypt = require('bcryptjs')

test('PostgreSQL migration and authenticated division access', { timeout: 120000 }, async t => {
  const connection = {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_DATABASE || 'stock_dashboard',
    connectionTimeoutMillis: 3000,
  }
  const database = `stock_division_test_${randomBytes(8).toString('hex')}`
  const control = new Client(connection)
  let created = false
  let migrationSource
  let app
  try {
    await control.connect()
    await control.query(`CREATE DATABASE "${database}"`)
    created = true
    migrationSource = new DataSource({ type: 'postgres', ...connection, username: connection.user, database })
    await migrationSource.initialize()
    const runner = migrationSource.createQueryRunner()
    const { AddPartDivision1793404800000 } = require('../dist/database/migrations/1793404800000-AddPartDivision')
    const migration = new AddPartDivision1793404800000()

    await t.test('migration preserves records, stock counts, and existing ownership; unassigned becomes shared', async () => {
      await runner.query(`CREATE TABLE parts (id serial PRIMARY KEY, name text, "totalQuantity" int, division text)`)
      await runner.query(`INSERT INTO parts (name, "totalQuantity", division) VALUES ('legacy shared', 8, NULL), ('legacy owned', 12, 'Division 2')`)
      await migration.up(runner)
      let rows = await runner.query(`SELECT * FROM parts ORDER BY id`)
      assert.equal(rows.length, 2)
      assert.equal(rows[0].assignedDivision, null)
      assert.equal(rows[1].assignedDivision, 'Division 2')
      assert.deepEqual(rows.map(row => row.totalQuantity), [8, 12])
      await runner.query(`UPDATE parts SET "assignedDivision" = 'Division 1' WHERE id = 2`)
      await migration.up(runner)
      rows = await runner.query(`SELECT * FROM parts ORDER BY id`)
      assert.equal(rows[1].assignedDivision, 'Division 1')
      await assert.rejects(runner.query(`UPDATE parts SET "assignedDivision" = 'Admin' WHERE id = 1`), error => error.code === '23514')
      await assert.rejects(migration.down(), /cannot be reverted/)
      // Only this temporary database's fixture table is removed.
      await runner.query(`DROP TABLE parts`)
    })
    await t.test('migration without a legacy ownership field keeps every old part shared', async () => {
      await runner.query(`CREATE TABLE parts (id serial PRIMARY KEY, name text, "availableQuantity" int)`)
      await runner.query(`INSERT INTO parts (name, "availableQuantity") VALUES ('existing inventory', 37)`)
      await migration.up(runner)
      const [row] = await runner.query(`SELECT * FROM parts`)
      assert.equal(row.name, 'existing inventory')
      assert.equal(row.availableQuantity, 37)
      assert.equal(row.assignedDivision, null)
      await runner.query(`DROP TABLE parts`)
    })
    await runner.release()
    await migrationSource.destroy()
    migrationSource = null

    process.env.DB_DATABASE = database
    process.env.NODE_ENV = 'test'
    process.env.DB_SYNCHRONIZE = 'true'
    process.env.JWT_SECRET = randomBytes(32).toString('hex')
    const { AppModule } = require('../dist/app.module')
    app = await NestFactory.create(AppModule, { logger: false, abortOnError: false })
    app.setGlobalPrefix('api')
    await app.listen(0, '127.0.0.1')
    const origin = await app.getUrl()
    const source = app.get(DataSource)
    const { User } = require('../dist/modules/users/user.entity')
    const { Collaborator } = require('../dist/modules/collaborators/collaborator.entity')
    const { Part } = require('../dist/modules/parts/part.entity')
    const { Notification } = require('../dist/modules/notifications/notification.entity')
    const { Purchase } = require('../dist/modules/purchases/purchase.entity')
    const users = source.getRepository(User)
    const collaborators = source.getRepository(Collaborator)
    const parts = source.getRepository(Part)
    const notifications = source.getRepository(Notification)
    const passwordHash = await bcrypt.hash('division-test-password', 4)
    async function identity(name, role, division, managedDivision = null) {
      const user = await users.save(users.create({
        name, email: `${name}@scalian.com`, passwordHash, role, division,
        managedDivision, group: 'Group 1', emailVerificationStatus: 'Verified',
      }))
      return { ...user, token: jwt.sign({ id: user.id, role, division, managedDivision }, process.env.JWT_SECRET, { expiresIn: '5m' }) }
    }
    const admin = await identity('division-test-admin', 'Admin', 'Admin')
    // managedDivision takes precedence over the manager's personal division.
    const manager1 = await identity('division-test-manager1', 'Inventory Manager', 'Division 3', 'Division 1')
    const manager2 = await identity('division-test-manager2', 'Inventory Manager', 'Division 2', 'Division 2')
    const collaborator1 = await identity('division-test-collaborator1', 'Collaborator', 'Division 1')
    const collaborator2 = await identity('division-test-collaborator2', 'Collaborator', 'Division 2')
    const viewer = await identity('division-test-viewer', 'Viewer', 'Division 1')
    const member1 = await collaborators.save(collaborators.create({ name: collaborator1.name, email: collaborator1.email, division: 'Division 1', group: 'Group 1', role: 'Engineer' }))
    const member2 = await collaborators.save(collaborators.create({ name: collaborator2.name, email: collaborator2.email, division: 'Division 2', group: 'Group 2', role: 'Engineer' }))

    async function api(user, method, path, body, status = 200) {
      const response = await fetch(`${origin}/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${user.token}` } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
      const data = await response.json()
      assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(data)}`)
      return data
    }
    const partInput = (name, assignedDivision, category = 'Sensors') => ({
      name, assignedDivision, category, reference: name, manufacturer: 'Test',
      availableQuantity: 20, reservedQuantity: 0, borrowedQuantity: 0, damagedQuantity: 0,
      location: 'Test shelf', stockAllocationNote: '',
    })
    const division1 = await api(admin, 'POST', '/parts', partInput('Test Division 1', 'Division 1'), 201)
    const division2 = await api(admin, 'POST', '/parts', partInput('Test Division 2', 'Division 2'), 201)
    const shared = await api(admin, 'POST', '/parts', partInput('Test shared', null, 'Microcontrollers'), 201)
    const requestInput = partId => ({ partId, quantity: 2, requestType: 'Borrow', reason: 'Test equipment', startDate: '2099-01-01', dueDate: '2099-01-10' })
    let request1, request2

    await t.test('office map uses authenticated reads and Admin-only persistent configuration', async () => {
      const inventoryBefore = await parts.find({ order: { id: 'ASC' } })
      await api(null, 'GET', '/office/layout', undefined, 401)
      for (const user of [admin, manager1, collaborator1, viewer]) {
        const layout = await api(user, 'GET', '/office/layout')
        assert.equal(layout.workspaces.length, 87)
        assert.equal(layout.meetingRooms.length, 3)
        assert(layout.workspaces.filter(space => space.kind === 'workstation').every(space => space.enabled && space.assignable))
        assert(layout.workspaces.filter(space => space.kind === 'office').every(space => space.enabled && !space.assignable))
      }
      const change = { enabled: true, assignable: true, version: 1 }
      for (const user of [manager1, collaborator1, viewer]) {
        await api(user, 'PATCH', '/office/workspaces/B.1', change, 403)
      }
      const saved = await api(admin, 'PATCH', '/office/workspaces/B.1', change)
      assert(saved.workspaces.some(space => space.id === 'B.1' && space.assignable && space.version === 2))
      await api(admin, 'PATCH', '/office/workspaces/B.1', change, 409)
      await api(admin, 'PATCH', '/office/workspaces/S.R2', change, 404)
      await api(admin, 'PATCH', '/office/workspaces/WS-001', { ...change, enabled: 'false' }, 400)
      // Re-running the additive migration preserves configuration and stock data.
      const { AddOfficeWorkspaces1793577600000 } = require('../dist/database/migrations/1793577600000-AddOfficeWorkspaces')
      const officeRunner = source.createQueryRunner()
      try { await new AddOfficeWorkspaces1793577600000().up(officeRunner) }
      finally { await officeRunner.release() }
      const persisted = await api(admin, 'GET', '/office/layout')
      assert(persisted.workspaces.some(space => space.id === 'B.1' && space.assignable && space.version === 2))
      assert.deepEqual(await parts.find({ order: { id: 'ASC' } }), inventoryBefore)
      // Simultaneous stale writes cannot silently overwrite each other.
      const parallel = await Promise.all([true, false].map(enabled => fetch(`${origin}/api/office/workspaces/B.1`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin.token}` },
        body: JSON.stringify({ ...change, enabled, version: 2 }),
      })))
      assert.deepEqual(parallel.map(response => response.status).sort(), [200, 409])
      await Promise.all(parallel.map(response => response.json()))
    })

    await t.test('anonymous access is denied and division options reuse organization identifiers', async () => {
      await api(null, 'GET', '/parts', undefined, 401)
      assert.deepEqual(await api(collaborator1, 'GET', '/parts/divisions'), ['Division 1', 'Division 2', 'Division 3', 'Division 4'])
    })
    await t.test('Admin sees every division and can reassign, edit, and delete inventory', async () => {
      const inventory = await api(admin, 'GET', '/parts')
      for (const part of [division1, division2, shared]) assert(inventory.some(item => item.id === part.id))
      const item = await api(admin, 'POST', '/parts', partInput('Admin reassignment', 'Division 3'), 201)
      await api(admin, 'PUT', `/parts/${item.id}`, { assignedDivision: 'Division 4' })
      await api(admin, 'PUT', `/parts/${item.id}`, { assignedDivision: null })
      await api(admin, 'DELETE', `/parts/${item.id}`)
    })
    await t.test('Division 1 collaborator sees own and shared parts, with no category restriction', async () => {
      const inventory = await api(collaborator1, 'GET', '/parts?division=Division%202&role=Admin')
      assert(inventory.some(item => item.id === division1.id))
      assert(inventory.some(item => item.id === shared.id))
      assert(!inventory.some(item => item.id === division2.id))
      assert(inventory.every(item => item.assignedDivision === null || item.assignedDivision === 'Division 1'))
      await api(collaborator1, 'GET', `/parts/${division2.id}`, undefined, 403)
      request1 = await api(collaborator1, 'POST', '/requests', { ...requestInput(division1.id), collaboratorId: member2.id, division: 'Division 2' }, 201)
      assert.equal(request1.collaboratorId, member1.id)
    })
    await t.test('collaborator cannot forge foreign-part requests, missing-item links, or direct reservations', async () => {
      await api(collaborator1, 'POST', '/requests', requestInput(division2.id), 403)
      await api(collaborator1, 'POST', '/missing-item-requests', {
        partId: division2.id, itemName: division2.name, category: 'Sensors', quantityNeeded: 1, reason: 'Needed', neededDate: '2099-01-01',
      }, 403)
      await api(collaborator1, 'POST', '/reservations', { collaboratorId: member2.id, partId: shared.id, quantity: 1, status: 'Borrowed', expectedReturnDate: '2099-01-01' }, 403)
      await api(collaborator1, 'PUT', `/parts/${division1.id}`, { availableQuantity: 500 }, 403)
    })
    await t.test('manager can add, edit, and delete own-division parts, and cannot mass-assign record IDs', async () => {
      const item = await api(manager1, 'POST', '/parts', { ...partInput('Manager own', 'Division 1'), id: division2.id }, 201)
      assert.notEqual(item.id, division2.id)
      const updated = await api(manager1, 'PUT', `/parts/${item.id}`, { availableQuantity: 25, id: division2.id })
      assert.equal(updated.availableQuantity, 25)
      assert.equal(updated.id, item.id)
      await api(manager1, 'DELETE', `/parts/${item.id}`)
    })
    await t.test('manager cannot read or modify another division, edit shared inventory, or change ownership', async () => {
      const inventory = await api(manager1, 'GET', '/parts')
      assert(inventory.some(item => item.id === division1.id))
      assert(inventory.some(item => item.id === shared.id))
      assert(!inventory.some(item => item.id === division2.id))
      for (const part of [division2, shared]) {
        await api(manager1, 'PUT', `/parts/${part.id}`, { availableQuantity: 500 }, 403)
        await api(manager1, 'DELETE', `/parts/${part.id}`, undefined, 403)
      }
      for (const owner of [null, 'Division 2']) {
        await api(manager1, 'POST', '/parts', partInput('Forbidden manager part', owner), 403)
        await api(manager1, 'PUT', `/parts/${division1.id}`, { assignedDivision: owner }, 403)
      }
      await api(manager1, 'GET', `/parts/${division2.id}`, undefined, 403)
      await api(manager1, 'POST', '/requests', { ...requestInput(shared.id), collaboratorId: member2.id }, 403)
    })
    await t.test('new inventory requires explicit ownership, including null for shared', async () => {
      const input = partInput('Missing ownership', null)
      delete input.assignedDivision
      await api(admin, 'POST', '/parts', input, 400)
      await api(admin, 'POST', '/parts', { ...input, assignedDivision: 'Admin' }, 400)
      await api(admin, 'POST', '/parts', { ...input, assignedDivision: 'Division 5' }, 400)
    })
    await t.test('shared requests from two divisions route to each requester’s manager', async () => {
      const shared1 = await api(collaborator1, 'POST', '/requests', requestInput(shared.id), 201)
      request2 = await api(collaborator2, 'POST', '/requests', requestInput(shared.id), 201)
      const notices1 = await notifications.find({ where: { targetPage: 'Requests', targetId: shared1.id } })
      assert(notices1.some(notice => notice.recipientUserId === manager1.id))
      assert(!notices1.some(notice => notice.recipientUserId === manager2.id))
      const notices2 = await notifications.find({ where: { targetPage: 'Requests', targetId: request2.id } })
      assert(notices2.some(notice => notice.recipientUserId === manager2.id))
      assert(!notices2.some(notice => notice.recipientUserId === manager1.id))
      await api(manager2, 'PUT', `/requests/${shared1.id}/approve`, {}, 403)
      await api(manager1, 'PUT', `/requests/${shared1.id}/approve`, {})
      await api(manager1, 'PUT', `/requests/${request2.id}/reject`, {}, 403)
      const sharedRequests = await api(manager1, 'GET', '/requests')
      assert(sharedRequests.some(request => request.id === shared1.id))
      assert(!sharedRequests.some(request => request.id === request2.id))
      const before = await parts.findOneByOrFail({ id: shared.id })
      assert.equal(before.availableQuantity, 18)
      assert.equal(before.borrowedQuantity, 2)
      await api(collaborator1, 'PUT', `/requests/${shared1.id}/declare-return`, { goodQuantity: 1, damagedQuantity: 1, comment: 'Damaged item' })
      await api(manager2, 'PUT', `/requests/${shared1.id}/confirm-return`, { confirmedGoodQuantity: 1, confirmedDamagedQuantity: 1, managerComment: 'Checked' }, 403)
      await api(manager1, 'PUT', `/requests/${shared1.id}/confirm-return`, { confirmedGoodQuantity: 1, confirmedDamagedQuantity: 1, managerComment: 'Checked' })
      const after = await parts.findOneByOrFail({ id: shared.id })
      assert.equal(after.availableQuantity, 19)
      assert.equal(after.borrowedQuantity, 0)
      assert.equal(after.damagedQuantity, 1)
      assert.equal(after.totalQuantity, 20)
    })
    await t.test('request approvals, rejection, and return declarations enforce manager and collaborator scope', async () => {
      await api(manager2, 'PUT', `/requests/${request1.id}/approve`, {}, 403)
      await api(manager2, 'PUT', `/requests/${request1.id}/reject`, {}, 403)
      await api(manager2, 'PUT', `/requests/${request1.id}/return`, {}, 403)
      await api(manager2, 'PUT', `/requests/${request1.id}/mark-damaged`, {}, 403)
      await api(collaborator1, 'PUT', `/requests/${request1.id}/approve`, {}, 403)
      await api(manager1, 'PUT', `/requests/${request1.id}/approve`, {})
      await api(collaborator2, 'PUT', `/requests/${request1.id}/declare-return`, { goodQuantity: 2, damagedQuantity: 0 }, 403)
      await api(manager2, 'PUT', `/requests/${request1.id}/declare-return`, { goodQuantity: 2, damagedQuantity: 0 }, 403)
      await api(admin, 'PUT', `/parts/${division1.id}`, { assignedDivision: 'Division 2' }, 400)
      await api(manager1, 'PUT', `/requests/${request1.id}/return`, {})
      const part = await parts.findOneByOrFail({ id: division1.id })
      assert.equal(part.availableQuantity, 20)
      assert.equal(part.borrowedQuantity, 0)
    })
    await t.test('correct division manager can reject shared requests without changing stock', async () => {
      const before = await parts.findOneByOrFail({ id: shared.id })
      await api(manager2, 'PUT', `/requests/${request2.id}/reject`, { managerComment: 'Not needed' })
      assert.equal((await parts.findOneByOrFail({ id: shared.id })).availableQuantity, before.availableQuantity)
    })
    await t.test('legacy reservation endpoints scope reads, writes, and allocations to recipient division', async () => {
      const reservation = await api(manager1, 'POST', '/reservations', { collaboratorId: member1.id, partId: division1.id, quantity: 1, status: 'Reserved', expectedReturnDate: '2099-01-01' }, 201)
      const foreign = await api(manager2, 'POST', '/reservations', { collaboratorId: member2.id, partId: shared.id, quantity: 1, status: 'Reserved', expectedReturnDate: '2099-01-01' }, 201)
      const list = await api(manager1, 'GET', '/reservations')
      assert(list.some(item => item.id === reservation.id))
      assert(!list.some(item => item.id === foreign.id))
      await api(manager1, 'GET', `/reservations/${foreign.id}`, undefined, 403)
      await api(manager1, 'PUT', `/reservations/${foreign.id}`, { quantity: 2 }, 403)
      await api(manager1, 'PUT', `/reservations/${foreign.id}/return`, {}, 403)
      await api(manager1, 'PUT', `/reservations/${foreign.id}/mark-borrowed`, {}, 403)
      await api(manager1, 'DELETE', `/reservations/${foreign.id}`, undefined, 403)
      await api(manager1, 'PUT', `/reservations/${reservation.id}`, { collaboratorId: member2.id }, 403)
      await api(manager1, 'POST', '/reservations', { collaboratorId: member1.id, partId: division2.id, quantity: 1, status: 'Reserved', expectedReturnDate: '2099-01-01' }, 403)
      await api(manager1, 'PUT', `/reservations/${reservation.id}/mark-borrowed`, {})
      await api(manager1, 'PUT', `/reservations/${reservation.id}/return`, {})
      const part = await parts.findOneByOrFail({ id: division1.id })
      assert.equal(part.availableQuantity, 20)
      assert.equal(part.reservedQuantity + part.borrowedQuantity, 0)
      await api(manager2, 'PUT', `/reservations/${foreign.id}/return`, {})
    })
    await t.test('analytics and collaborator detail endpoints cannot reveal another division', async () => {
      const summary = await api(manager1, 'GET', '/analytics/summary')
      assert(summary.lowStockItems.every(part => part.assignedDivision === null || part.assignedDivision === 'Division 1'))
      const inventory = await api(manager1, 'GET', '/parts')
      assert.equal(summary.totalParts, inventory.length)
      const globalSummary = await api(admin, 'GET', '/analytics/summary')
      assert(globalSummary.totalParts > summary.totalParts)
      await api(manager1, 'GET', `/collaborators/${member2.id}`, undefined, 403)
      await api(manager1, 'GET', `/collaborators/${member2.id}/rating-history`, undefined, 403)
      await api(manager1, 'PUT', `/collaborators/${member2.id}/rating`, { rating: 1, reason: 'Forbidden' }, 403)
    })
    await t.test('purchases reject foreign sources and receiving preserves ownership for duplicate references', async () => {
      const input = { itemName: division2.name, category: division2.category, manufacturer: division2.manufacturer, reference: division2.reference, sourcePartId: division2.id, quantity: 3, reason: 'Restock', priority: 'Medium' }
      await api(manager1, 'POST', '/purchases', input, 403)
      const adminPurchase = await api(admin, 'POST', '/purchases', input, 201)
      assert.equal(adminPurchase.division, 'Division 2')
      const purchase1 = await api(manager1, 'POST', '/purchases', { ...input, sourcePartId: division1.id, itemName: division1.name, reference: division1.reference, division: 'Division 2' }, 201)
      assert.equal(purchase1.division, 'Division 1')
      await api(manager2, 'GET', `/purchases/${purchase1.id}`, undefined, 403)
      const privateA = await api(admin, 'POST', '/parts', partInput('Duplicate reference A', 'Division 1'), 201)
      const privateB = await api(admin, 'POST', '/parts', { ...partInput('Duplicate reference B', 'Division 2'), reference: privateA.reference }, 201)
      const purchaseRepo = source.getRepository(Purchase)
      const shipment = await purchaseRepo.save(purchaseRepo.create({
        itemName: privateB.name, category: privateB.category, manufacturer: 'Test', reference: privateB.reference,
        division: 'Division 2', requestedById: admin.id, quantity: 3, reason: 'Receiving test', priority: 'Medium', status: 'In Transit',
        supplierName: 'Test supplier', supplierContact: 'test@scalian.com', unitPrice: 5, totalPrice: 15, expectedArrivalDate: '2099-01-01',
      }))
      await api(admin, 'PUT', `/purchases/${shipment.id}/receive`, {})
      assert.equal((await parts.findOneByOrFail({ id: privateA.id })).availableQuantity, 20)
      assert.equal((await parts.findOneByOrFail({ id: privateB.id })).availableQuantity, 23)
      const newShipment = await purchaseRepo.save(purchaseRepo.create({ ...shipment, id: undefined, status: 'In Transit', itemName: 'New Division 3 purchase', reference: 'new-test-part-division3', division: 'Division 3', receivedDate: null }))
      await api(admin, 'PUT', `/purchases/${newShipment.id}/receive`, {})
      const received = await parts.findOneByOrFail({ reference: 'new-test-part-division3' })
      assert.equal(received.assignedDivision, 'Division 3')
    })
    await t.test('permitted shared missing-item requests route to the requester’s manager and preserve procurement scope', async () => {
      const request = await api(collaborator1, 'POST', '/missing-item-requests', {
        partId: shared.id, itemName: shared.name, category: shared.category, manufacturer: shared.manufacturer,
        reference: shared.reference, quantityNeeded: 3, reason: 'Additional shared stock', neededDate: '2099-01-01',
      }, 201)
      const notices = await notifications.find({ where: { targetPage: 'Requests', targetId: request.id, type: 'MissingItemRequestCreated' } })
      assert(notices.some(notice => notice.recipientUserId === manager1.id))
      assert(!notices.some(notice => notice.recipientUserId === manager2.id))
      await api(manager2, 'PUT', `/missing-item-requests/${request.id}/approve`, {}, 403)
      await api(manager1, 'PUT', `/missing-item-requests/${request.id}/approve`, {})
      const purchase = await source.getRepository(Purchase).findOneByOrFail({ sourceMissingItemRequestId: request.id })
      assert.equal(purchase.division, 'Division 1')
      assert.equal(purchase.sourcePartId, shared.id)
      await api(manager2, 'POST', '/purchases', {
        itemName: shared.name, category: shared.category, manufacturer: shared.manufacturer, reference: shared.reference,
        sourcePartId: shared.id, sourceMissingItemRequestId: request.id, quantity: 1, priority: 'Medium', reason: 'Forbidden source',
      }, 403)
      const before = await parts.findOneByOrFail({ id: shared.id })
      await api(admin, 'PUT', `/purchases/${purchase.id}/approve`, {
        supplierName: 'Shared supplier', supplierContact: 'supplier@scalian.com',
        unitPrice: 10, totalPrice: 30, expectedArrivalDate: '2099-01-01',
      })
      await api(admin, 'PUT', `/purchases/${purchase.id}/order`, {})
      await api(admin, 'PUT', `/purchases/${purchase.id}/in-transit`, {})
      await api(admin, 'PUT', `/purchases/${purchase.id}/receive`, {})
      const after = await parts.findOneByOrFail({ id: shared.id })
      assert.equal(after.assignedDivision, null)
      assert.equal(after.availableQuantity, before.availableQuantity + 3)
      assert.equal(after.totalQuantity, before.totalQuantity + 3)
    })
    await t.test('notification reads and counts follow a manager’s current division after reassignment', async () => {
      const oldNotices = await api(manager1, 'GET', '/notifications')
      assert(oldNotices.some(notice => notice.targetId === request1.id && notice.type === 'PartRequestCreated'))
      await users.update(manager1.id, { managedDivision: 'Division 2' })
      const notices = await api(manager1, 'GET', '/notifications')
      assert(!notices.some(notice => notice.targetId === request1.id && notice.type === 'PartRequestCreated'))
      const summary = await api(manager1, 'GET', '/notifications/summary')
      assert(!summary.items.some(notice => Number(notice.targetId) === request1.id && notice.type === 'PartRequestCreated'))
      await users.update(manager1.id, { managedDivision: 'Division 1' })
    })
    await t.test('Admin summary limits the page while counting unread items across the recipient history', async () => {
      await notifications.insert(Array.from({ length: 75 }, (_, index) => ({
        recipientUserId: admin.id,
        title: 'Summary fixture',
        message: 'Synthetic notification',
        type: 'WorkspaceChanged',
        targetPage: 'Office Map',
        isRead: index % 5 === 0,
        isActionable: index % 2 === 0,
        createdAt: new Date(Date.UTC(2030, 0, 1, 0, Math.floor(index / 20))),
      })))
      const summary = await api(admin, 'GET', '/notifications/summary')
      const all = await api(admin, 'GET', '/notifications')
      const unread = all.filter(item => !item.isRead)
      assert(unread.length > 50)
      assert.equal(summary.totalUnread, unread.length)
      assert.equal(summary.counts.actionable, unread.filter(item => item.isActionable).length)
      assert.deepEqual(summary.items.map(item => item.id), all.slice(0, 50).map(item => String(item.id)))
      for (const readState of [true, false]) {
        await notifications.update({ recipientUserId: admin.id }, { isRead: readState })
        const updated = await api(admin, 'GET', '/notifications/summary')
        assert.equal(updated.totalUnread, readState ? 0 : all.length)
        assert.equal(updated.items.length, 50)
      }
    })
    await t.test('verified account assignments override stale signed role and division claims', async () => {
      const stale = { token: jwt.sign({ id: collaborator1.id, role: 'Admin', division: 'Division 2' }, process.env.JWT_SECRET) }
      await api(stale, 'GET', `/parts/${division2.id}`, undefined, 403)
      await api(stale, 'PUT', `/parts/${shared.id}`, { availableQuantity: 100 }, 403)
      const noIdentity = { token: jwt.sign({ role: 'Admin' }, process.env.JWT_SECRET) }
      await api(noIdentity, 'GET', '/parts', undefined, 401)
      await users.update(collaborator1.id, { division: 'Division 2' })
      const inventory = await api(collaborator1, 'GET', '/parts')
      assert(inventory.some(part => part.id === division2.id))
      assert(!inventory.some(part => part.id === division1.id))
      await users.update(collaborator1.id, { emailVerificationStatus: 'Rejected' })
      await api(collaborator1, 'GET', '/parts', undefined, 401)
    })
    await t.test('Viewer remains read-only and scoped to own and shared inventory', async () => {
      const inventory = await api(viewer, 'GET', '/parts')
      assert(inventory.every(part => part.assignedDivision === null || part.assignedDivision === 'Division 1'))
      await api(viewer, 'PUT', `/parts/${division1.id}`, { name: 'Forbidden' }, 403)
      await api(viewer, 'POST', '/requests', requestInput(shared.id), 403)
    })
    await t.test('database stock totals remain balanced after permitted and rejected workflows', async () => {
      for (const part of await parts.find()) {
        assert.equal(part.totalQuantity, part.availableQuantity + part.reservedQuantity + part.borrowedQuantity + part.damagedQuantity, part.name)
        assert.equal(part.quantity, part.availableQuantity, part.name)
      }
      const allRequests = await api(admin, 'GET', '/requests')
      assert(allRequests.some(request => request.id === request1.id))
      assert(allRequests.some(request => request.id === request2.id))
    })
  } finally {
    if (app) await app.close()
    if (migrationSource?.isInitialized) await migrationSource.destroy()
    if (created) {
      assert.match(database, /^stock_division_test_[a-f0-9]{16}$/)
      await control.query(`DROP DATABASE "${database}" WITH (FORCE)`)
    }
    await control.end()
  }
})
