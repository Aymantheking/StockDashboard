# Phase 3C backend service architecture

**2026-12-01 · Africa/Casablanca**

Phase 3C started on a clean `AyDo-Task-22` at `7e669c4f476dbfad115770abedbd397a1dd3f746`. The local branch, remote-tracking ref and live remote all pointed to that commit, which records the Phase 3B final review. The implementation remains unstaged.

## Summary and audit findings

The repository audit identified services that combined several business responsibilities with orchestration. Phase 2B supplied transaction and lock boundaries, Phase 2C hardened identity and authorization, and Phase 3A shared employee resolution and notification construction. Phase 3C separates feature validation, scoped stock and rating effects, analytics, notification summaries and reminders, and room availability. Controllers, DTOs, public service methods and transaction ownership are preserved.

The plan was to extract pure rules and calculations first, followed by narrowly scoped operations that can accept an existing repository or manager. Requests, purchases, analytics, notifications and Office were built and tested incrementally.

```mermaid
flowchart LR
  C[Controllers] --> S[Services combine authorization, queries, calculations and writes]
  S --> R[TypeORM repositories]
```

```mermaid
flowchart LR
  C[Controllers] --> S[Services own authorization, workflows and transactions]
  S --> P[Feature-local policies and calculations]
  S --> W[Stock receipt, rating and reminder operations]
  S --> M[Scoped manager and repositories]
  W --> M
```

## Service boundaries

| Service | Extracted responsibility | Service retains |
| --- | --- | --- |
| Requests | `requests/request-validation.ts` owns creation, UTC date and return validation. `requests/request-stock.ts` owns held-bucket release and totals. `requests/request-return-rating.ts` owns penalties and history, taking scoped settings and repositories. | Owner/division checks, employee resolution, status transitions, saves and notifications. Legacy return selects a held bucket by status, while confirmation selects it by request type. |
| Purchases | `purchases/purchase-policy.ts` owns input, edit authorization, source protection and status preconditions. `purchases/purchase-receipt.ts` owns receipt field checks and stock credit through a supplied repository. | Admin and Manager workflow decisions, self-approval policy, origin/linkage, purchase saves, UTC receipt date and notification order. Receipt still resolves the original source ID or same-division reference. |
| Analytics | `analytics/operational-analytics.ts` calculates inventory, reservation, employee, group and division views. `analytics/financial-analytics.ts` calculates received totals, forecasts, local month/year windows and breakdowns using an explicit current date. | The existing five reads, visibility predicates and response composition. Numeric coercion, positive-total fallback, empty results and ordering are preserved. |
| Notifications | `notifications/notification-workflow-summary.ts` owns current workflow visibility, counts and serialization. `notifications/purchase-reminders.ts` owns reminder eligibility and iteration, taking a repository and the scoped writer. | Recipient resolution, direct email ambiguity checks, writes, read/seen/delete behavior, role gating, the reminder lock and use of Phase 3A's `notification-input.ts`. Counts precede the 50-item limit. |
| Meeting Rooms | `meeting-rooms/meeting-availability.ts` owns room hours, capacity, maintenance and approved half-open overlap queries with the caller's manager. | Locks, protected re-reads, verified actor and routing, visibility/redaction, audit and notifications. Pending proposals still check rules and maintenance without reserving occupancy. |
| Workspace | `WorkspaceService.apply` accepts the existing `WorkspaceInput` type. Recurrence and DTO coercion already have dedicated modules. | Assignment conflicts, effective-date replacement, future-tail preservation, approval routing, private-office permissions, audit and notifications. The ordered write sequence stays together. |
| Parts and Reservations | `parts/legacy-stock-fields.ts` provides the identical legacy quantity/status sync used by requests, purchases and direct reservations. | Parts CRUD and reservation holds/releases retain their own validation and authorization. |
| Other modules | Reviewed Parts, Collaborators, Missing Item Requests, Users and Auth. | Existing module-specific identity, purchase linkage, verification and authentication policies remain in place. |

The static import graph retains the existing collaborator/part/reservation entity cycle. The new modules add no cycles or dependency injection.

## Transaction and advisory-lock verification

```mermaid
flowchart TD
  A[Service receives a command] --> B[Open or reuse inventory transaction]
  B --> C[Acquire advisory lock 73424, 2]
  C --> D[Resolve scoped repositories, identity and mutable records]
  D --> E[Await stock, workflow, rating and notification operations]
  E --> F[Commit together or roll back together]
  M[MeetingRoomsService write] --> L[Acquire sorted room locks in namespace 73423]
  L --> N[Re-read and validate with scoped manager]
  N --> O[Await reservation, audit and notification writes]
```

`inventoryTransaction` retains READ COMMITTED and advisory lock `(73424, 2)`. An active caller transaction reacquires that lock and reuses the connection. Requests, purchases and reservations still construct scoped service instances from that manager. Notifications still rebinds its repositories for reminders. Extracted operations receive dependencies from the corresponding service.

| Workflow | Original and resulting sequence |
| --- | --- |
| Request creation and personal listing | `RequestsService.transaction` locks before employee lookup or creation. Create validates input, resolves employee and part, checks permission and quantity, saves the request and awaits manager/Admin notifications. Personal listing uses the same employee lock before reading requests. |
| Request approval and rejection | Read and authorize first. Approval reads and checks the part, saves stock, then advances the request. Rejection saves the status/comment. Both then close actionability and notify the collaborator through the scoped notification service. |
| Declaration, confirmation, legacy return and damage | Declaration checks identity and quantities, saves, then notifies. Confirmation updates stock, applies rating/history, saves the request, closes actionability and notifies. Legacy return keeps stock → rating → request → notification. Legacy damage keeps stock → fixed penalty/history → request and its original notification behavior. Rating reads settings and duplicate history through supplied scoped dependencies. |
| Purchase creation, edit and transitions | `PurchasesService.transaction` locks before mutable reads. Create/aggregate, approve, order, transit, cancel and delete keep their original checks and writes. Receipt reads and checks status, applies and saves metadata, validates required values, resolves and saves stock, saves Received and the receipt date, then awaits requester and missing-item recipient notifications. The supplied parts repository and notification service share the purchase manager. |
| Legacy reservations | `ReservationsService.transaction` protects stock release/hold and reservation writes. The legacy-field helper mutates only the loaded part. |
| Pending reminders | Admin summary enters the locked reminder transaction before querying Pending purchases. Eligible rows generate sequential Admin notifications before saving `lastReminderAt`. Summary reads start after the reminder operation. An injected failure writing the timestamp rolled back the notification. A successful retry and repeat summary produced exactly one reminder. |
| Meeting mutations | `MeetingRoomsService.write` takes sorted room locks `(73423, hashtext(roomId))`. Commands that need a room hint still re-read under the lock. Create checks maintenance; approval/rescheduling check maintenance then approved conflicts; block creation checks approved overlaps. Row locks and the reservation/audit/notification order stay in the service. |
| Workspace mutations | `WorkspaceService.write` locks `(73421, 2)` before mutable reads. Permissions and conflicts precede assignment replacements, new assignment, audit and notification. The type change leaves the write order intact. |

Real PostgreSQL suites passed simultaneous holds/receipts, employee creation, rating and notification rollback, stock conservation, workspace and meeting conflicts, and nested connection reuse. The lock keys and acquisition order are unchanged.

## Matched behavior and validation

Ran the same authenticated division fixture against a separately compiled baseline and the refactored backend on fresh disposable databases. All **97 HTTP status/response records and 44 persisted rows** matched after normalizing generated timestamp instants while retaining calendar dates. Persisted comparisons covered parts, requests, missing-item requests, purchases, notifications and ratings.

| Check | Result |
| --- | --- |
| Baseline | 154 backend and 35 frontend tests passed. Both production builds passed. Frontend lint was 31 errors and seven warnings. |
| Phase 3C suites | 162 backend and 35 frontend tests passed, with zero failures or skips. Seven new policy tests cover quantity validation, stock conservation, purchase errors, analytics, reminder cutoff and room limits. A PostgreSQL test covers reminder rollback and repeat-summary behavior. |
| Builds and static checks | Both production builds, backend unused-symbol checks and Git whitespace checks passed. Lint remains at 31 errors and seven warnings. |
| Browser | Vite and built authentication/session checks passed. Tested inventory and image details, request creation/approval/rejection/returns, purchase receipt, employee creation and settings saves. |
| CSP and reports | Built-frontend CSP and actual Nginx checks passed. Analytics and purchase-list PDFs and XLSX exports passed, including the received row in the purchase workbook. |
| Office | Desktop and mobile acceptance passed. The approved layout and furniture matched visually, with differences in fixture date and room availability. Verified 80 workstations, seven enclosed offices and three meeting rooms. Checked selection, zoom, assignments, hybrid recurrence, employee equipment and meeting approval. |
| Docker development | Fresh images and runtime passed in a separate project with its own PostgreSQL 16 volume and loopback ports. Frontend/API connectivity and current migration expression passed. |
| Docker production | Fresh images and runtime passed in a separate project and volume. Verified Node 22/nonroot, Nginx CSP, startup migrations, restart retention, proxy rules, inventory accounting and Office. Rechecking engine health and resuming the isolated stack recovered a transient Docker wait error. |

## Measurements

Method counts exclude constructors. Runtime source counts include TypeScript, TSX and CSS, with LF-normalized UTF-8 bytes. Service size includes imports and types. Import counts measure declarations.

| Service | Lines before → after | Public methods | Private before → after | Imports before → after |
| --- | ---: | ---: | ---: | ---: |
| Requests | 684 → 489 | 9 | 17 → 8 | 15 → 19 |
| Purchases | 674 → 434 | 10 | 15 → 6 | 13 → 15 |
| Analytics | 393 → 50 | 1 | 14 → 0 | 10 → 12 |
| Notifications | 347 → 208 | 13 | 5 → 3 | 15 → 16 |
| Reservations | 334 → 330 | 8 | 9 → 8 | 10 → 11 |
| Meeting Rooms | 279 → 259 | 13 | 20 → 16 | 12 → 13 |
| Workspace | 265 → 265 | 14 | 13 → 13 | 14 → 14 |

| Measure | Baseline | Phase 3C |
| --- | ---: | ---: |
| Backend services over 500 / 1,000 lines | 2 / 0 | 0 / 0 |
| Backend runtime files / lines / bytes | 92 / 7,577 / 339,084 | 103 / 7,718 / 344,147 |
| Whole runtime files / lines / bytes | 208 / 21,267 / 907,024 | 219 / 21,408 / 912,087 |
| Extracted runtime modules | 0 | 11 |
| Import cycles | 1 existing entity group | Same group |
| Changes to transaction entry points and lock domains | 0 | 0 |
| Backend / frontend tests | 154 / 35 | 162 / 35 |

The extra 141 runtime lines and 5,063 normalized bytes give the operations explicit contracts and scoped dependencies. Query batching, SQL aggregation, pagination, caching, reminder scheduling and lock throughput are deferred. No runtime benchmark was performed. The existing duplicate employee-email groups and deployment work remain separate.

## Git scope

Modified seven backend services (Requests, Purchases, Reservations, Analytics, Notifications, Workspace and Meeting Rooms), `backend/test/data-integrity.postgres.test.cjs` and `PROJECT_ARCHITECTURE.md`. Added the 11 feature-local runtime modules named above, `backend/test/backend-policies.test.cjs` and this report. No deletions. Frontend product source, migrations, entities, controllers, DTOs, dependencies, CSS, Office geometry, branding and tracked screenshots are unchanged. Generated artifacts and synthetic credentials are ignored. All edits remain unstaged, with no commit or push.
