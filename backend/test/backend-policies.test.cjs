const { test } = require('node:test')
const assert = require('node:assert/strict')
require('reflect-metadata')

const { validateRequestInput, validateReturnQuantities } = require('../dist/modules/requests/request-validation')
const { releaseTrackedQuantity, recalculateTotalQuantity } = require('../dist/modules/requests/request-stock')
const { assertCanUpdatePurchase } = require('../dist/modules/purchases/purchase-policy')
const { validateReceiveRequirements } = require('../dist/modules/purchases/purchase-receipt')
const { getFinancialAnalytics } = require('../dist/modules/analytics/financial-analytics')
const { getOperationalAnalytics, prepareOperationalAnalytics } = require('../dist/modules/analytics/operational-analytics')
const { AnalyticsService } = require('../dist/modules/analytics/analytics.service')
const { buildNotificationSummary } = require('../dist/modules/notifications/notification-workflow-summary')
const { isPurchaseReminderDue } = require('../dist/modules/notifications/purchase-reminders')
const { assertRoomBooking } = require('../dist/modules/meeting-rooms/meeting-availability')

const httpError = (status, message) => error => {
  assert.equal(error.getStatus(), status)
  assert.equal(error.message, message)
  return true
}

test('request validation preserves UTC day, return quantity and damage rules', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-31T23:30:00Z') })
  const request = { partId: 1, quantity: 3, requestType: 'Reservation', reason: 'Fixture', usageDate: '2026-12-31' }
  assert.doesNotThrow(() => validateRequestInput(request))
  assert.throws(() => validateRequestInput({ ...request, usageDate: '2026-12-30' }), httpError(400, 'Date cannot be in the past'))
  assert.throws(() => validateReturnQuantities(-1, 4, 3, 'damage'), httpError(400, 'return quantities must be zero or greater'))
  assert.throws(() => validateReturnQuantities(1, 1, 3, 'damage'), httpError(400, 'good and damaged quantities must equal original quantity'))
  assert.throws(() => validateReturnQuantities(2, 1, 3, '  '), httpError(400, 'comment is required for damaged returns'))
  assert.doesNotThrow(() => validateReturnQuantities(2, 1, 3, 'damage'))
})

test('stock release rejects underflow and a mixed return conserves all buckets', () => {
  const stock = { totalQuantity: 6, quantity: 1, status: 'Available', availableQuantity: 1, reservedQuantity: 1, borrowedQuantity: 3, damagedQuantity: 1 }
  const original = { ...stock }
  assert.throws(() => releaseTrackedQuantity(stock, 'borrowedQuantity', 4),
    httpError(400, 'borrowedQuantity cannot be reduced below zero for this return'))
  assert.deepEqual(stock, original)
  releaseTrackedQuantity(stock, 'borrowedQuantity', 3)
  stock.availableQuantity += 2
  stock.damagedQuantity += 1
  recalculateTotalQuantity(stock)
  assert.deepEqual(stock, { ...original, quantity: 3, availableQuantity: 3, borrowedQuantity: 0, damagedQuantity: 2 })
})

test('purchase edit and receipt policies retain ownership, source, and error precedence', () => {
  const manager = { id: 7, role: 'Inventory Manager', managedDivision: 'Division 1' }
  const pending = { division: 'Division 1', requestedById: 7, status: 'Pending', sourcePartId: 9 }
  assert.doesNotThrow(() => assertCanUpdatePurchase(pending, { quantity: 2 }, manager))
  assert.throws(() => assertCanUpdatePurchase(pending, { quantity: 2 }, { ...manager, id: 8 }),
    httpError(403, 'you can only edit your own purchase request'))
  assert.throws(() => assertCanUpdatePurchase(pending, { sourcePartId: 10 }, { role: 'Admin' }),
    httpError(403, 'Purchase source cannot be changed'))
  const receipt = { itemName: 'Fixture', reference: '', supplierName: 'Supplier', supplierContact: 'Contact', unitPrice: '1.25', totalPrice: '2.50', quantity: 2, expectedArrivalDate: '2099-01-01' }
  assert.doesNotThrow(() => validateReceiveRequirements(receipt))
  assert.throws(() => validateReceiveRequirements({ ...receipt, supplierName: ' ', unitPrice: 0, quantity: 0 }),
    httpError(400, 'Purchase cannot be received. Missing: supplier, unit price, quantity'))
})

test('financial analytics preserves decimal inputs, forecast statuses and month/year boundaries', () => {
  const now = new Date(2026, 0, 10, 12)
  const purchase = { id: 1, itemName: 'Fixture', category: 'Tools', supplierName: 'Lab', division: 'Division 1', quantity: 2, unitPrice: '1.25' }
  const result = getFinancialAnalytics([
    { ...purchase, status: 'Received', totalPrice: '0', updatedAt: new Date(2026, 0, 1, 0, 0) },
    { ...purchase, id: 2, status: 'Received', totalPrice: '7.10', updatedAt: new Date(2025, 11, 31, 23, 59) },
    { ...purchase, status: 'In Transit', totalPrice: '4.75' },
    { ...purchase, status: 'Cancelled', totalPrice: '100.00' },
  ], now)
  assert.equal(result.totalSpent, 9.6)
  assert.equal(result.spentThisMonth, 2.5)
  assert.equal(result.spentThisYear, 2.5)
  assert.equal(result.pendingPurchaseValue, 4.75)
  assert.equal(result.averageUnitPrice, 1.25)
  assert.deepEqual(result.topExpensivePurchases.map(row => row.id), [2, 1])
  assert.deepEqual(result.spendingByCategory, [{ category: 'Tools', total: 9.6 }])
  assert.deepEqual(getFinancialAnalytics([], now), {
    currency: 'EUR', totalSpent: 0, pendingPurchaseValue: 0, spentThisMonth: 0, spentThisYear: 0,
    averageUnitPrice: 0, topExpensivePurchases: [], spendingByCategory: [], spendingBySupplier: [], spendingByDivision: [],
  })
})

test('operational analytics distinguishes quantities from counts and retains enum and category ordering', () => {
  const employee = { id: 1, name: 'Fixture', division: 'Division 1', group: 'Group 1' }
  const parts = [
    { category: 'Tools', availableQuantity: 2, damagedQuantity: 1 },
    { category: 'Cables', availableQuantity: 0, damagedQuantity: 0 },
  ]
  const request = { collaboratorId: 1, part: { name: 'Fixture part' }, requestType: 'Borrow', quantity: 3 }
  const prepared = prepareOperationalAnalytics(parts, [
    { ...request, status: 'Borrowed' }, { ...request, status: 'Return Pending' }, { ...request, status: 'Pending' },
  ], 2)
  const result = getOperationalAnalytics(prepared, [employee])
  assert.equal(result.borrowedParts, 3)
  assert.equal(result.totalReservations, 2)
  assert.equal(result.pendingReservations, 1)
  assert.deepEqual(result.lowStockItems, [parts[0]])
  assert.deepEqual(result.inventoryByCategory.map(row => row.category), ['Tools', 'Cables'])
  assert.equal(result.reservationsByDivision[0].division, 'Division 1')
  assert.equal(result.borrowedPartsByGroup[0].borrowedCount, 1)
  assert.equal(getOperationalAnalytics(prepareOperationalAnalytics([], [], 2), []).activeBorrowers, 0)
})

test('the financial month and year are selected before operational response grouping', async t => {
  const before = new Date(2026, 11, 31, 23, 59, 59, 999)
  t.mock.timers.enable({ apis: ['Date'], now: before })
  let reads = 0
  const part = {
    category: 'Tools', damagedQuantity: 0,
    get availableQuantity() {
      if (++reads === 3) t.mock.timers.setTime(+before + 1)
      return 1
    },
  }
  const repo = rows => ({ find: async () => rows })
  const purchase = { id: 1, itemName: 'Tool', status: 'Received', unitPrice: 2, totalPrice: 2, quantity: 1, updatedAt: new Date(2026, 11, 1, 12) }
  const analytics = new AnalyticsService(repo([part]), repo([]), repo([]), repo([purchase]), { getLowStockThreshold: async () => 2 })
  const result = await analytics.getSummary({ role: 'Admin' })
  assert.equal(new Date().getFullYear(), 2027)
  assert.equal(result.spentThisMonth, 2)
  assert.equal(result.spentThisYear, 2)
  assert.equal(result.availableParts, 1)
})

test('notification summary counts beyond its list limit and reminders include the exact cutoff', () => {
  const notifications = Array.from({ length: 51 }, (_, index) => ({
    id: index + 1, message: 'Fixture', isRead: false, isActionable: index === 50,
  }))
  const summary = buildNotificationSummary(notifications, {
    pendingUserVerifications: 0, pendingPartRequests: 2, pendingMissingItemRequests: 3, pendingPurchaseRequests: 4, pendingReturnConfirmations: 5,
  })
  assert.equal(summary.items.length, 50)
  assert.equal(summary.items[0].id, '1')
  assert.equal(summary.items[0].description, 'Fixture')
  assert.equal(summary.totalUnread, 51)
  assert.equal(summary.counts.actionable, 1)
  assert.equal(summary.counts.pendingRequests, 5)
  const cutoff = new Date('2026-11-30T12:00:00Z')
  assert(isPurchaseReminderDue({ createdAt: cutoff, lastReminderAt: cutoff }, cutoff))
  assert(!isPurchaseReminderDue({ createdAt: cutoff, lastReminderAt: new Date(+cutoff + 1) }, cutoff))
  assert(!isPurchaseReminderDue({ createdAt: new Date(+cutoff + 1), lastReminderAt: null }, cutoff))
})

test('room validation accepts exact opening and closing, with capacity and closed room errors', () => {
  const room = { active: true, opensAt: '08:00', closesAt: '18:00', capacity: 4 }
  const booking = { startAt: new Date('2099-01-01T07:00:00Z'), endAt: new Date('2099-01-01T17:00:00Z'), startTime: '08:00', endTime: '18:00', participants: 4 }
  assert.doesNotThrow(() => assertRoomBooking(room, booking))
  assert.throws(() => assertRoomBooking(room, { ...booking, participants: 5 }), httpError(400, 'Participant count exceeds room capacity'))
  assert.throws(() => assertRoomBooking(room, { ...booking, startTime: '07:30' }), httpError(400, 'Reservation falls outside room opening hours'))
  assert.throws(() => assertRoomBooking({ ...room, active: false }, booking), httpError(409, 'Meeting room is blocked'))
})
