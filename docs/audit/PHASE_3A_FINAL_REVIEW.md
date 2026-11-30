# Phase 3A independent technical review

**2026-11-30 · Africa/Casablanca**

**Branch** `AyDo-Task-22` · **Baseline** `5cce0efd61f75a9cdbefdf1aafaf2bee79baecb7`

## Executive summary

**Verdict: approved for commit.** The source review and fresh isolated validation found no functional, security or visual regression. The final tree passed 154 backend and 32 frontend tests, both production builds, backend unused-symbol checks, browser acceptance and both Docker stacks. Frontend lint remains at 31 errors and 7 warnings. Entity definitions, migration history, database configuration, dependencies, Office renderer, CSS and branding match the baseline.

The incoming worktree contained 22 modified tracked files and seven additions. The earlier implementation report describes a snapshot with 20 modified files and 181 tests. The incoming diff also included Axios HTTP settlement/base configuration tests and PostgreSQL profile concurrency, rollback and workspace notification equivalence tests.

## Findings

| Severity | Finding and disposition |
| --- | --- |
| Critical / high / medium | No outstanding implementation findings. |
| Low · fixed | The Office browser harness could assert the presence of equipment just after the profile form mounted, while equipment was still loading. An initial run failed at the assertion and its subsequent diagnostic capture showed the expected record. The harness now waits for that record and retains the original assertions. `tools/office-ui-check.cjs:98`. |
| Low · fixed | The resolver unit test accepted either 403 or 409 for both negative fixtures. It now binds 403 to department mismatch and 409 to ambiguous identities, with unchanged no-write checks. `backend/test/shared-workflow.test.cjs:22`. |
| Low · fixed | The Fetch no-retry check used an authenticated GET against the public login URL. It now exercises a POST to the protected requests endpoint, retaining its call-count, payload and Retry-After assertions. `frontend/test/auth-session.test.mjs:50`. |

## Behavioral equivalence

- **DUP-001 · HTTP transport.** Fetch captures the token, generation and signal at call time. The synchronous Axios request interceptor captures them before dispatch. Both overwrite Authorization with the captured bearer token. Session invalidation advances the generation and aborts the session controller. Native AbortSignal.any combines optional caller cancellation with session cancellation, with no manually attached listeners. The tests cover active/stale 401, logout, old success rejection and a new account's isolation. Axios keeps custom validateStatus settlement, cancellation and original rejected error objects. Fetch keeps its Response and DOM AbortError behavior. HTTP tests cover 403, 409 and 429, Retry-After, binary data and mutation call counts. Login and registration still use a direct public Fetch path. Default localhost, relative Docker /api and absolute custom API bases preserve trailing-slash normalization. `frontend/src/features/auth/authSession.ts:73`, `frontend/src/services/api/client.ts:23`, `frontend/src/features/auth/LoginPage.tsx:56`, `frontend/src/shared/constants/api.ts:3`, `frontend/test/auth-transports.test.mjs:54`.
- **DUP-002 · Organization and settings.** Compared the five division catalogs, three group catalogs and four category catalogs to HEAD. Values, case, order, the Admin choice, organization type exports and the purchase division type alias are equivalent. Shared arrays are frozen, and every settings initializer copies both mutable lists. Server settings still override the initial state. Request forms take configured categories, purchase choices retain the original fixed catalog and Analytics retains its color assignment order and palette. `frontend/src/shared/types/organization.ts:1`, `frontend/src/features/settings/settingsDefaults.ts:3`, `frontend/src/app/StockDashboardApp.tsx:196`, `frontend/src/features/analytics/AnalyticsPage.tsx:33`.
- **DUP-003 · Inventory employee resolution.** Requests retains its Admin division rule and account role, while missing-item requests retain their division validator and Collaborator fallback. Both pass the locked transaction's repository into the inventory helper. The shared operation returns existing profiles as-is, rejects division mismatch and ambiguity, and creates canonical emails with the original name and group defaults. The advisory lock precedes the shared lookup. Cross-service PostgreSQL concurrency produced one profile, and downstream notification failures rolled back profile creation, request creation and stock changes in each path. Office keeps its unique existing-profile policy. `backend/src/common/inventory-transaction.ts:8`, `backend/src/modules/collaborators/inventory-employee.ts:10`, `backend/src/modules/requests/requests.service.ts:556`, `backend/src/modules/missing-item-requests/missing-item-requests.service.ts:291`, `backend/test/data-integrity.postgres.test.cjs:39`.
- **DUP-004 · Notification construction.** The builder preserves first-occurrence recipient order, exact message, title, type and target fields, plus batch defaults. Empty input produces no writes. Inventory/account paths still batch-save through the supplied repository, and Workspace and Meeting Rooms still save sequentially on their original managers. Recipient resolution, ambiguity rejection, actionability updates and transaction failure boundaries remain caller-owned. Repository construction adds no query or connection. Workspace's formerly omitted targetSection and the explicit null both store SQL NULL and serialize identically from the notification list; the real PostgreSQL test also checks the UTF-8 message. `backend/src/modules/notifications/notification-input.ts:7`, `backend/src/modules/notifications/notifications.service.ts:221`, `backend/src/modules/office/workspace.service.ts:139`, `backend/src/modules/meeting-rooms/meeting-rooms.service.ts:94`, `backend/test/data-integrity.postgres.test.cjs:54`.
- **DUP-005 · Workflow badges.** All seven request positions and the purchase table preserve the visible label, span markup, exact class order and workflow palette. Golden HTML covers every named status, cross-workflow labels, lowercase and uppercase mismatches, empty labels and inherited object keys. Legacy request rendering for inherited keys emits the same two undefined class tokens. Purchase uses its pending fallback for those keys. The existing styles, dimensions and text accessibility are preserved. Dashboard and Office retain their original components and styles. `frontend/src/shared/components/WorkflowStatusBadge.tsx:1`, `frontend/src/features/requests/requestWorkflowPages.tsx:523`, `frontend/src/features/purchases/PurchasesPage.tsx:702`, `frontend/test/shared-presentation.test.mjs:21`.

## Architecture and dependency assessment

The four added runtime modules handle employee lookup/creation, notification construction, settings initialization and badge rendering. The transport changes extend the existing session and API boundaries. The employee helper accepts a typed repository, notification inputs retain their exported type, and the badge takes a two-value workflow variant. Persistence, transaction and authorization decisions remain with their existing services. Static relative-import analysis of backend and frontend TypeScript found the same existing collaborator/part/reservation entity cycle in both trees, with no new cycle. Both package manifests and lockfiles match HEAD.

The protected-path check and integration suites cover the earlier JWT/configuration, Admin bootstrap, verified identity and normalized-email migration, notification privacy, and database transaction protections. The review used only synthetic fixture databases. The two existing duplicate employee-email groups were left untouched.

## Validation

| Check | Result |
| --- | --- |
| Complete backend suite | 154 passed, zero failed or skipped, on disposable UTF-8 PostgreSQL 18. Includes role restrictions, identity, migrations, rollback, stock conservation, procurement, notifications, workspace recurrence and meeting concurrency. |
| Complete frontend suite | 32 passed, zero failed or skipped. |
| Backend and frontend builds | Both passed. Backend unused-symbol checks passed with `noUnusedLocals` and `noUnusedParameters`. |
| Frontend lint | 31 errors and 7 warnings, down one error from HEAD. ESLint still exits nonzero. |
| Browser authentication | Vite and built frontend passed login, logout, refresh, canceled pending work, expired/invalid token handling, and account isolation. |
| Built-frontend CSP and exports | Browser checks passed with production CSP. Chart rendering, inventory CRUD/images, signup, profiles, assignments, meetings and PDF/XLSX downloads passed. |
| Office browser | Desktop 1440×1100 and mobile 390×1000 passed map controls, assignments, approvals, profiles, meetings and unlinked-account flows. |
| Development Docker | Actual Compose images built and started in a separate project and volume. Loopback frontend reached the backend via /api on fresh PostgreSQL 16, with no pending migrations and the expected normalized-email index collation. |
| Production Docker | Actual Compose stack passed with fresh PostgreSQL 16, separate bootstrap/application roles, a nonroot Node 22 backend, internal databases/API, and loopback Nginx. Verified startup/restart, migration replay, empty initial users and idempotent Admin initialization, inventory accounting, Office assignment and meeting approval, and request security checks. |
| Production Docker browser | All supported roles exercised, desktop/mobile Office rendering, CSP, charts and real PDF/XLSX downloads passed. |
| Git and encoding | Git whitespace checks passed. All runtime source decoded as UTF-8. Reviewed all changed paths, including tests and the prior report. No protected file or generated artifact is part of the reviewed diff. |

Windows initialized the first disposable PostgreSQL cluster as WIN1252, which cannot represent the Unicode identity migration's input. A fresh UTF-8 cluster resolved that environment issue. Under concurrent baseline/current builds, both trees hit the same two startup subprocess timeouts. The complete reruns used Node test concurrency 2 with the existing assertions and timeouts. Nginx and database outputs, screenshots, exports and synthetic credentials were kept under ignored paths.

## Office visual verification

Compared fresh screenshots with the tracked desktop and mobile references at matching viewport dimensions. The map, furniture, selection, colors, occupancy display and responsive layout matched visually, with dates advancing from the reference fixture to 2026-11-30. Browser geometry checks confirmed 80 workstations, seven enclosed offices and three meeting rooms. Scheduling and recurrence checks used Africa/Casablanca. HEAD and final builds also emitted byte-identical `index-CPk04SGP.css`. The visual comparison covers the sampled states.

## Before and after

Runtime source includes .ts, .tsx and .css files under both src trees. Counts use the Git archive of HEAD and the reviewed working tree. Bundle sizes use fresh local builds on the same toolchain and Python gzip level 9.

| Measure | HEAD | Reviewed tree |
| --- | ---: | ---: |
| Runtime source files | 179 | 183 |
| Runtime source lines | 20,992 | 20,907 |
| Runtime source bytes | 913,932 | 914,475 |
| Bearer/signal preparation and API base expressions | 2 each | 1 each |
| Division, group, category literal catalogs | 5 / 3 / 4 | 1 / 1 / 1 |
| Inventory resolver, notification constructor, badge renderer implementations | 2 / 3 / 2 | 1 / 1 / 1 |
| New focused runtime modules | 0 | 4 |
| Backend / frontend tests | 146 / 26 | 154 / 32 |
| Lint errors / warnings | 32 / 7 | 31 / 7 |
| Largest entry JS bytes | 2,180,727 | 2,179,928 |
| Same entry gzip bytes | 703,564 | 703,532 |

Direct consumers comprise two HTTP adapters, two API base modules, five division pages, three group pages, four category consumers, two inventory services, three notification callers and two badge consumer modules with eight render positions. Duplicate implementations decrease alongside 85 fewer runtime lines and 543 more source bytes. The entry chunk decreases by 799 bytes raw and 32 bytes gzipped. No runtime performance benchmark was performed.

## Remaining limitations

The existing lint and large-chunk warnings, and the pg overlapping-query and Vite stream warnings, remain. The original duplicate employee-email groups and prior dependency advisories remain documented in the Phase 2C review. Docker browser checks exercise local Nginx with isolated databases and synthetic fixtures; an external production ingress was outside the review scope.

## Complete Git change summary

**Modified backend runtime (5)**

`backend/src/modules/meeting-rooms/meeting-rooms.service.ts`, `backend/src/modules/missing-item-requests/missing-item-requests.service.ts`, `backend/src/modules/notifications/notifications.service.ts`, `backend/src/modules/office/workspace.service.ts`, `backend/src/modules/requests/requests.service.ts`.

**Modified frontend runtime (14)**

`frontend/src/app/StockDashboardApp.tsx`, `frontend/src/features/analytics/AnalyticsPage.tsx`, `frontend/src/features/auth/LoginPage.tsx`, `frontend/src/features/auth/authSession.ts`, `frontend/src/features/collaborators/CollaboratorsPage.tsx`, `frontend/src/features/purchases/PurchasesPage.tsx`, `frontend/src/features/purchases/purchasesTypes.ts`, `frontend/src/features/requests/requestWorkflowPages.tsx`, `frontend/src/features/settings/SettingsPage.tsx`, `frontend/src/services/api/client.ts`, `frontend/src/shared/api/endpoints.ts`, `frontend/src/shared/constants/api.ts`, `frontend/src/shared/hooks/useFilters.ts`, `frontend/src/shared/types/organization.ts`.

**Modified verification (4)**

`backend/test/data-integrity.postgres.test.cjs`, `frontend/test/auth-session.test.mjs`, `frontend/test/auth-transports.test.mjs`, `tools/office-ui-check.cjs`.

**Added runtime (4)**

`backend/src/modules/collaborators/inventory-employee.ts`, `backend/src/modules/notifications/notification-input.ts`, `frontend/src/features/settings/settingsDefaults.ts`, `frontend/src/shared/components/WorkflowStatusBadge.tsx`.

**Added tests and documentation (4)**

`backend/test/shared-workflow.test.cjs`, `frontend/test/shared-presentation.test.mjs`, `docs/audit/PHASE_3A_REFACTORING_REPORT.md`, `docs/audit/PHASE_3A_FINAL_REVIEW.md`.

Total: 23 modified, eight added, zero deleted.
