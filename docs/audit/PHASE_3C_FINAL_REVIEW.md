# Phase 3C independent backend architecture review

**2026-12-01 · Africa/Casablanca**

**Verdict. Approved for commit.** Local `AyDo-Task-22` and the live remote both pointed to the expected Phase 3B commit `7e669c4f476dbfad115770abedbd397a1dd3f746`. The incoming implementation was unstaged. The review compared its complete tracked and new-file diff with that commit, including the 11 extracted runtime modules. Entity definitions, migrations, controller contracts, frontend code, deployment configuration and dependency files match the baseline.

## Findings

| Severity | Finding and correction |
| --- | --- |
| Medium · corrected | The incoming analytics extraction grouped the operational response before selecting the financial reporting date. A summary spanning local midnight could therefore move month/year totals into the next period. The service now computes preliminary inventory/hold totals, selects the financial reporting date after purchase classification, then performs operational grouping, matching baseline order. A deterministic regression crosses the year boundary during the operational response. `backend/src/modules/analytics/analytics.service.ts:43`, `backend/src/modules/analytics/financial-analytics.ts:15`, `backend/test/backend-policies.test.cjs:103`. |
| Low · coverage added | The reminder test covered timestamp-write rollback and repeated sequential summaries. Added a deliberate two-transaction overlap at the inventory advisory lock. Both baseline and candidate send exactly one reminder, return it to both summaries and persist a single timestamp on the still-Pending purchase. `backend/test/data-integrity.postgres.test.cjs:170`. |
| Low · documentation corrected | The architecture guide now explains the restored reporting order, reminder transaction and pending read/query work. The historical implementation and audit reports were preserved. `PROJECT_ARCHITECTURE.md:291`. |

No outstanding critical, high or medium implementation findings.

## Review by extracted module

| Module | Lines | Source comparison and consumers |
| --- | ---: | --- |
| `requests/request-validation.ts` | 100 | Requests creation keeps the same UTC day validation, request-type/date fallbacks, quantity and reason errors. Declaration and confirmation keep the full-quantity and damage-comment policies. Employee lookup and authorization stay in RequestsService. |
| `requests/request-stock.ts` | 26 | Requests legacy return/damage release by held status and confirmation releases by request type, as before. Good and damaged buckets are credited by the existing callers. The extracted operations reject underflow and recalculate the same totals. |
| `requests/request-return-rating.ts` | 96 | Requests confirmation/legacy return retain server-local due-time, settings-based penalties, rating floor/ceiling and duplicate-history guard. Legacy damage retains its fixed penalty. Both repositories and the settings reader come from the locked service. |
| `parts/legacy-stock-fields.ts` | 6 | Requests, purchase receipt and legacy reservations call the shared assignments for compatibility quantity and availability status. Stock mutation eligibility and persistence remain caller-owned. |
| `purchases/purchase-policy.ts` | 181 | PurchasesService uses the same input, visibility, ownership, pending-only Manager edits and inventory/source identity guards. Status and authorization checks retain their original precedence. Self-approval rules, cancellation and deletion stay in the service. |
| `purchases/purchase-receipt.ts` | 81 | Required supplier, contact, arrival, amount and identity checks retain their order and error text. Receipt prioritizes the linked stock ID, otherwise uses the same reference/division lookup. Existing parts receive one increment and new parts retain the original bucket and location defaults. |
| `analytics/operational-analytics.ts` | 252 | AnalyticsService supplies the same scoped parts, requests and collaborators. Existing zero-stock exclusion, quantities versus counts, active employee rules, category insertion order, enum order, ties and empty values remain. |
| `analytics/financial-analytics.ts` | 108 | AnalyticsService calls the calculation with the restored clock order. Received and forecast status sets, decimal coercion, price fallback, date precedence, local periods, sorting and null/missing category/supplier fallbacks match. |
| `notifications/notification-workflow-summary.ts` | 157 | NotificationsService supplies already-owned rows in the original read/create sort order. The helper retains current data authorization, ambiguous-employee lookup, actionability/count aliases, string IDs and the 50-item truncation after counts. |
| `notifications/purchase-reminders.ts` | 41 | Admin summary awaits a scoped Pending query. The cutoff is inclusive at exactly 24 hours; per-purchase delivery keeps the original message, audience, navigation target and timestamp assignment after notification. |
| `meeting-rooms/meeting-availability.ts` | 42 | Enrichment and mutation callers reuse original room/block/approved conflict checks and SQL predicates. Pending requests remain nonblocking, back-to-back intervals remain legal, and authoritative approval/rescheduling calls occur under the room lock. |

Requests approval, rejection, borrowing, legacy and modern returns and damage retain service-level authorization, API payloads and notification writes. The frontend remains responsible for batch coordination over the existing individual endpoints. Source comparisons also verified that Workspace changes only the existing input type in its private assignment method. Full on-site and hybrid recurrence, explicit Monday anchors, indefinite assignments, Casablanca scheduling, verified routing, privacy, self-approval and private-office restrictions retain their existing code paths.

The new modules are feature-local and use typed dependencies. Controllers continue to enter through the application services. The largest extracted module has 252 lines and separates calculation from persistence. There is no new DI, global state, generic workflow engine, new `any` or dependency cycle. The existing collaborator/part/reservation entity cycle remains.

## Transaction ownership and verification

| Boundary | Baseline and reviewed behavior |
| --- | --- |
| Requests and direct reservations | Service transaction factories still take the shared READ COMMITTED inventory lock `(73424, 2)` before identity, request, employee or part reads used by mutations. Request approval saves stock before advancing the request and sending notifications. Rejection saves the request before closing actionability and notifying. Declaration saves before notifying. Confirmation and legacy return save stock, perform rating/history effects, save request state and await notifications in the same connection. Legacy damage has its original fixed-penalty sequence. Reservation writes keep their hold/release order. `backend/src/common/inventory-transaction.ts:8`, `backend/src/modules/requests/requests.service.ts:45`, `backend/src/modules/reservations/reservations.service.ts:28`. |
| Purchases | Shared inventory lock and scoped repositories are acquired at the same entry point. Receipt reads and checks the purchase, saves workflow metadata, validates receipt conditions, resolves and credits stock, saves Received/date, then awaits requester and missing-item notifications. Other transitions preserve their original scoped writes. `backend/src/modules/purchases/purchases.service.ts:33` and `:286`. |
| Purchase reminders | Inventory lock is acquired before selecting Pending rows. Notification delivery is awaited before each timestamp save. Failure of a timestamp write rolls back both effects. Admin summary reads start after the reminder transaction; they retain the original visibility and count semantics. `backend/src/modules/notifications/notifications.service.ts:190`, `backend/src/modules/notifications/purchase-reminders.ts:7`. |
| Meeting Rooms | Service takes `(73423, hashtext(roomId))` locks in sorted order. The initial observed room is still a routing hint; commands re-read under the lock before authoritative checks. Block creation checks approved intersections. Approval and modifications check maintenance and approved intersections, then await reservation/audit/notification writes. `backend/src/modules/meeting-rooms/meeting-rooms.service.ts:19`, `:136`, `:168`, `:199`. |
| Workspace | Existing `(73421, 2)` lock, scoped manager, protected conflicts and write order remain. Workspace reads, assignment replacement, history and notifications retain their existing roles and transaction scope. `backend/src/modules/office/workspace.service.ts:21` and `:142`. |

The helper bodies perform no independent transactions or global-repository reads inside scoped writes. No persistence promise is detached or exception swallowed. The locked contention, injected failures and nested-transaction tests exercise no over-allocation, duplicate employee prevention, exactly-once stock receipt, rollback of both new and existing stock workflows, and workspace/meeting conflict protection. Reminder serialization passed against both baseline and final backend in real PostgreSQL. Admin summaries remain synchronous writers using the existing coarse lock.

## Independent API and database comparison

Replayed the division API scenario on separately built baseline and candidate servers, each with a newly created disposable database. Initial state came from the same migrations and empty-table fixture initialization, followed by one Admin, two Managers, two Collaborators and one Viewer, with Division 1 and Division 2 employee records and shared and division-owned parts. Manager personal division differed from the managed division in one case. Unauthenticated and stale/missing-identity tokens were included.

| Endpoint family | Compared operations and order |
| --- | --- |
| Office and parts | `GET /office/layout`, `PATCH /office/workspaces/{B.1,S.R2,WS-001}`; `GET /parts`, `GET /parts/:id`, `GET /parts/divisions`, query override checks, plus `POST /parts`, `PUT /parts/:id` and `DELETE /parts/:id`. Tested visibility, creation, permitted edits, version checks and denied access. |
| Requests | `POST /requests`, `GET /requests` and `PUT /requests/:id/{approve,reject,declare-return,confirm-return,return,mark-damaged}`. Created shared and scoped borrow requests, approved authorized ones, declared and confirmed mixed damage, exercised legacy return/rejection and tested unauthorized actions. |
| Purchases and missing items | `POST /missing-item-requests`, `PUT /missing-item-requests/:id/approve`, `GET /purchases/:id`, `POST /purchases`, then `PUT /purchases/:id/{approve,order,in-transit,receive}` as appropriate. Tested foreign sources and duplicate references across divisions, linked and new stock, and existing shared-stock receipt. |
| Analytics and notifications | Scoped/global `GET /analytics/summary`, and `GET /notifications` plus `GET /notifications/summary` before/after Manager reassignment, checking current division visibility. |

All **97** captured status/payload pairs, including **46** non-2xx outcomes, matched. All **44** end-state rows, ordered by ID, matched across parts (9), part requests (3), missing-item requests (1), purchases (5), notifications (25) and rating history (1). All returned business fields and relationships were compared, including exact IDs, quantities, money, recipients, status and calendar dates. Credential keys were excluded. Only valid run-generated `createdAt`, `updatedAt`, `returnDeclaredAt` and `returnConfirmedAt` instants within the fixture run window were normalized. Time-field presence, nulls and fixed dates stayed in the comparison. A separate check verified that confirmation follows declaration. The two runs also passed the fixture's concurrency and authorization assertions.

In addition, **16 complete analytics response comparisons** matched field-for-field and in key/array order, using deterministic populated and empty fixtures across four roles immediately before/after the local New Year boundary. The data included missing category/supplier/date fields, tied totals, decimal values and all forecast statuses.

## Validation and Office

| Check | Result |
| --- | --- |
| Complete automated suites | 164 backend and 35 frontend tests passed, zero failures or skips. The eight incoming tests plus the reporting-order and reminder-contention tests are retained. |
| Builds and static checks | Both production builds, backend unused-symbol checks and Git whitespace checks passed. Frontend lint remains at 31 errors and seven warnings. |
| PostgreSQL | Full migration, identity, rollback and concurrency suites passed. Baseline and final both passed the reminder rollback/contention tests against disposable UTF-8 PostgreSQL. |
| Browser | Vite and production CSP auth checks passed, including logout/cancellation and account switching. Isolated browser flows passed inventory/image, request approval/rejection/return, employee creation, settings, procurement receipt, and PDF/XLSX exports. |
| Development Docker | Actual images and runtime passed in a fresh project and volume with loopback ports. Verified API connectivity and final migration expression. |
| Production Docker | Actual Node 22 and Nginx stack passed with synthetic credentials, isolated network and volume, nonroot backend, startup/health/migration replay and restart retention. Verified inventory accounting, Office assignment/meeting approval, authentication protections, CSP and downloads. |
| Office | Fresh desktop and mobile captures match the approved geometry, furniture, layout and palette. Fixture date and room availability differ. Source and CSS are unchanged. Map, selection and zoom, assignments, recurrence, equipment and meetings passed the Office browser and PostgreSQL suites. Geometry includes 80 workstations, seven enclosed offices and three meeting rooms. |

## Measurements and scope

Method counts exclude constructors and runtime bytes are UTF-8 after LF normalization. See the module table above for extracted sizes.

| Service or measure | Baseline | Reviewed |
| --- | ---: | ---: |
| Requests lines / public / private | 684 / 9 / 17 | 489 / 9 / 8 |
| Purchases lines / public / private | 674 / 10 / 15 | 434 / 10 / 6 |
| Analytics lines / public / private | 393 / 1 / 14 | 51 / 1 / 0 |
| Notifications lines / public / private | 347 / 13 / 5 | 208 / 13 / 3 |
| Reservations lines / public / private | 334 / 8 / 9 | 330 / 8 / 8 |
| Meeting Rooms lines / public / private | 279 / 13 / 20 | 259 / 13 / 16 |
| Workspace lines / public / private | 265 / 14 / 13 | 265 / 14 / 13 |
| Services exceeding 500 / 1,000 lines | 2 / 0 | 0 / 0 |
| Backend runtime files / lines / bytes | 92 / 7,577 / 339,084 | 103 / 7,727 / 344,691 |
| Total runtime files / lines / bytes | 208 / 21,267 / 907,024 | 219 / 21,417 / 912,631 |
| Added runtime modules / new cycles / changed lock domains | 0 / 0 / 0 | 11 / 0 / 0 |
| Backend / frontend tests | 154 / 35 | 164 / 35 |

The touched service files are smaller while runtime source grows by 150 lines and 5,607 normalized bytes for explicit boundaries, imports and scoped dependencies. Existing broad reads, per-row Office enrichment and synchronous reminders remain. No performance result is inferred. Existing lint debt, two historical duplicate employee-email groups and deployment readiness remain separate.

The complete diff has nine modified tracked files (seven services, `backend/test/data-integrity.postgres.test.cjs` and `PROJECT_ARCHITECTURE.md`) and fourteen additions (the eleven runtime modules above, `backend/test/backend-policies.test.cjs` and two Phase 3C reports). No deletions. Generated screenshots, exports, test logs and synthetic credentials are ignored. Review fixtures ran only in isolated databases and Compose projects.
