import { test } from 'node:test'
import assert from 'node:assert/strict'
import { monday, shiftDate, hasLinkedWorkspaceProfile } from '../src/features/office/workspaceView.ts'

test('map date/week navigation and reference Mondays cross year boundaries deterministically',()=>{
 assert.equal(monday('2027-01-01'),'2026-12-28'); assert.equal(shiftDate('2026-12-28',7),'2027-01-04')
})


test('request eligibility requires exactly one existing authenticated employee link',()=>{
 assert.equal(hasLinkedWorkspaceProfile([],'member@example.test'),false)
 assert.equal(hasLinkedWorkspaceProfile([{email:'other@example.test'}],'member@example.test'),false)
 assert.equal(hasLinkedWorkspaceProfile([{email:'MEMBER@example.test'}],'member@example.test'),true)
 assert.equal(hasLinkedWorkspaceProfile([{email:'member@example.test'},{email:'MEMBER@example.test'}],'member@example.test'),false)
})
