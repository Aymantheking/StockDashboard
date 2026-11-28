# Scalian Office Management

## Reference and Phase 1 scope

Reference: `PLAN_SCALIAN-zone sécurisée (1)_page-0001.jpg` at repository root.
The originally requested `docs/office/scalian-floor-plan.pdf` was not supplied.
The JPG is the reference authorized in the revised brief. The diagram is simplified,
not a measured architectural drawing. Entrance is at the bottom.

The map displays only 80 workstations, seven enclosed offices (B.1–B.6 and D.G),
three meeting rooms and circulation spacing. Nonessential rooms are omitted.
The upper two rows each have three desk islands of 10, 10 and 8 seats. Below,
two 12-seat islands occupy the left side. The UI refinement places S.R3 and
S.R2 above B.6 and B.5 on the right; Meeting Room 1 and D.G are below them. The bottom left offices
retain B.4/B.3 above B.1/B.2.

| Island | Position | IDs |
| --- | --- | --- |
| A | Upper row, left | WS-001–010 |
| B | Upper row, middle | WS-011–020 |
| C | Upper row, right | WS-021–028 |
| D | Second row, left | WS-029–038 |
| E | Second row, middle | WS-039–048 |
| F | Second row, right | WS-049–056 |
| G | Lower left, upper island | WS-057–068 |
| H | Lower left, lower island | WS-069–080 |

Within an island, the upper side is numbered left to right, then the lower side
left to right. Compact map labels 001–080 refer to WS-001–WS-080; selection and
accessible labels include the full identifier.

## Phase 1 behavior (historical baseline)

- All authenticated existing roles can inspect the map and room details.
- Only Admin can change workspace configuration; the backend enforces this.
- Open-space workstations default to enabled and assignable. Admin can take a
  workstation out of service. All seven enclosed offices default to enabled but
  non-assignable; Admin can independently change service and assignability flags.
- Green means enabled and assignable in Phase 1. Grey means unavailable because
  assignment is disabled or the space is out of service. Purple is reserved for
  real occupied/reserved states in later phases; no occupancy is fabricated.
- Meeting rooms use a neutral room color because hourly availability is not yet
  connected. They have details and capacities, never workspace configuration.
- Search/filter highlights matching spaces without hiding architectural context.
  Keyboard selection, zoom, horizontal scrolling and responsive details are supported.
- The other three Office Management pages describe their future phase; they do
  not accept assignments or reservation requests.

## Storage and rollout

The additive `AddOfficeWorkspaces1793577600000` migration creates only the
`office_workspaces` table and seeds 87 configuration records. It does not modify
inventory, collaborators, stock reservations or other existing application data.
Re-running the seed preserves existing configuration. Both application and CLI
data sources register it. The existing startup migration runner applies it on
backend restart; `npm.cmd run migration:run` can run it explicitly. There is no
need to reset the database or remove PostgreSQL volumes.

`GET /api/office/layout` returns geometry, workspace configuration and the
separate meeting-room catalog. `PATCH /api/office/workspaces/:id` accepts only
`enabled`, `assignable`, and the current `version`. An atomic version-conditioned
update prevents silent overwrites. Conflicts return 409 and require reload.
Missing configuration fails closed.

## Phase 2: assignments, employee profiles and requests

Only `FULL_ONSITE` and `HYBRID` are supported. Dates are inclusive calendar dates
in Africa/Casablanca. Full onsite occupies every date in the effective interval;
an absent end means indefinite. Hybrid uses an explicit reference Monday and
Week A/B: A is that Monday's week; B is the following week. The schedule repeats
every 14 days, including across year boundaries. Weekends belong to their week.
Only office weeks occupy a desk. Preview shows the next 28 dates before saving.
The authenticated assignment/request preview also checks the entire effective
interval for conflicts, including indefinite recurrences. It returns per-date
availability plus the first conflict date even when it lies beyond those 28 dates.
No assignment or desk hold is created by a preview. Confirmed assignment previews
check direct-assignment permissions; request previews use the authenticated employee.
Private offices require enabled/assignable configuration and FULL_ONSITE.

Employees remain existing collaborators. Accounts resolve profiles by a unique,
case-insensitive email match; missing or ambiguous matches fail explicitly and do
not create another employee. A nullable `responsibleManagerId` references the
existing users table. Admin configures it in Collaborators -> Employee profile -> Reporting relationship. No reporting
relationship is inferred from job titles or division membership. Existing employees
start with no workspace and no responsible manager. Configure reporting before
Managers use team actions; otherwise requests route to Admin.

The existing `Inventory Manager` role is the Manager application role. Admin may
assign anyone, including themselves and Managers, and configure private offices.
Managers may directly assign open-space desks to their explicitly managed team,
excluding themselves and other manager/admin accounts. Collaborators and other
personnel may request changes but cannot write confirmed assignments. Managers'
own requests and requests without a valid responsible manager route to Admin.
No requester can approve their own request, including Admin. Admin can override
team request decisions. Private-office requests require Admin approval.

Requests retain current-assignment reference, proposed recurrence and dates,
reason, approver, decision comment, status and timestamps. Pending requests do
not reserve capacity. Approval rechecks account roles, reporting relationships,
workspace configuration and occupied dates. Rejection requires a comment and
preserves assignments. Only the requester can cancel a pending request.

All assignment/request/reporting writes use one PostgreSQL transaction-scoped
advisory lock `(73421, 2)` at READ COMMITTED. This serializes competing approvals
and direct assignments across server instances. Workspace configuration is held
with a shared row lock during validation. Conflict detection examines at most
14 days of the common effective interval, which is sufficient for this periodic
recurrence even with indefinite ends. Complementary hybrid weeks may share a desk.
Every assignment write must go through this service; raw SQL does not enforce the
recurrence conflict policy.

Reassignment replaces the employee's schedule within the new effective period.
Previous records are shortened or marked cancelled, and a future tail is preserved
when a finite replacement ends before the previous schedule. Each mutation writes
an audit snapshot. Cancelled assignments remain in history, never occupied.

The Office Map supports a selected date or seven days starting on that date.
Purple indicates real occupancy; green indicates available, enabled and assignable.
Occupant identity and assignment details are returned only to the employee, their
responsible Manager (excluding manager/admin accounts), or Admin. Other users see
only occupancy. Admin configuration remains on the map. Assign/request actions
carry the selected workspace into the appropriate form.

Workstation Assignments provides direct assignment, cancellation, on-demand
employee profile dialogs, assignment history and Admin audit history. The redundant
embedded employee profile overview has been removed; reporting setup lives in
the existing Collaborators employee-profile administration dialog. Workspace Requests
provides status filters, approval/rejection and own pending cancellation. My Workspace
shows the effective assignment, current office/remote status, next office week,
upcoming schedule and change-request form. Active/upcoming assignments are the
list default; filters cover employee/workstation search, division, working mode,
status and inclusive date ranges. History remains available through status filters.
The map has previous/next day or week controls. Assign and Request Change actions
preserve the selected desk and date. An office-change event refreshes the map,
assignment lists, request lists and employee profiles after successful mutations.
Private-office approvals are shown only as available to Admin; Managers can still
reject team requests. Request details include the prior workspace, named approver,
reason, proposed schedule, timestamps and decision comment. Employee
rows open a Workspace & Equipment profile with role-appropriate navigation actions.

Equipment is read directly from existing Borrowed reservations and their inventory
parts, including quantity and expected return. Returned and merely Reserved assets
are excluded. The existing inventory schema has no separate long-term asset
ownership model, so the UI identifies these records as borrowed rather than
inventing ownership or duplicating data.

Notifications reuse the existing notification table, inbox and read state with the
`WorkspaceChanged` type. Submission notifies the responsible manager or Admins;
decisions notify the requester; direct changes/cancellations notify the affected
employee. A decision sends one notification, rather than an extra assignment
notification. Transactional inserts ensure a rolled-back change sends nothing.
Closed requests clear their actionable notifications.

### Migration and rollout

`AddWorkspaceAssignments1794355200000` is registered in both data sources. It adds
`responsibleManagerId`, `workspace_assignments`, `workspace_change_requests`,
`workspace_assignment_audit`, foreign keys/checks, and the notification enum value.
It leaves existing employees, equipment and office configuration intact and creates
no assignments. The migration also supports the existing development cold-start
path, where baseline tables are subsequently created by TypeORM synchronization.
Production requires an existing Phase 1 baseline. Rollback intentionally refuses
to delete workspace history. Do not reset volumes.

Run `npm.cmd run migration:run --prefix backend`, or use the existing startup
migration runner. This change was tested on disposable databases; the application
database was not migrated during implementation.

### API (authenticated, under /api/office)

- `GET layout`, `PATCH workspaces/:id`: existing map/configuration.
- `GET availability?date=YYYY-MM-DD&week=true`: anonymized occupancy, scoped details (authentication required).
- `GET employees`, `GET managers` (Admin), `PATCH employees/:id/manager` (Admin).
- `GET profile`, `GET employees/:id/profile`: own/authorized Workspace & Equipment.
- `GET assignments`, `POST assignments`, `PATCH assignments/:id/cancel`.
- `POST preview`: compatibility endpoint for schedule-only four-week calculation.
- `POST assignments/preview`: authorized employee schedule plus full-period conflicts.
- `POST requests/preview`: own proposed schedule plus full-period conflicts; no reason required yet.
- `GET requests`, `POST requests`, `PATCH requests/:id`: workflow and decisions.
- `GET history`: complete assignment audit, Admin only.

Assignment input: employeeId, workspaceId, mode, startDate, nullable endDate,
nullable referenceMonday, nullable officeWeek. Request input uses the authenticated
employee and also requires reason. Decision input: status and decisionComment.
Reporting input: managerId (existing manager user ID or null).
Explicit DTO parsers follow the project's existing validation convention without
adding a validation dependency. Bodies must be objects with allowed fields, IDs
must be positive integers, dates must be valid calendar dates, comments must be
text of at most 4,000 characters, and rejection comments are required. Requesters
are always resolved from authentication. A supplied employeeId is accepted for
compatibility only when it matches that authenticated employee. Clients cannot
write status, IDs or audit actors through assignment/request creation.

### Validation

`npm.cmd test --prefix backend` runs existing tests plus recurrence and PostgreSQL
workflow tests. Coverage includes permissions, private offices, reporting, self
approval rejection, request routing, decisions/cancellation, complementary hybrids,
indefinite/finite periods, concurrent approvals, provisional availability, employee
profile/equipment, notification uniqueness, migration preservation and audit.
`npm.cmd run build --prefix frontend` validates TypeScript and production bundling.
`npm.cmd test --prefix frontend` runs the four assignment filtering/navigation tests
using Node 24's TypeScript support. Frontend testing adds no package dependency.

Verification on 2026-11-16: 50 backend tests and four frontend tests passed; backend
and frontend production builds passed. Vite reports the existing large-bundle
warning. The database tests create and remove randomly named disposable databases;
no application data or Docker volumes are reset. No browser walkthrough was run.
This extension changes API/UI behavior without requiring another schema migration;
the existing additive Phase 2 migration above remains registered and tested.

### Acceptance demonstration

Run `npm.cmd test --prefix backend`. The suite
`test/office-scenarios.postgres.test.cjs` exercises the real authenticated HTTP API
with independent Admin, Manager, collaborator and personnel accounts:

| Scenario | Demonstrated result |
| --- | --- |
| 1 | Admin enables B.3 and assigns it indefinitely to the Manager. |
| 2 | Manager previews and assigns WS-012 to Collaborator A, Week A onsite. |
| 3 | Manager previews and assigns WS-012 to B, Week B onsite; both share without conflict. |
| 4 | A requests WS-013; Manager receives notification, approves, and profile/map update. |
| 5 | Manager requests B.4; Admin approves, prior B.3 remains in history. |
| 6 | Employee profiles across DG/HR/IT/Delivery/Manager/Collaborator roles expose optional workspace and existing borrowed equipment; no employee duplication or inventory quantity changes. |
| 7 | Desk conflicts, blocked desks, unauthorized/self assignments and simultaneous direct writes are rejected; existing concurrent-approval tests also pass. |

The scenarios derive their reference Monday from the current Casablanca date.
They also check conflicts 400 days beyond the preview, current/next-week labels,
cross-division explicit reporting, hidden occupant identities, forged request IDs,
request routing without a Manager, DTO failures, and notification delivery.

For a UI walkthrough, configure responsible Managers first in Collaborators employee-profile
administration. As Admin, enable B.3/B.4 on the existing map. Follow scenarios 1-5
using Assign/Request Change and Preview schedule & availability. A Week B hybrid
can share a desk whose Week A is already assigned. Use Workspace Requests to
approve; revisit the map and employee profile to see the new state. These example
employees are fixtures only and are never seeded into the application database.

### Operational limits

- Accounts need a unique email match to an existing employee profile; unmatched
  accounts show a linking error rather than creating duplicate employee records.
- Admin must configure explicit responsible Managers. Division alone grants no
  workspace authority. The employee catalog retains its existing inventory/division
  visibility; Workstation Assignments exposes the precise office team, including
  cross-division reports.
- Equipment uses Borrowed reservations because this inventory schema has no
  separate permanent asset ownership field. Returned/reserved records are excluded.
- Recurrence conflict safety is enforced by the transactional office service;
  direct SQL writes must not bypass it. A preview is provisional until confirmation.
- UI refresh covers changes performed in the current browser instance. Other
  sessions can reload the map; server-side validation remains authoritative.
- The Phase 2 verification above covers workstation features. Phase 3 meeting
  reservations and their separate verification are described below.

## Phase 3: meeting room reservations

### Resources and room configuration

The pre-existing map catalog is reused with its exact IDs and geometry:

| ID | Initial name | Initial capacity |
| --- | --- | --- |
| MR1 | Meeting Room 1 | 14 |
| S.R2 | S.R2 | 4 |
| S.R3 | S.R3 | 4 |

Phase 1 stored these as a static room catalog, not database rows. Phase 3 creates
one persisted configuration per existing ID; it does not create another map or
employee resource. Admin can configure name, capacity, description, active status,
opening/closing times, equipment/features, and optimistic version. Initial opening
hours are 08:00-18:00 every day. Room-card and map labels use persisted settings;
geometry remains in the Phase 1 catalog. Active=false blocks new reservations.

### Time and approval rules

Reservations are single-date, non-recurring meetings in 30-minute increments.
The date and local HH:mm labels are retained for display; startAt/endAt and audit
timestamps are PostgreSQL timestamptz instants. Conversion uses Africa/Casablanca
via Intl/ICU, including Ramadan clock changes. Ambiguous or nonexistent wall times
at an offset transition are rejected rather than silently shifted. 24:00 is
accepted as an end time; overnight meetings spanning multiple local dates are not
supported. Duration must be positive and fit within the configured daily window.

New requests and approvals validate future start time, room activity, opening
hours, capacity, and maintenance blocks. A pending request never reserves capacity.
To support the requested competing-meeting scenario, a pending proposal may overlap
an already approved meeting, but it receives a conflict indicator and cannot be
approved until the conflict disappears. Multiple pending proposals may share an
interval. Approval checks all current restrictions again transactionally.

Only approved reservations occupy the room. Intervals are half-open [start,end):
10:00-11:00 conflicts with 10:30-11:30 but permits 11:00-12:00. Hybrid workstation
assignment logic and inventory records are neither used nor changed by bookings.

Collaborators request for their own existing employee profile. Requests route to
the employee's explicit responsibleManagerId. Managers' requests and requests
without an active, verified responsible Manager route to Admin. The application
Manager role remains Inventory Manager; no business job titles become roles.
Managers may view and decide their current employees' requests, including explicit
cross-division reports; division membership alone grants no authority. Admin sees
all requests. No one, including Admin, can approve or reject their own request.
Viewer accounts retain read-only access to room availability.

Owners can cancel their pending requests and their approved reservations before
the meeting starts. They cannot cancel another employee's reservation. Admin may
cancel any pending/approved reservation but must provide a nonempty audit reason.
Repeated decisions/cancellations return 409 and send no duplicate notifications.
Admin may modify a future approved meeting, including room/date/time, purpose and
participants, with a required audit reason and a fresh conflict check. Previous
values remain in audit snapshots; the requester is notified of the change.

All meeting writes use PostgreSQL READ COMMITTED transactions and per-room
transaction-scoped advisory locks in the separate domain (73423, hashtext(roomId)).
Multi-room changes acquire locks in sorted order. Reservation decisions also lock
the reservation row and verify its room did not change. Room settings, maintenance
blocks, approvals, cancellations and modifications share these locks, preventing
races between approval and blocking. A database extension is not required.
Raw SQL/imports must not bypass this service: the overlap policy is enforced by
the transaction/lock protocol, not an exclusion constraint.

### Maintenance and settings restrictions

Admin creates dated blocked intervals with maintenance reasons. Blocks prevent
new requests and approvals, and appear grey on the calendar. A maintenance block
may cover pending proposals; their approval will then fail. Existing approved
meetings must first be explicitly cancelled or rescheduled before adding an
overlapping block, deactivating their room, shrinking capacity below attendance,
or narrowing opening hours across their time. The service returns 409 with an
explanation rather than silently cancelling approved meetings. Removing a block
requires an audit reason and marks it inactive, retaining history.

### Interface and privacy

Office Management -> Meeting Room Reservations provides persisted room cards,
date/day navigation, a daily 48-slot timeline, new-request form, My reservations,
Manager team inbox, Admin all-reservations view, status filters, maintenance,
versioned room settings, and Admin audit history. Calendar colors are green for
available, purple for approved, orange for authorized pending proposals, grey for
closed/blocked/past slots and blue for selection. Historical approved meetings
remain purple. Select a slot and a later available slot to prefill a multi-slot
interval. Selection cannot bridge a blocked or approved slot; pending proposals
remain selectable. The form also allows manual date/time selection.

Clicking or keyboard-activating a room on the original SVG map selects its
hourly details sidebar. The sidebar action opens its calendar with that room and
the map's selected date. Workstation clicks and assignment
controls retain their Phase 2 behavior. Employee Workspace & Equipment profiles
include up to five upcoming pending/approved room reservations, using a separate
meeting endpoint. No meeting data is added to workspace-assignment entities.
Admin's calendar includes per-room approved/pending counts and booked minutes.

Owners, their current responsible Managers, and Admin may see full authorized
meeting details. Unrelated employees receive only occupied start/end times and
status: no meeting title, purpose, requester, participants, ID, or decision comment.
Unrelated pending proposals are omitted completely, including their slot markers.
Conflict details likewise show a generic occupied interval when its details are
private. Maintenance reasons and block IDs are Admin-only. Direct detail/profile
endpoints enforce the same ownership/reporting checks. Reporting changes are
revalidated when viewing or deciding a request.

Successful mutations refresh the calendar, request inbox, room settings and
profile summaries in the current browser via the existing office-change event.
Other browser sessions can use Refresh calendar. Backend validation remains
authoritative even when another browser has stale data.

### Notifications and audit

The existing notification inbox/read-state is reused with MeetingRoomChanged and
targetSection MeetingRoomRequests. Notifications link to the existing Office
Management page and include room name, local date/time, and decision or audit
comment when applicable. A new request notifies its responsible Manager or verified
Admins (excluding its requester). Approval/rejection notifies its requester.
Cancellation notifies affected other parties, including the requester after an
Admin cancellation and the approver after an owner cancellation. Admin-approved
modification notifies the requester. Recipients are deduplicated; notifications,
status changes, and audit rows commit in the same transaction. Closed requests
clear actionable request notifications. Failed/racing decisions notify nobody.

Audit captures request creation, decisions, cancellation, approved modification,
room configuration, and block creation/removal with actor, reason, timestamp, and
snapshots. Audit is Admin-only and records are retained.

### Database and rollout

Additive migration: AddMeetingRooms1794873600000, registered in application and
CLI data sources. It creates only:

- meeting_rooms: settings for the three existing room IDs.
- meeting_room_reservations: requests and confirmed reservations, status and times.
- meeting_room_blocks: dated maintenance intervals with retained inactive history.
- meeting_reservation_audit: reservation/configuration/block audit snapshots.

The migration adds MeetingRoomChanged to the existing notification enum, seeds
three room configurations, and adds range, time-grid, status and capacity checks
plus approved-interval and employee/date indexes. It creates no reservations and
does not update existing stock, employee, notification or workspace records.
There are no new dependencies and no btree_gist extension requirement.
Migration-owned entities use synchronize:false so development schema sync cannot
drop their constraints. For production with the existing baseline, employee/user
references are foreign keys with RESTRICT deletion. The existing empty-development
bootstrap can create meeting tables before baseline employee/user tables; those
optional cross-module FKs are omitted on that path, while the service still
validates identities. Room/reservation/audit FKs are always created.
Rollback intentionally refuses to delete reservation/audit data.

Use the existing startup migration runner or, from backend, run
`npm.cmd run migration:run`. Only disposable test databases were migrated during
implementation; the application database was not touched. No volumes were reset
and no automatic commits were created.

### APIs (authenticated, under /api/office)

| Method | Path | Access/purpose |
| --- | --- | --- |
| GET | meeting-rooms | All existing roles; configuration and map position |
| GET | meeting-rooms/:id/availability?date=YYYY-MM-DD | Calendar slots and privacy-scoped approved/pending details |
| PATCH | meeting-rooms/:id | Admin; full settings and current version |
| POST | meeting-room-requests | Admin/Manager/Collaborator; own PENDING request |
| GET | meeting-room-requests | Own/team/all according to role/reporting |
| GET | meeting-room-requests/:id | Scoped details and current conflicts |
| POST | meeting-room-requests/:id/approve | Authorized non-owner approver |
| POST | meeting-room-requests/:id/reject | Authorized non-owner; required comment |
| POST | meeting-room-requests/:id/cancel | Owner policy or Admin with audit comment |
| PATCH | meeting-room-requests/:id | Admin; future approved modification with audit comment |
| POST | meeting-rooms/:id/blocks | Admin; dated maintenance with reason |
| POST | meeting-room-blocks/:id/cancel | Admin; remove block with comment |
| GET | meeting-rooms/:id/history | Admin audit |
| GET | employees/:id/meeting-reservations | Own/authorized team/Admin profile integration |
| GET | meeting-room-analytics?date=YYYY-MM-DD | Admin room counts/booked minutes |

Reservation body: roomId, date, startTime, endTime, title, optional description,
participants. Requester/employee/status/approver cannot be supplied by the client.
Approve/reject/cancel body: {comment}. Modification uses the reservation fields
plus comment. Block body: date, startTime, endTime, reason. Room settings: name,
capacity, description, active, opensAt, closesAt, features (string list), version.
Explicit DTO parsers follow the existing validation convention, reject extra
fields, and return consistent 400/403/404/409 errors. No class-validator dependency
was introduced. Unauthorized roles are also restricted through NestJS role guards.

### Test results and demonstrations

Verification: backend build and 68 tests passed; frontend build and seven tests
passed. Existing Phase 1/2 suites remain green. The frontend build retains its
large-chunk warning; PostgreSQL test startup logs an existing pg query-deprecation
warning. No manual browser execution was performed.

Commands:

- `npm.cmd test --prefix backend` (builds backend and runs all tests).
- `npm.cmd test --prefix frontend` (Node 24 TypeScript test support).
- `npm.cmd run build --prefix frontend`.

meeting-time.test.cjs covers half-hour input, invalid ranges and dates, half-open
boundaries, Casablanca Ramadan UTC offsets, DST gaps/folds and 24:00 endings.
meeting-rooms.postgres.test.cjs runs real authenticated NestJS HTTP endpoints in a
randomly named disposable PostgreSQL database. It demonstrates scenarios 1-6 and
covers routing, private details, cross-division reports, reporting changes,
multiple pending requests, concurrent approvals, concurrent maintenance/approval,
blocked rooms, capacity, past/out-of-hours requests, cancellation rules, Admin
modifications/audit, version conflicts, notifications and analytics.
meeting-view.test.mjs demonstrates scenario 7's room-to-calendar target, available
multi-slot selection, pending selectability and refusal to bridge busy slots.
This verifies navigation logic but does not replace a browser walkthrough.

| Requested scenario | Automated result |
| --- | --- |
| 1 | A requests S.R2 tomorrow 10:00-11:00; responsible Manager approves. |
| 2 | B requests S.R2 10:30-11:30; approval returns 409, stays PENDING. |
| 3 | S.R2 11:00-12:00 is approved back-to-back. |
| 4 | Manager requests Meeting Room 1; Admin approves. |
| 5 | Manager rejects a pending proposal with a comment; requester receives one notification. |
| 6 | Admin blocks S.R3 10:00-12:00; new requests and pending approvals in that interval fail. |
| 7 | Map room-target/selection helpers navigate to the corresponding room calendar; manual rendering check below remains pending. |

### Manual browser verification checklist

Use an existing Admin, a Manager, two Collaborators linked to that Manager, and
an unrelated employee. Configure reporting in Collaborators employee-profile administration if needed.
Use tomorrow's Casablanca date so all examples remain in the future.

- [ ] Sign in as Collaborator A. On Office Map, click S.R2 (then repeat using
  keyboard Enter/Space). Confirm Meeting Room Reservations opens with S.R2 and
  the selected map date; room capacity reads 4. Repeat MR1/S.R3.
- [ ] Choose tomorrow, click 10:00 and then 10:30, and confirm the form is prefilled
  10:00-11:00. Enter title/participants and submit; confirm PENDING notice and
  orange own slots remain selectable.
- [ ] Sign in as the responsible Manager. Confirm the request and notification;
  approve and confirm purple slots, updated list and decision notification.
- [ ] As B, manually propose 10:30-11:30. Confirm PENDING conflict indicator;
  Manager cannot approve it. Confirm 11:00-12:00 can be approved afterward.
- [ ] As Manager, request MR1 for up to 14 people; confirm it reaches Admin,
  self-approval is unavailable, and Admin approval updates the calendar.
- [ ] Reject another pending request with a comment; confirm the owner's
  notification contains the room, date/time and comment exactly once.
- [ ] As Admin, add tomorrow's S.R3 maintenance interval. Confirm grey slots,
  backend rejection of manual requests into it, and pending approval failure.
  Remove it with a reason and confirm history is retained.
- [ ] Change room features, description, hours and capacity; reload and confirm
  persistence. Verify stale settings edits show a conflict and restrictive
  changes overlapping approved meetings require explicit resolution first.
- [ ] Cancel an own approved future meeting; confirm the interval becomes green.
  As Admin, cancel/modify another approved reservation with a reason and confirm
  requester notification and before/after audit. Verify repeat action is rejected.
- [ ] As an unrelated employee, confirm occupied slots expose no title, purpose,
  requester or participants, and unrelated pending markers are absent. Viewer
  can inspect availability but cannot request or mutate reservations.
- [ ] Open an employee profile and verify upcoming meeting summaries remain
  separate from workspace assignments and equipment records. Confirm stock/equipment and hybrid
  assignments still behave as in Phase 2.
- [ ] Verify date navigation, status/scope filters, narrow-screen layout, keyboard
  slot selection, refresh, notification navigation and displayed Casablanca times.

### Known limits and Phase 4 boundary

Opening hours are one daily window, shared by all weekdays; no holiday calendar,
recurrence, cross-midnight meeting, participant invitations or external calendar
integration is implemented. Maintenance blocks are single-date half-hour intervals.
Ambiguous DST slots are rejected. Owner approved-cancellation cutoff is the meeting
start; there is no configurable advance-notice policy. Concurrent safety depends
on using the meeting service for all writes. Other sessions refresh on demand.
Raw room configuration cannot silently displace an approved reservation.
Manual browser checklist items above remain unverified. Phase 4 has not started;
its implementation requires the user's approval.


## Office Management UI refinement

### Reference and scope

The supplied screenshots identify the oversized profile section and the desired
upper-right room swap. The complete workspace-booking-spec.md was read as a
visual/interaction reference. Its vanilla-JavaScript rebuild instructions, fake
hash-generated bookings/names, automatic dark mode, extra rooms and unrestricted
booking actions were deliberately excluded, as required by the corrected brief.
The application remains React/TypeScript with the existing NestJS domain APIs.
No dependencies, migrations, duplicate employee/equipment records or new booking
modes were introduced. Phase 4 business functionality has not started.

### Removed overview and preserved employee administration

The Workstation Assignments page no longer renders the Employee workspace profiles
section, employee-profile selector, responsible-manager selector, embedded attendance,
equipment or meeting summaries. Their unused manager-list request/state was removed.
The assignment form/list, requests and history remain, with no empty placeholder.

Workspace & Equipment stays available in the existing Collaborators employee
profile dialog, the assignment list's on-demand profile action and My Workspace.
The responsible-manager control moved to the Admin-only Reporting relationship
section of the Collaborators employee profile. It still calls the same authorized
PATCH employees/:id/manager endpoint. Managers and collaborators receive no new
reporting or assignment permissions. Profile cards show location/mode, assignment
period, current office/remote status and next office week. Existing borrowed assets
show their inventory reference, category, quantity, state and expected return in
compact rows/cards. Missing references are explicitly labelled, never invented.
The existing upcoming-meeting integration and backend profile data are retained.

### Shared geometry correction

The existing backend office-layout.ts is the single geometry source for the map,
room API position metadata, SVG transforms, hitboxes, labels and tooltips. The
application uses a simplified 900-unit floor, rather than the architectural
coordinate system in the visual reference. Its 80 validated desk coordinates and
IDs were preserved exactly; reference cluster ordering was not copied over them.
Only these four y coordinates changed, preserving the 130x130 room sizes:

| Resource | Previous x,y | Corrected x,y | Identity |
| --- | --- | --- | --- |
| S.R3 | 620,595 | 620,415 | Four-person meeting room |
| S.R2 | 750,595 | 750,415 | Four-person meeting room |
| B.6 | 620,415 | 620,595 | Private office |
| B.5 | 750,415 | 750,595 | Private office |

Geometry is not persisted in PostgreSQL, so no migration/configuration writes were
needed. Private-office assignability, room settings, reservations and employee
assignments remain attached to the original IDs. MR1 remains a 14-person room.
No kitchen, stockroom, technical room, prayer room, toilets, lockers or waiting
area was reintroduced.

### Map presentation and real availability

Reusable WorkspaceMap, OfficeMapDetails, OccupancyStatistics and
WorkspaceSchedulePreview components replace the previous inline rendering.
The map uses the supplied light palette, Scalian purple selection, mint availability,
soft shadows, carpet hatching, glass overlays, desk surfaces, chairs and monitors.
Small meeting rooms show four chairs; MR1 shows a conference table with fourteen.
Private offices retain office furniture and separate assignment rules. SVG
selection supports mouse and Enter/Space, clear selection, hover/focus treatment,
combined search/status filters, date/week navigation and 70-200% zoom with reset.
Nonmatching spaces remain dimmed for orientation rather than disappearing.

Desktop uses a flexible map with a 340px statistics/details column. At narrower
widths the sidebar moves beneath the map; on phones it becomes one column. The
floor can scroll horizontally within its card without widening the document.
Controls, empty/loading/error states and selected-space actions remain accessible.
No color-scheme media query or automatic dark mode was added. Refinement styles
are scoped to Office Management and its employee profile dialog.

Desk counts use only the 80 workstation resources, excluding all private offices
and meeting rooms. Occupied means actual assignment occupancy in the selected
period. An occupied out-of-service desk is counted as occupied, once; unavailable
counts otherwise-empty blocked/unassignable desks. Available + occupied + unavailable
therefore equals 80, and percentage is occupied/80 rounded. Loading/missing data
never presents a fabricated zero or availability count.

The existing availability response gained additive read-only occupiedDates and
periodDays fields, calculated with the existing backend occupies function. The
assignment, recurrence, permission and conflict-write logic did not change.
The seven-day view marks desks occupied on fewer than all selected dates as
Part-week occupancy, with dashed desk borders and an explicit partial count. Two
complementary hybrids can occupy every day of a desk's period; they count as one
occupied desk, not two. The details panel shows authorized assignments and the
next seven dates' actual availability. Unrelated users see only occupied status.

Meeting rooms use their real Phase 3 half-hour availability endpoint for the
selected date/time. They are not included in desk statistics or treated as
full-day workstations. Selecting a room shows capacity, opening hours, features,
an hourly availability strip, privacy-scoped next approved reservations, and a
link to the existing request/calendar screen. Pending requests never become
confirmed room occupancy. The toolbar explicitly distinguishes desk date/seven-day
availability from room half-hour availability. No Full Day/Morning/Afternoon
meeting chips or unrestricted Confirm booking action were added.

### Attendance calendar

The former 28 repeated workstation boxes are grouped into Monday-Sunday calendar
rows using the backend's exact attendance statuses. A 28-day window can occupy
five calendar rows when the first/last weeks are partial. Empty edge cells are
muted; green indicates office, grey remote and purple identifies the assigned
location/continuous assignment summary. Full-presentiel calendars show the
location once with a continuous-assignment indication rather than repeating its
ID in each day. Hybrid office/remote recurrence is never recalculated in the UI.
Assignment previews also reuse this calendar while retaining backend conflict
indicators and required pre-confirmation availability checks.

### Verification and artifacts

- Backend: 69 tests pass, including all Phase 1/2/3 regressions, geometry collision
  checks, exact row swap/IDs/capacities, unchanged desk endpoints and partial-week
  occupiedDates. Backend build passes as part of npm.cmd test --prefix backend.
- Frontend: 15 tests pass via npm.cmd test --prefix frontend. Coverage includes
  actual rendered SVG/profile/assignment/sidebar components, overview removal,
  keyboard attributes, room hourly action, search/filtering, desk-only statistics,
  zoom bounds, role actions, calendar grouping and existing meeting-slot tests.
- Frontend production build passes; its existing large-chunk warning remains.
- Headless Chrome checks pass at 1440x1100 and 390x1000. Actual browser checks cover
  room transforms/identities, workstation keyboard selection and authorized
  occupant, zoom/reset/clear, redundant overview removal, My Workspace inventory
  references/calendar, employee-admin manager controls, room-calendar navigation
  and responsive map/profile document width (390px, no document overflow).
- A mobile calendar min-content overflow found during visual inspection was fixed
  by constraining its grid/card and keeping horizontal scrolling inside the card.
- Screenshots and verification.json are saved under artifacts/office-ui. They use
  isolated QA accounts and real assignments in a disposable PostgreSQL database;
  no illustrative occupancy or QA records are seeded into the application DB.
- tools/office-ui-check.cjs can repeat the browser checks with locally installed
  Chrome, Node 24, PostgreSQL CREATEDB permission and existing dependencies. It
  starts temporary backend/Vite instances and a fresh Chrome profile, then removes
  its database and profile and stops its servers. Local headless flags are required
  for this Windows execution environment. No browser packages were installed.

Restart the backend when deploying the frontend so occupiedDates/periodDays are
served by the updated read endpoint. The frontend tolerates older boolean-only
availability while restarting, without inventing per-day detail.

The application database was not migrated, reset or modified. No commits were
created. The earlier Phase 3 checklist remains useful for manual business-workflow
acceptance; this refinement adds browser coverage for the changed UI paths.

### Remaining limits

The map is a simplified floor diagram, not a measured architectural survey.
Meeting-room colors describe the selected half-hour, not the whole day; desk
colors describe the selected date or seven-day period. Other browser sessions
refresh on demand as before. Narrow screens scroll the floor/calendar internally.
The surrounding dashboard/sidebar keeps its established Scalian styling; only
the Office Management presentation and employee profile presentation changed.
Browser QA used isolated fixture accounts. Its existing stream compatibility
warning and backend pg startup deprecation warning remain outside this refinement.


## Office workflow consistency refinement (24 November 2026)

This section supersedes the earlier My Workspace presentation and validation
counts above. The five Office tabs retain the light Office Map palette and reuse
the dashboard Modal, ConfirmModal, IconButton, FilterButton, StatusBadge and
Pagination components and established table utility styles. OfficeRequestTable
shares those controls between workspace requests and meeting reservations;
o application-wide design system or dependencies were added.

### Meetings: permitted hours and presentation

The maximum booking window is now 06:00-20:00 Casablanca wall time. Availability
returns exactly 28 half-hour slots for each room, including grey slots outside
narrower configured opening hours. The first is 06:00-06:30 and the last is
19:30-20:00. Calendar, map details, time selectors, request/edit forms and room
settings use the same bounds. Selectors intersect these bounds with room hours.
Backend reservation, approved modification, approval and maintenance validation
reject out-of-window intervals even for legacy rooms with wider opening hours.
Historical reservations remain readable; no migration rewrites or deletes them.
Existing Casablanca Ramadan offset and ambiguous/nonexistent-time handling stay
in place. Analytics opening minutes use the effective permitted opening window.

Compact capacity/availability room cards lead into a responsive calendar/form
layout. Consecutive available slots populate start/end selectors and duration.
Pending requests retain orange styling and remain selectable; approved is
purple, available mint, blocked grey and selection outlined in navy. Reservation
tables include search, scope/status filters, badges, details, scoped actions and
shared confirmation dialogs. Admin maintenance, room configuration, audit and
approved-reservation editing remain available.

### Workspace assignments and employee profiles

Workstation Assignments now contains only the assignment workflow. The former
listing, search, filters, count and list empty state have been removed from this
page. Backend APIs, assignment records and history remain intact. The form groups
employee/workspace, working mode, dates, schedule/availability and actions. Full
Presentiel and Hybrid are radio cards, finite end dates are optional through an
indefinite checkbox, and the existing backend preview supplies the four-week
calendar and checks the full conflict horizon before confirmation.

Authorized map users can modify/reassign with employee/workspace preselected or
cancel through confirmation. Employee Workspace & Equipment dialogs retain
borrowed inventory references, attendance, upcoming assignments and history;
expandable assignment controls provide edit/reassign/cancel without restoring
the redundant assignments page listing. Manager/private-office restrictions
remain enforced by existing backend policies.

My Workspace now shows the change-request workflow only. It no longer renders
the Workspace & Equipment profile card or its red missing-link warning. A unique
case-insensitive authenticated email match to an existing scoped employee profile
is required before request preview/submission. Unlinked users receive a concise
contextual note beside disabled actions; server-side profile validation is
unchanged. Admin continues to manage assignments directly. Collaborator-to-Manager
and Manager-to-Admin routing, approval conflict checks and self-approval rejection
remain unchanged.

Workspace Requests is a compact inbox with pending count, authorized employee
search, friendly status filters, paginated table, contextual empty states and
permission-scoped icon actions. Details show current/requested workspace, mode,
period, reason, backend-generated attendance preview, submitted/decision dates
and decision comment. Request history presents the persisted submission/current
decision facts; it does not invent a new event history. Approve/reject/cancel use
the existing confirmation component and Office success/error notifications.

### Validation and remaining limitations

- Backend: 72 tests pass, including authenticated PostgreSQL workflow, permissions,
  concurrency, 28-slot limits, boundary bookings, narrower hours, legacy pending
  approval rejection and historical reservation preservation. Production build
  passes as part of the backend test command.
- Frontend: 20 tests pass, covering rendered forms/tables/profile/map integration,
  allowed selectors/calendar slots, unique employee linking and disabled unlinked
  submissions. Production build passes.
- Headless Chrome: actual desktop (1440x1100) and mobile (390x1000) checks use a
  disposable database and real application services. All three calendars display
  28 slots, consecutive selection updates duration, request details open,
  assignment list removal and employee-profile equipment retention are verified,
  and linked/unlinked My Workspace forms have the expected contextual guards.
  Map interactions and mobile document width remain covered; no runtime
  exceptions were reported. Screenshots/verification are in artifacts/office-ui.
- The application database was not reset, migrated or seeded. QA records exist
  only in the disposable database, which is removed after browser validation.
  No commit or push was performed.

Existing frontend bundle-size and development stream compatibility warnings and
PostgreSQL startup deprecation warnings remain. Cross-session refresh remains
manual. Browser QA covers selected UI paths; exhaustive role, approval and
concurrency cases are exercised by authenticated backend integration tests.
Legacy reservations outside the permitted window remain in lists/history but
have no nighttime calendar cells. Existing wider room configurations are not
silently rewritten; subsequent settings saves must select permitted hours.
