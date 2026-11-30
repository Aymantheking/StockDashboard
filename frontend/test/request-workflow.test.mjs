import { test } from "node:test"
import assert from "node:assert/strict"
import {
  getActionCommentConfig,
  getRequestDueDate,
  getRequestStartDate,
  sortWorkflowRequests,
} from "../src/features/requests/requestWorkflow.ts"
import { getTodayDate, isPastDate } from "../src/shared/utils/formatDate.ts"
import { localToday, monday, shiftDate } from "../src/features/office/workspaceView.ts"

test("request queues prioritize decisions and preserve their within-status ordering", () => {
  const requests = [
    { id: 1, status: "Returned", createdAt: "2026-12-31T21:00:00Z" },
    { id: 2, status: "Pending", createdAt: "2027-01-01T01:00:00Z" },
    { id: 3, status: "Pending", createdAt: "2026-12-31T23:00:00Z" },
    { id: 4, status: "Return Pending" },
    { id: 5, status: "Return Pending" },
  ]
  assert.deepEqual(sortWorkflowRequests(requests).map(({ id }) => id), [3, 2, 5, 4, 1])
  assert.deepEqual(requests.map(({ id }) => id), [1, 2, 3, 4, 5])
  assert.equal(getActionCommentConfig("reject").isCommentRequired, true)
  for (const action of ["approve", "return", "mark-damaged"]) {
    assert.equal(getActionCommentConfig(action).isCommentRequired, false)
  }
})

test("inventory UTC date limits and Casablanca scheduling differ at local midnight", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-31T23:30:00Z") })
  assert.equal(getTodayDate(), "2026-12-31")
  assert.equal(localToday(), "2027-01-01")
  assert.equal(isPastDate("2026-12-31"), false)
  assert.equal(isPastDate("2026-12-30"), true)
  assert.equal(monday(localToday()), "2026-12-28")
  assert.equal(shiftDate(monday(localToday()), 7), "2027-01-04")
})

test("request date selectors preserve calendar values and legacy date fallbacks", () => {
  const legacy = { expectedReturnDate: "2026-12-31" }
  const reservation = { ...legacy, requestType: "Reservation" }
  assert.equal(getRequestStartDate(reservation), "2026-12-31")
  assert.equal(getRequestDueDate({ ...reservation, usageDate: "2027-01-01" }), "2027-01-01")
  const borrowing = { ...legacy, requestType: "Borrow", startDate: "2026-12-30" }
  assert.equal(getRequestStartDate(borrowing), "2026-12-30")
  assert.equal(getRequestDueDate(borrowing), "2026-12-31")
})
