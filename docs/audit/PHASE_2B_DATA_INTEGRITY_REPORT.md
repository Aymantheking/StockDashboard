# Phase 2B database and inventory integrity report

Date: 2026-11-28 (Africa/Casablanca). Branch: `AyDo-Task-22`.
Baseline/pre-commit HEAD: `21ac65dc43b84339c26f7675fc8dbeb1000b257a`.
Initial working tree: clean. Pre-review HEAD is recorded above. No pushes, merges or history rewrites; the final review authorizes a local Phase 2B commit.

## A. Executive summary

Implemented DB-001, DB-002, DB-003 and TEST-002 changes in source and validated
against isolated disposable PostgreSQL databases. No new migration, stock repair,
record deletion, credential change or application startup was performed against
the existing application database. Existing-data inspection used an explicitly
read-only transaction and printed only aggregate counts/catalog definitions.

Workspace tables are now migration-owned, production synchronization is disabled,
and fresh installations have a frozen migration baseline for all twelve legacy
tables. A new forward repair restores workspace protections, rejecting incompatible
history rather than rewriting it. Existing migration files are unchanged.

Inventory, request, legacy reservation, procurement, missing-item, rating and
related notification writes now share transaction-scoped repositories and a
PostgreSQL transaction advisory lock. The same-part reservation defect was
reproduced before fixing it (available 5 instead of 8) and is now covered by
stock-conservation, real-concurrency and injected-failure rollback tests.

Final validation: **126 backend + 26 frontend = 152 passing tests**, including
all 110 baseline tests and 42 additional counted tests (41 subtests plus their
parent). Both production builds and backend unused-symbol checks pass. Frontend
lint remains 32 errors and 7 warnings. Authentication browser validation passes.
Docker runtime remains unavailable. This is a pre-commit review report; the user authorized the final local commit. Application deployment
and migration approval remain separate.

## B. Generated artifact cleanup

`git rm -r --cached` removed the following generated files from the index while
preserving local copies under `artifacts/auth-security/`:

- `after-dashboard-logout.png`, `after-office-logout.png`, `after-pending-logout.png`
- `manager-after-switch.png`, `collaborator-after-switch.png`, `invalid-token-login.png`
- `original-logout.png`, `original-logout.json`, `verification.json`

Search/review found no fixture/configuration consumers of those JSON files; they
are evidence outputs. Authentication tests and both existing browser scripts are
preserved. Markdown security reports and historical Office evidence/assets are
preserved. The existing auth browser tool already writes under the newly ignored
`/artifacts/auth-security/`. `/artifacts/generated/` is the ignored location for
future generated evidence; future phases must not add generated screenshots,
recordings or verification dumps unless explicitly requested.

Evidence was reviewed without copying credential values into reports. The PNGs
show synthetic QA identities/scoped fixture data; no actual application employee
records, passwords or JWTs were found. The script creates random ephemeral
credentials and records no such values. Local evidence was regenerated during
validation; it remains ignored. Existing Git history was not rewritten. At implementation handoff, artifact removals were staged to untrack them and
implementation/docs edits were unstaged. The final user-authorized commit includes
all reviewed Phase 2B paths.

## C. Workspace schema comparison and migration strategy

| State | Observed behavior/protections |
| --- | --- |
| Original intended migrations | Employee/workspace/creator FKs, date/mode/hybrid checks, request status/current assignment/approver FKs, audit FKs, active workspace/employee partial index |
| Previous entity metadata | Scalar-only synchronizable workspace entities; no matching relation/check/index metadata |
| Existing application catalog (read only) | Assignment/request/audit tables lack intended FKs/checks; assignment/request indexes show only their PKs |
| Fresh migration-only isolated DB | Legacy baseline creates required legacy tables first; original migrations then create Office/workspace/meeting tables with protections; repair fills remaining gaps |
| Isolated old-metadata synchronization | Re-enabling the former scalar metadata and synchronizing removes workspace FK/check protections; this is reproduced evidence of a possible cause, not a claim to reconstruct the live incident |
| Repaired metadata/schema | Office workspace/assignment/request/audit tables opt out of synchronization like meeting tables; forward repair restores FKs/checks/index; collaborator manager relation matches its FK |

The new `InitializeLegacySchema1793000000000` freezes current legacy table DDL.
It creates tables only when none exist, skips a complete existing legacy table
set only after validating the frozen schema contract, and rejects partial/incompatible provisioning. It contains no password defaults, stock
conversion or existing-row updates. Its earlier timestamp places it before the
original additive migrations on fresh installs; it is also safe as a newly
pending migration on the supported existing schema. Both application and CLI
register the same migration list. A compiled CLI command is available for a
production image without development ts-node dependencies.

`RepairWorkspaceIntegrity1795000000000` locks affected tables exclusively and
adds validated constraints and the migration-contract index. Equivalent FKs/indexes
are reused; named checks may coexist with original equivalent checks. It closes
the SQL CHECK NULL loophole for hybrid officeWeek. Invalid existing rows abort
and roll back DDL. It does not remove rows or merge duplicates. No new general
indexes, stock constraints or identity uniqueness rules were added.

Production ignores DB_SYNCHRONIZE=true. Elsewhere synchronization requires an
explicit true flag; templates and Compose default false. Optional development
sync cannot remove migration-owned workspace/meeting protections. A test verifies
production startup with an attempted true override and unchanged existing stock.
A separate test confirms migration-only fresh initialization, current-schema
upgrade/no-op baseline, missing-protection repair, repeat migrations, history
preservation, valid onsite/hybrid rows, invalid references/schedules, sync and
restart. An incompatible fixture row proves repair rollback without deletion.

Read-only compatibility checks against actual application data found:

| Check | Result |
| --- | --- |
| Assignment count | 4 |
| Change-request count | 0 |
| Orphan employee/workspace/creator | 0 |
| Invalid date/mode/hybrid configuration | 0 |
| Exact active duplicate schedule groups | 0 |
| Invalid request current-assignment/approver/status | 0 |
| Orphan audit assignment/actor | 0 |
| Orphan responsible manager | 0 |

These are aggregate point-in-time results, not permission to apply a migration.
The live constraints remain unchanged. The preflight tool must be rerun before
any separately approved deployment. Partially provisioned/older divergent schemas
require explicit review; automatic synchronization is not a substitute.

## D. Transaction strategy and operation review

`inventoryTransaction` begins an explicit READ COMMITTED TypeORM transaction and obtains PostgreSQL
transaction advisory lock `(73424, 2)` **before any mutable reads**. Each service
constructs a transaction-scoped instance with every repository obtained from
that EntityManager. Notifications and settings have explicit manager binders.
There are no related writes through the original injected repositories inside
these transactions, and no network notification side effects outside the DB.

One coarse per-database lock deliberately serializes participating mutations,
including different stock rows and new-reference creation. It avoids opposite
part ordering and absent-row races without changing the stock model. Commit or
rollback releases it automatically; no application-memory mutex is used.
Existing workspace `(73421, 2)`, meeting-room and Admin-initialization locks are
unchanged and have separate namespaces. Operational writers must run the new
version together; old processes/manual SQL do not participate. The throughput
cost and potentially longer lock waits are an explicit limitation, not a query
optimization claim. No row-level lock ordering is needed among cooperating stock
writers because they acquire the same advisory lock first.

| Operation / initial state and preconditions | Transaction writes and side effects | Repetition/failure/concurrency behavior |
| --- | --- | --- |
| Parts create/update/remove; existing role/division and stock validation | Part fields and compatibility quantity/status; retain authorized absolute edit semantics | Serialized against holds/receipts; rollback on failure; no automatic existing stock conversion |
| Part request create; valid employee, division, dates and available quantity | Resolve/create existing employee workflow, Pending request, existing manager/Admin notification recipients | Creation does not hold stock; notification failure rolls back creation; repeated explicit submissions remain separate requests |
| Pending request approve/reject; existing scope checks | Approval moves available to reserved/borrowed; status/comment; resolve actionable notification and notify employee. Rejection changes status and notifications only | Status read under lock prevents repeated consumption; insufficient stock changes nothing; any later failure rolls back stock/status/notices |
| Active request direct return | Remove reserved/borrowed hold, restore available, total/compatibility fields, return metadata, existing rating rule/history and employee notification | Returned/damaged/inactive rejected; concurrent return releases once; rating/notification failures roll back all writes |
| Declare return from active request | Return Pending status, declared good/damaged split and manager/Admin notification | No stock release until confirmation; quantities must total the full request; repeated invalid transition rejected |
| Confirm Return Pending | Remove original held bucket; add good to available, damaged to damaged bucket; confirmed status, rating/history, actionable resolution and employee notification | Serialized transition; duplicate confirmation rejected; rollback restores quantities, rating/history, status and notification state |
| Mark active request damaged | Remove held bucket, add damaged bucket, existing fixed damage rating/history and status | Original rating rule/absence of notification unchanged; repeated transition rejected; all writes atomic |
| Legacy reservation create/update/remove/borrow/return | Existing division checks; available/reserved/borrowed buckets and compatibility fields plus reservation history row | Same-part update reuses current object; cross-part operation rolls back together; no clamping/releasing nonexistent holds; repeated borrow retains original no-op contract |
| Purchase create/update/order/approve/transit/cancel/remove | Existing validation, scope, self-approval and source identity rules; existing pending aggregation and relevant notifications | State read/update atomic; simultaneous aggregation cannot lose increments; completed transition attempts rejected; new submissions can intentionally aggregate (no new HTTP idempotency key) |
| In Transit purchase receive | Optional admin details, matching owned/source stock or new inventory, Received status/date, requester and matching missing-item notifications | Same purchase credits once; different receipts serialize absent-reference lookup; stock/status/notices all roll back on failure |
| Missing item create/approve/reject | Existing employee/source scope; status, linked pending purchase on approval, original recipients and actionable resolution | Repeated approval cannot create another purchase; failed purchase/notification creation rolls back request transition |
| Manual collaborator create/update/remove/rating and stock startup initialization | Existing employee/rating rules; rating history with same manager; demo reservation initialization serialized | Avoids lost rating writes across stock returns/manual changes; no alteration to role rules or identity policy |
| Pending purchase reminders | Notification rows and lastReminderAt in one scoped transaction | Cannot overwrite a concurrently received purchase status through an old snapshot; existing recipient/reminder rules retained |

The narrow workspace reporting persistence change updates only responsibleManagerId,
then reloads the employee. It avoids overwriting a concurrent return rating from a
stale employee object. No reporting permission, scheduling algorithm or workflow
rule changes. Return-rating writes likewise update only the rating column.

Stock semantics remain: total = available + reserved + borrowed + damaged;
quantity mirrors available. Reads retain calculated status using the existing
low-stock threshold; stored mutation status retains existing Available/Not Available
compatibility behavior. Reservation borrowing moves reserved to borrowed without
changing available/total. Returns restore held stock or classify damaged stock;
receipts increase total and available together. Previously inconsistent held
buckets now fail closed for review rather than clamp to zero and manufacture stock.
No historical quantities are automatically normalized.

## E. Legacy reservation defect analysis

Before the fix, the new isolated test failed with actual available **5**, expected
**8**: initial available 10; create Reserved quantity 3 => available 7; update to 2
should release 3 => 10 then hold 2 => 8. The old update loaded the new part at 7,
separately loaded/released the prior hold to 10, then saved the stale new-part
object at 5. It also lacked an encompassing transaction.

The update now uses the same current Part object when part IDs match, within the
shared transaction. Different-part updates are serialized and atomic. Guarded
release checks replace Math.max clamping; returned-only history never releases
stock on deletion. Returned history cannot be reactivated, consistent with the
existing explicit borrow/return endpoint guards. A failing new-part hold or final
reservation write rolls back both part updates and the original reservation.
The previously failing 3-to-2 test now passes with available 8, reserved 2.

## F. Actual legacy reservation transition matrix

Only Reserved, Borrowed and Returned exist in the legacy enum/API/UI. There is no
Pending or Cancelled legacy status. Cancellation remains DELETE and removes the
legacy record as before; other records/history are not migrated or removed.

| Current | Requested action/status | Allowed | Stock effect | Side effects |
| --- | --- | --- | --- | --- |
| New | Reserved | Yes after existing validation | available -q, reserved +q | Create reservation |
| New | Borrowed | Yes | available -q, borrowed +q | Create reservation |
| New | Returned | Retain existing historical-entry contract | None | Create non-holding history |
| Reserved | Reserved update (quantity/part) | Yes | Release old hold, apply new hold | Preserve row ID; atomic cross-part changes |
| Reserved | Borrowed | Yes | reserved -q, borrowed +q | Status update; available unchanged |
| Borrowed | Borrowed via markBorrowed | Existing no-op retained | None | No duplicate borrow |
| Borrowed | Borrowed quantity/part update | Existing administrative contract retained | Release old borrow, apply new borrow | Atomic update |
| Borrowed | Reserved via generic update | Existing generic update behavior retained | borrowed hold released; reserved hold applied | No new business rule invented |
| Reserved / Borrowed | Returned | Yes | Held bucket -q, available +q | Whole reservation returned |
| Returned | Returned via return endpoint | No (existing guard) | None | Error, no writes |
| Returned | Returned metadata update | Existing contract retained | None | History fields only |
| Returned | Reserved / Borrowed | No | None | Reject resurrection (closes generic-update bypass) |
| Any existing | DELETE | Existing contract retained | Release only if active hold exists | Remove row; second DELETE not found |
| Any | Unknown status/invalid quantity/insufficient stock | No | None | Validation error/rollback |

Incremental partial return is not supported by the legacy contract. Newer requests
support splitting a complete return into good and damaged quantities, totaling the
original request. A smaller incomplete split is rejected. This phase does not
invent partial-completion status names or change endpoints. Borrowed-to-Reserved
generic editing remains available rather than assuming a new business restriction.

## G. Test and validation results

| Check | Baseline | Final |
| --- | --- | --- |
| Backend (`npm.cmd test --prefix backend`, includes production build) | 84 | 126 pass, zero failed/skipped |
| Frontend (`npm.cmd test --prefix frontend`) | 26 | 26 pass, zero failed/skipped |
| Total | 110 | 152 passing |
| Frontend production build | Passing | Passing; existing bundle-size warning |
| Backend unused locals/parameters with build tsconfig/noEmit | Passing | Passing |
| Frontend lint | 32 errors / 7 warnings | Same; nonzero exit is retained debt |
| Authentication browser tool | Passing | Passing with ignored local evidence |
| Migration compatibility / concurrency / rollback | Missing coverage | New real PostgreSQL suite passes |
| Docker | Unavailable | Client present; config inaccessible and daemon pipe absent; not runtime validated |
| Git whitespace/scope | Clean baseline | git diff --check passing; no frontend/branding/geometry changes |

The new suite uses actual DB transactions. A held gate lock forces independent
connections to overlap and observes waiting locks via pg_locks before releasing
them. Assertions inspect final persisted buckets/statuses, not only responses.
Tests include competing insufficient-stock approvals/reservations, same-reservation
edits, cancellation vs borrowing, duplicate legacy/request returns, opposite-part
updates, same and distinct purchase receipts, absent-reference stock creation and
missing-item approval. Trigger-based failures exercise post-stock request status,
post-stock purchase status, rating history, notification insertion and multi-part
rollback. Notification failure after rating changes verifies all are undone.

All existing tests/assertions are retained. Only the original workspace test's
setup DROP becomes DROP TABLE IF EXISTS: migration-owned tables no longer arise
from synchronize, and the test still explicitly recreates them through the
original migrations and runs every original assertion. An initially exposed entity
import cycle was fixed by importing the existing organization enums directly into
User rather than through Collaborator; enum values, table columns and API contract
remain identical. No existing assertion was removed, skipped or weakened.

The original Office suites still verify 80 desks, seven offices, three rooms,
private-office and manager/Admin permissions, self-approval prevention, hybrid
recurrence, assignment history, equipment integration, room privacy/conflicts,
half-open intervals, 06:00-20:00 hours and Africa/Casablanca behavior. Authentication
and division-access suites remain passing. Backend test migrations/record deletions
and browser fixture cleanup were confined to disposable named databases.

## H. Deployment and migration instructions

See [migration and recovery runbook](../database/PHASE_2B_MIGRATIONS.md) for required
backups, fresh and existing installation procedures, read-only preflight, compiled
CLI commands, explicit development opt-in and forward-repair/rollback policy.

Do not deploy/restart against valuable data before review: existing startup still
runs pending migrations. Keep old writers offline for an approved maintenance
window. Rehearse a restored copy, verify schema/history/stock before and after,
then start one API instance and validate workflows. No existing migration source
was edited; no destructive down migration is supplied. Incompatible or partial
schemas stop for manual review. Do not repair records merely to force migration
through. No application migration was applied in this implementation.

## I. Remaining limitations and deferred work

- Coarse inventory locking limits concurrent write throughput; production load
  behavior is not benchmarked. Manual SQL/old application writers bypass it.
- Production/container runtime validation remains unavailable. The compiled
  migration CLI and attempted production sync override were tested in Node against
  disposable PostgreSQL; this does not prove Linux container runtime compatibility.
- Migration coverage targets a clean install and current prior schema; partially
  provisioned/divergent historical schemas require explicit maintenance planning.
- Existing stock conversion is no longer automatic. Historical inconsistency is
  rejected when a held bucket is insufficient and otherwise requires authorized
  review; no blanket repair or stock constraints were applied.
- Genuine new submissions remain distinct or follow existing pending purchase
  aggregation. There is no new general HTTP idempotency-key system or incremental
  partial-return workflow.
- Auth limitations remain: configure a valid JWT_SECRET before restart; seeded
  historical passwords need manual review/rotation; client logout does not revoke
  issued JWTs. No secrets/passwords were rotated.
- DB-004/005, SEC-003, query/bundle optimization, dependency upgrades, pagination,
  broad duplication and repository-wide lint cleanup remain deferred. No Phase 2C.

## J. Git summary and file inventory

The snapshot below records the pre-commit review state: only generated auth
artifact removals were staged and implementation was available in the working tree. No unrelated user changes existed at baseline. Original migration
files, Office screenshots, branding, map geometry, controllers/guards and frontend
source remain unchanged. Dependencies/lockfiles are unchanged; package.json adds
only the compiled migration script.

Pre-commit branch: AyDo-Task-22. HEAD: 21ac65dc43b84339c26f7675fc8dbeb1000b257a.
`git diff --stat` excludes staged deletions/new untracked files, so the aggregate
tracked diff and new-file inventory are also included below.

### Modified files

- `.env.example`
- `.gitignore`
- `PROJECT_ARCHITECTURE.md`
- `README.md`
- `backend/.env.example`
- `backend/package.json`
- `backend/src/app.module.ts`
- `backend/src/database/data-source.ts`
- `backend/src/modules/collaborators/collaborator.entity.ts`
- `backend/src/modules/collaborators/collaborators.service.ts`
- `backend/src/modules/missing-item-requests/missing-item-requests.service.ts`
- `backend/src/modules/notifications/notifications.service.ts`
- `backend/src/modules/office/office-workspace.entity.ts`
- `backend/src/modules/office/workspace-assignment.entity.ts`
- `backend/src/modules/office/workspace.service.ts`
- `backend/src/modules/parts/parts.service.ts`
- `backend/src/modules/purchases/purchases.service.ts`
- `backend/src/modules/requests/requests.service.ts`
- `backend/src/modules/reservations/reservations.service.ts`
- `backend/src/modules/settings/settings.service.ts`
- `backend/src/modules/users/user.entity.ts`
- `backend/test/workspace.postgres.test.cjs`
- `docker-compose.yml`
- `docs/auth/SECURE_AUTH_SETUP.md`

These cover configuration/registration, transaction boundaries and scoped effects,
workspace schema ownership/manager FK metadata, the import-cycle fix, the narrow
reporting column update, test setup and accurate runbooks. Each operation's intent
and compatibility are described above.

### Added files

- `backend/src/common/inventory-transaction.ts`
- `backend/src/database/legacy-schema-contract.ts`
- `backend/src/database/migrations/1793000000000-InitializeLegacySchema.ts`
- `backend/src/database/migrations/1795000000000-RepairWorkspaceIntegrity.ts`
- `backend/test/data-integrity.postgres.test.cjs`
- `docs/audit/PHASE_2B_DATA_INTEGRITY_REPORT.md`
- `docs/database/PHASE_2B_MIGRATIONS.md`
- `tools/legacy-schema-check.cjs`
- `tools/workspace-integrity-check.cjs`

The helper scopes inventory transactions; the two new migrations initialize a
fresh legacy schema and repair workspace protections; the new test suite validates
them and stock workflows; the read-only tool/runbooks/report support deployment
review. No generated outputs are added.

### Deleted from tracking (local copies retained)

- `artifacts/auth-security/after-dashboard-logout.png`
- `artifacts/auth-security/after-office-logout.png`
- `artifacts/auth-security/after-pending-logout.png`
- `artifacts/auth-security/collaborator-after-switch.png`
- `artifacts/auth-security/invalid-token-login.png`
- `artifacts/auth-security/manager-after-switch.png`
- `artifacts/auth-security/original-logout.json`
- `artifacts/auth-security/original-logout.png`
- `artifacts/auth-security/verification.json`

### git status --short

```text
 M .env.example
 M .gitignore
 M PROJECT_ARCHITECTURE.md
 M README.md
D  artifacts/auth-security/after-dashboard-logout.png
D  artifacts/auth-security/after-office-logout.png
D  artifacts/auth-security/after-pending-logout.png
D  artifacts/auth-security/collaborator-after-switch.png
D  artifacts/auth-security/invalid-token-login.png
D  artifacts/auth-security/manager-after-switch.png
D  artifacts/auth-security/original-logout.json
D  artifacts/auth-security/original-logout.png
D  artifacts/auth-security/verification.json
 M backend/.env.example
 M backend/package.json
 M backend/src/app.module.ts
 M backend/src/database/data-source.ts
 M backend/src/modules/collaborators/collaborator.entity.ts
 M backend/src/modules/collaborators/collaborators.service.ts
 M backend/src/modules/missing-item-requests/missing-item-requests.service.ts
 M backend/src/modules/notifications/notifications.service.ts
 M backend/src/modules/office/office-workspace.entity.ts
 M backend/src/modules/office/workspace-assignment.entity.ts
 M backend/src/modules/office/workspace.service.ts
 M backend/src/modules/parts/parts.service.ts
 M backend/src/modules/purchases/purchases.service.ts
 M backend/src/modules/requests/requests.service.ts
 M backend/src/modules/reservations/reservations.service.ts
 M backend/src/modules/settings/settings.service.ts
 M backend/src/modules/users/user.entity.ts
 M backend/test/workspace.postgres.test.cjs
 M docker-compose.yml
 M docs/auth/SECURE_AUTH_SETUP.md
?? backend/src/common/inventory-transaction.ts
?? backend/src/database/legacy-schema-contract.ts
?? backend/src/database/migrations/1793000000000-InitializeLegacySchema.ts
?? backend/src/database/migrations/1795000000000-RepairWorkspaceIntegrity.ts
?? backend/test/data-integrity.postgres.test.cjs
?? docs/audit/PHASE_2B_DATA_INTEGRITY_REPORT.md
?? docs/database/
?? tools/legacy-schema-check.cjs
?? tools/workspace-integrity-check.cjs
```

### git diff --stat

```text
 .env.example                                       |  2 +-
 .gitignore                                         |  4 ++
 PROJECT_ARCHITECTURE.md                            | 12 ++--
 README.md                                          | 17 +++--
 backend/.env.example                               |  2 +-
 backend/package.json                               |  1 +
 backend/src/app.module.ts                          |  8 ++-
 backend/src/database/data-source.ts                |  4 +-
 .../modules/collaborators/collaborator.entity.ts   |  7 ++
 .../modules/collaborators/collaborators.service.ts | 26 ++++++--
 .../missing-item-requests.service.ts               | 23 +++++--
 .../modules/notifications/notifications.service.ts | 16 ++++-
 .../src/modules/office/office-workspace.entity.ts  |  2 +-
 .../modules/office/workspace-assignment.entity.ts  |  6 +-
 backend/src/modules/office/workspace.service.ts    |  5 +-
 backend/src/modules/parts/parts.service.ts         | 76 ++++++----------------
 backend/src/modules/purchases/purchases.service.ts | 35 +++++++---
 backend/src/modules/requests/requests.service.ts   | 37 ++++++++---
 .../modules/reservations/reservations.service.ts   | 50 +++++++++-----
 backend/src/modules/settings/settings.service.ts   |  4 +-
 backend/src/modules/users/user.entity.ts           |  2 +-
 backend/test/workspace.postgres.test.cjs           |  2 +-
 docker-compose.yml                                 |  2 +-
 docs/auth/SECURE_AUTH_SETUP.md                     | 12 ++--
 24 files changed, 222 insertions(+), 133 deletions(-)
```

### Aggregate tracked git diff HEAD --stat

```text
 .env.example                                       |   2 +-
 .gitignore                                         |   4 ++
 PROJECT_ARCHITECTURE.md                            |  12 ++--
 README.md                                          |  17 +++--
 artifacts/auth-security/after-dashboard-logout.png | Bin 992372 -> 0 bytes
 artifacts/auth-security/after-office-logout.png    | Bin 992372 -> 0 bytes
 artifacts/auth-security/after-pending-logout.png   | Bin 992372 -> 0 bytes
 .../auth-security/collaborator-after-switch.png    | Bin 78540 -> 0 bytes
 artifacts/auth-security/invalid-token-login.png    | Bin 973355 -> 0 bytes
 artifacts/auth-security/manager-after-switch.png   | Bin 92333 -> 0 bytes
 artifacts/auth-security/original-logout.json       |   9 ---
 artifacts/auth-security/original-logout.png        | Bin 7129 -> 0 bytes
 artifacts/auth-security/verification.json          |  20 ------
 backend/.env.example                               |   2 +-
 backend/package.json                               |   1 +
 backend/src/app.module.ts                          |   8 ++-
 backend/src/database/data-source.ts                |   4 +-
 .../modules/collaborators/collaborator.entity.ts   |   7 ++
 .../modules/collaborators/collaborators.service.ts |  26 +++++--
 .../missing-item-requests.service.ts               |  23 +++++--
 .../modules/notifications/notifications.service.ts |  16 ++++-
 .../src/modules/office/office-workspace.entity.ts  |   2 +-
 .../modules/office/workspace-assignment.entity.ts  |   6 +-
 backend/src/modules/office/workspace.service.ts    |   5 +-
 backend/src/modules/parts/parts.service.ts         |  76 ++++++---------------
 backend/src/modules/purchases/purchases.service.ts |  35 +++++++---
 backend/src/modules/requests/requests.service.ts   |  37 +++++++---
 .../modules/reservations/reservations.service.ts   |  50 +++++++++-----
 backend/src/modules/settings/settings.service.ts   |   4 +-
 backend/src/modules/users/user.entity.ts           |   2 +-
 backend/test/workspace.postgres.test.cjs           |   2 +-
 docker-compose.yml                                 |   2 +-
 docs/auth/SECURE_AUTH_SETUP.md                     |  12 ++--
 33 files changed, 222 insertions(+), 162 deletions(-)
```

## Final technical review (2026-11-28)

Reviewed both new migrations, the full staged/unstaged diff, participating services,
original tests and setup, browser scripts/evidence, and the migration runbook.
Fixed the table-presence-only compatibility gap by introducing a frozen legacy
catalog contract. Required columns/types/defaults/nullability, enum label sets,
generated/primary keys, uniqueness, FKs/checks and validation state are checked
before accepting an existing schema. No data is rewritten. The read-only check
passes against the actual installation; notification enum labels are identical
but ordered differently after additive migrations, which the validator correctly
accepts because no workflow uses enum ordinal ordering. Removed-initializer
preflight counts are zero; older installations with candidates must stop for an
explicit maintenance plan. No application startup or migration was run there.

Hardened workspace repair to reject incorrect constraints/indexes that happen to
use the expected name, validate existing NOT VALID protections, and compare
expected CHECK/FK expressions using PostgreSQL parsing. Its transient parsing
constraints are added/dropped under the same transaction/exclusive lock; failures
leave neither probes nor partial protections. Existing migration files remain
unchanged.

Nested stock work now explicitly reuses an active caller transaction manager.
A real nested ReservationsService test verifies the same backend connection,
completion without self-deadlock and outer rollback of stock/reservation writes.
All normal service entry points acquire the coarse lock before mutable reads;
scoped notification/settings helpers retain the same manager. Existing authorization
checks are unchanged. Returned-to-active generic editing is rejected consistently
with the existing terminal-return/mark-borrowed endpoint guards; no UI revival
workflow exists, and historical Returned metadata editing remains supported.

Six added counted regression cases cover: an earlier-timestamp migration executed
through the actual runner with later ledger entries present (employee/inventory/
reservation/purchase/workspace rows preserved); complete but incompatible schema
variants; additive enum ordering and missing labels; colliding workspace constraint/
index names; DDL+ledger rollback through a deliberately failing migration; and
nested transaction connection/rollback behavior. The existing production startup
test also proves removed normalization/reference rewrites do not return, and its
read-only preflight flags those synthetic maintenance candidates without printing
values. No original assertion was removed or weakened.

Final results: 125 backend, 26 frontend, **151 total**, zero failures/skips; both
production builds and backend unused-symbol checks pass. Frontend lint remains
32 errors and 7 warnings with unchanged frontend files/rules. Browser authentication
checks pass with local ignored evidence. Secret-signature/scope checks found no
new secrets, generated outputs, frontend/branding/map or applied-migration edits.
Only the nine evidence removals were initially staged; the final commit includes
only reviewed Phase 2B paths. No deployment or credential rotation is performed.

Operational prerequisites: use a verified backup/restoration rehearsal, stop old
writers, run both read-only preflights, use exactly one migration process/API
initializer while migrations are pending, verify schema/history/stock before
scaling instances, and retain a valid JWT_SECRET. TypeORM auto-migration startup
is not a distributed migration lock. Startup is not read-only: collaborator email
compatibility/demo employees, empty stock/demo holds, suppliers and missing settings
can still write under existing conditions. Inventory lock waits have no new
application timeout; PostgreSQL session/role limits govern them. HTTP timeout alone
does not imply rollback. Docker runtime remains unverified and no actual application
data was modified.

## Follow-up final review (2026-11-29)

Baseline for this follow-up: committed Phase 2B implementation
`3ddff13505aa8cf80893feaae1717fd116f96d51` on AyDo-Task-22.
The only pre-existing uncommitted change compared unique key columns as an
unordered set. Reviewed and retained that correction: column order does not alter
full-table uniqueness, unlike ordered foreign-key column mappings, which remain
unchanged. Added one real PostgreSQL regression case that creates a reversed
composite unique index, confirms compatibility, then proves partial indexes and
different column sets are rejected. The original fixture index is restored by
transaction rollback; no application schema/data is used.

Review exposed and fixed a related acceptance gap: a partial unique index could
satisfy the old index check even though it did not protect the entire table.
Catalog validation now requires indisunique, indisvalid and indisready, rejects
predicates/expressions, considers only key columns (not INCLUDE payload columns),
and compares the complete key set without ordering. It never creates or changes
an application index. No previously applied migration source, stock workflow,
authorization check or original test assertion was changed.

Repeated validation: 126 backend tests and 26 frontend tests, **152 total**, all
passing with no skips/failures. Both production builds, backend unused-symbol
checks and authentication browser validation pass. Frontend lint remains the same
32 errors and 7 warnings. Generated authentication evidence stays ignored and
untracked; historical Office assets and branding remain unchanged. The review is
limited to the schema validator, its regression test and this report. No Phase 2C
implementation or dependency change is included.

The previously documented migration/transaction/transition review remains valid.
In particular, the 3-to-2 hold leaves 8 available and 2 reserved; independent
connections overlap in concurrency tests; meaningful trigger failures roll back
stock/status/rating/notification changes; earlier-timestamp migrations and nested
transaction reuse are tested. Deployment still requires a verified backup and
restoration rehearsal, both read-only preflights, a maintenance window with old
writers stopped, exactly one migration runner, a valid JWT_SECRET and schema/
stock/history verification before scaling. Docker runtime remains unverified;
coarse inventory lock waits follow PostgreSQL timeout settings; API startup can
write existing compatibility/demo/default data. No migration or API startup was
performed against the existing application database, and no credentials were
rotated. No push, merge or history rewrite is performed. The local follow-up commit
uses the user-requested Phase 2B message and leaves a clean working tree.
