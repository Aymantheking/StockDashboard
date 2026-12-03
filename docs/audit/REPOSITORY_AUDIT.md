# StockDashboard repository audit

Audit date: 28 November 2026 (Africa/Casablanca). Analysis only; no cleanup authorized.

## A. Executive summary

The application builds and its current tests pass, but it is not ready for indiscriminate cleanup. Security defaults, database schema drift and inventory write atomicity deserve attention before cosmetic consolidation. Office workflows have comparatively strong permission/concurrency tests; older stock/procurement operations need equivalent protection.

Baseline: branch `AyDo-Task-22`, HEAD `aebb7f19d424de4155e211c41a62e9672ed0db18`; initial working tree clean. The only authored file in this audit is this report. No application source, existing documentation, dependency manifests, lockfiles, API contracts or database records were changed. Builds/tests regenerated ignored outputs and caches through existing commands. Integration suites used uniquely named disposable databases. Application database inspection used explicit `BEGIN READ ONLY`, catalog/aggregate SELECTs and `ROLLBACK`; the application server was not started against it.

There are **46 findings**: ASSET 3, DEAD 7, DUP 5, ARCH 5, DEP 4, PERF 6, DB 5, SEC 3, TEST 4, REPO 4. These count finding groups, not individual files or vulnerabilities. Seven frontend files are strong immediate dead-file candidates; ten additional unused compatibility aliases need a consumer-policy check. Three starter assets are confirmed unused by the repository application: **10 confirmed unused files total** (7 code + 3 assets), plus 10 unused alias candidates. Seven dead-code groups and five duplication opportunities are documented below.

Confirmed small removal batch: 25,892 asset bytes plus 453 bytes in seven dead frontend files, **26,345 bytes** total. A further 1,077,321 asset bytes are conditional candidates, bringing the maximum identified asset reduction to **1,103,213 bytes**; external consumers/design retention must be confirmed first. These are current-file bytes, not promised Git-history shrinkage, compressed transfer savings or package-install savings. Screenshots and the floor plan are excluded from proposed savings.

The most important findings are unconditional creation of privileged accounts with fixed passwords (SEC-001, P0), fallback JWT secrets (SEC-002), migration/entity drift and enabled schema synchronization (DB-001), and multi-write inventory operations without transactions/locks (DB-002). P0 is based on deployable source behavior, not a claim that an exposed production instance was penetrated. Actual deployment reachability and whether seeded credentials were changed were not tested.

Overall cleanup risk is LOW for isolated dead files, MEDIUM for frontend consolidation, and HIGH for authorization, transactions, recurrence and database changes. No removal or refactoring should begin until separately approved.

## B. Repository metrics and architecture

### Measured metrics

| Metric | Measured value / definition |
|---|---|
| Tracked files | 255, before this report |
| Frontend source entries | 112 files under `frontend/src`, including assets |
| Backend source entries | 79 files under `backend/src` |
| Frontend text source lines | 13,372, TS/TSX/CSS and text modules under `frontend/src` |
| Backend source lines | 7,273, TS under `backend/src` |
| Combined source lines | 20,645, including CSS; physical lines, not executable statements |
| Source + test + tool code lines | 22,086, tracked TS/TSX/CSS/JS/CJS/MJS under source/test/tools |
| Assets | 25 tracked PNG/JPG/SVG files, 4,454,380 bytes (4.25 MiB); includes documentation screenshots |
| Dependency declarations | Frontend 9 production + 17 development; backend 15 production + 6 development = 47 declarations |
| Lockfile package entries | Frontend 332; backend 284, excluding root; includes platform/optional packages, not necessarily installed packages |
| Test files / results | 4 frontend / 20 passing; 8 backend / 72 passing; 92 passing total, zero failing |
| Frontend entry JS | 2,178,125 bytes; Vite reports 705.07 kB gzip |
| Other JS chunks | `index.es` 151,385; `html2canvas` 199,568; `purify.es` 24,940 bytes |
| Total emitted JS | 2,554,018 bytes; does not imply all chunks download at initial navigation |
| Main CSS | 74,195 bytes; Vite reports 14.71 kB gzip |
| Frontend lint | 32 errors + 7 warnings |

Counts were obtained from `git ls-files -z`, UTF-8 physical-line counts, file sizes, SHA-256 asset hashes, package/lockfile JSON and the existing build/test commands. Vite uses its compression calculation; independently recompressing with a different gzip level yields slightly different sizes. No production latency, heap, query-plan or browser-frame benchmark was performed.

### Architecture and module coverage

- Frontend boot: `frontend/src/main.tsx:1` -> `App.tsx` re-export -> `app/App.tsx` -> `app/StockDashboardApp.tsx`. The orchestrator owns authentication/localStorage, most module data, reload functions, notifications and string-based navigation. Role-visible pages come from `app/routes.tsx:23`. React local state/effects are used; there is no application-level query cache/router library. Recharts' Redux dependencies are not evidence that the application uses Redux state management.
- Inventory, collaborators, reservations and requests partly use Axios services under `src/services/api`. Other modules and Office use the orchestrator's authenticated Fetch function. Endpoint constants live under `shared/api`; some `features/*/*Api.ts` files are unused re-export shells.
- Dashboard/analytics aggregate stock, request and purchase data. Inventory owns category/location selection and image handling. Categories and stock locations are settings lists, not independent entities/modules. Divisions/groups are enums/types and permission inputs, not CRUD tables.
- Requests, My Requests and Reservations UI share `features/requests/requestWorkflowPages.tsx`. This is active code, including approvals, reservations, returns, damage reports and missing-item procurement. The separate backend `reservations` table/API remains active, including employee equipment integration; it cannot be deleted just because newer request workflows exist.
- Purchases/suppliers implement procurement, receiving, status actions and PDF/XLSX reports. PDF/report helpers live in `shared/utils/downloadReports.ts`; purchases and analytics statically import report libraries. Settings includes user verification/role assignments, rating penalties, thresholds, categories and locations.
- Office includes the 80 desks, seven offices, three meeting rooms, map geometry, assignments, alternating-week schedules, change approvals, room calendars, blocks/audit and employee workspace/equipment dialogs. `WorkspacePanel`, `WorkspaceAssignmentForm`, `MeetingRoomsPage` and profile integration are active. The removed assignment-list filtering helpers remain test-only.
- Styling combines global Tailwind/CSS variables (`src/index.css`), utility classes, shared controls and three ordered Office CSS layers. Shared Modal, ConfirmModal, IconButton, filters, badges, selection and pagination already exist; there is no universal table component to adopt without design work.
- Backend: NestJS feature modules registered by `backend/src/app.module.ts`, JWT and role guards, shared division policy, TypeORM repositories/entities and four explicit migrations. Controllers are decorator-driven entry points; entities also participate through metadata/relations. No whole controller/service was classified dead merely because a text import graph lacked a direct call.
- PostgreSQL covers parts, collaborators/rating history, users, inventory requests, legacy reservations, missing-item requests, purchases, suppliers, settings, notifications/seen records, workspace configuration/assignments/requests/audit, meeting rooms/reservations/blocks/audit and migration history. Office uses a transaction-scoped global write advisory lock; meetings use sorted per-room locks. Inventory operations lack equivalent atomicity.
- Deployment: two package roots/lockfiles, multi-stage Node 22 Docker builds, PostgreSQL 16 Compose service and Nginx SPA/API proxy. Vite builds the API URL into the client. No tracked CI workflow was found. Operational documentation spans the architecture file, old brand/integration references and the Office design document; their statuses differ.

### Largest source files: meaningful decomposition

| File | Lines | Responsibilities and proposed boundary | Benefit / risk |
|---|---:|---|---|
| `frontend/src/features/requests/requestWorkflowPages.tsx` | 2,517 | Three pages, ordering/filtering, approvals, reservation/return/damage/missing-item forms and dialogs. Extract page containers, workflow-specific dialogs, pure selectors. | Localize changes; MEDIUM/HIGH due return/approval rules. |
| `frontend/src/features/inventory/InventoryPage.tsx` | 1,336 | List/filter/bulk operations, image editing, details, purchase/request dialogs. Extract form/details and command-specific dialogs. | Better test boundaries; MEDIUM. |
| `frontend/src/features/purchases/PurchasesPage.tsx` | 1,279 | Table/search/bulk actions, exports, procurement status workflow and form. Separate list/controller, purchase form and export execution. | Easier procurement review; HIGH around receiving/status transitions. |
| `frontend/src/app/StockDashboardApp.tsx` | 877 | Authentication, transport, all feature data/loading/errors, navigation and notifications. Extract session and feature data loaders progressively. | Less coupling and avoid unnecessary loads; MEDIUM/HIGH. |
| `frontend/src/features/analytics/AnalyticsPage.tsx` | 827 | Chart composition, tables, report assembly/export. Separate report execution from charts. | Export dependencies need not load for every session; MEDIUM. |
| `frontend/src/features/settings/SettingsPage.tsx` | 794 | User verification, roles, thresholds, rating settings and list editing. Split by administrative task. | Independent state/errors; HIGH for role changes. |
| `backend/src/modules/requests/requests.service.ts` | 685 | Creation, approval, stock accounting, returns, rating effects, notification delivery and employee resolution. Introduce transactional workflow operations plus small tested helpers. | Atomicity and clearer invariants; HIGH. |
| `frontend/src/features/collaborators/CollaboratorsPage.tsx` | 667 | List, editing, ratings, employee workspace/equipment integration. Isolate details/form without changing permission gates. | Targeted tests; MEDIUM/HIGH. |
| `backend/src/modules/purchases/purchases.service.ts` | 655 | Procurement policy, status transitions, stock receiving and notification delivery. Isolate receiving transaction and pure validation. | Atomic receipt and clearer policy; HIGH. |
| `backend/src/modules/analytics/analytics.service.ts` | 393 | Full-table loading and operational/financial aggregation. Separate scoped query layer and pure aggregation. | Query optimization can be benchmarked independently; MEDIUM/HIGH. |

Length alone is not the reason to split these files. Their distinct workflow/state/side-effect responsibilities are the reason. Dense Office services contain multiple statements per line, so their physical line counts understate complexity.

## C. Detailed findings

Confidence refers to evidence; risk refers to implementing the recommendation, not incident severity. HIGH = confirmed source/catalog/build evidence; MEDIUM = additional consumer/runtime confirmation needed. No LOW-confidence speculative deletion is proposed.

| ID | Category | File / Symbol | Finding | Evidence | Recommendation | Confidence | Risk | Priority |
|---|---|---|---|---|---|---|---|---|
| ASSET-001 | ASSET | `frontend/src/assets/{hero.png,react.svg,vite.svg}` | Unused starter artwork. | No imports, CSS/HTML/public URL construction, backend/config/docs/test references; absent from built assets. | Remove only after approval; 25,892 bytes. | HIGH | LOW | P2 |
| ASSET-002 | ASSET | `frontend/public/{Background.jpg,Background2.jpg,black.png,logo.png,icons.svg}` | No application references; copied into production anyway. | Active backgrounds/logo/PDF logo resolve to `src/assets`; public logo is byte-identical to source Logo, other similarly named images differ. | Check external consumers of public URLs before removing; 413,980 bytes. | MEDIUM | MEDIUM | P2 |
| ASSET-003 | ASSET | Root `Logo.png`, `black.png` | Unreferenced by repository runtime; distinct from active logo files. | Import paths resolve to `frontend/src/assets`, not root; root files not Docker context assets. | Confirm design/branding retention; 663,341 bytes conditional. | MEDIUM | LOW | P3 |
| DEAD-001 | DEAD | `frontend/src/App.css:1`, `features/dashboard/QuickAnalyticsPreview.tsx:3`, five empty feature `index.ts:1` files | Seven dead files. | App.css only contains an empty comment; empty barrels export nothing; QuickAnalyticsPreview has no caller. None reachable from main or referenced by tests/tools. | Delete approved group; list in D. | HIGH | LOW | P2 |
| DEAD-002 | DEAD | Ten feature API/notification aliases, section D | Unused compatibility re-exports. | No incoming static imports from application graph; no matching test/tool consumers or dynamic import registries. | Verify no external/internal convention consumers, then remove aliases. | HIGH for repository usage | LOW | P2 |
| DEAD-003 | DEAD | `frontend/src/shared/api/apiClient.ts:6` `createApiClient` | Factory unused while `ApiFetch` type is active. | Factory has no repository caller; orchestrator duplicates runtime implementation at `StockDashboardApp.tsx:276`. | Adopt factory or remove just function; keep type. | HIGH | LOW | P2 |
| DEAD-004 | DEAD | `frontend/src/shared/utils/formatDate.ts:9` `formatDateTime` | Export has no consumers. | Symbol appears only at declaration; other date helpers are active. | Remove export/function after approval. | HIGH | LOW | P2 |
| DEAD-005 | DEAD | `backend/src/modules/collaborators/collaborators.service.ts:12` `UserRole`; `meeting-rooms/meeting-rooms.service.ts:10` `localParts` | Unused imports. | Extra no-unused compiler diagnostic confirms both. | Remove imports only. | HIGH | LOW | P2 |
| DEAD-006 | DEAD | `backend/src/modules/notifications/notifications.service.ts:34,44` injected repositories | `notificationSeenRepository` and `collaboratorsRepository` never read. | Compiler TS6138; source confirms constructor-only references. `NotificationSeen` remains registered ORM metadata. | Remove unused injections separately; do not drop table/entity as cleanup. | HIGH | LOW for injection; HIGH for schema | P2 |
| DEAD-007 | DEAD | `frontend/src/features/office/workspaceView.ts:26,38,41` list filters/status | Removed assignment listing leaves filter/status helpers used only by tests. | `frontend/test/workspace-view.test.mjs:3-22` sole consumers; active map/profile use different helpers. | Decide whether to retire helper/tests together; preserve assignment APIs/history. | HIGH | LOW | P2 |
| DUP-001 | DUP | `StockDashboardApp.tsx:276`, `services/api/client.ts:1`, `shared/api/apiClient.ts:6` | Two active transports plus unused factory duplicate auth/401 handling. | Axios used by inventory/request services; Fetch passed to settings/purchases/Office. | One session-aware transport boundary, staged behind existing adapters. | HIGH | MEDIUM | P2 |
| DUP-002 | DUP | `requestWorkflowPages.tsx:39-57`, `PurchasesPage.tsx:52`, `StockDashboardApp.tsx:222`, backend `settings.service.ts:15` | Repeated categories/groups/divisions/default lists. | Lists coexist with settings API and organization types; fallbacks can diverge. | Reuse frontend constants/settings defaults; retain backend validation authority. | HIGH | MEDIUM | P2 |
| DUP-003 | DUP | Backend `requests.service.ts:537`, `missing-item-requests.service.ts:276`; Office `workspace.service.ts:27`, meetings `meeting-rooms.service.ts:30` | Employee/account resolution repeats with materially different policies. | Inventory can create/update collaborator; Office requires unique existing link; meetings uses requester ID. | Share compatible lookup primitives only; never collapse all four into create-if-missing. | HIGH | HIGH | P2 |
| DUP-004 | DUP | `notifications.service.ts:226`, Office `workspace.service.ts:136`, meetings service notification helpers | Notification creation duplicated across transaction styles. | Office/meetings use transaction EntityManager; older service uses injected repositories. | Transaction-aware delivery helper or outbox only when justified; preserve commit semantics. | HIGH | HIGH | P2 |
| DUP-005 | DUP | `requestWorkflowPages.tsx:1765,1787`, `PurchasesPage.tsx:923`, `shared/components/{StatusBadge,ConfirmModal}.tsx`, Office table | Local status/comment dialogs and repeated error/table shells overlap shared UI. | Existing workflow-specific forms need quantities/required comments; no universal table primitive exists. | Consolidate compatible presentation/error normalization, preserve specialized workflow forms. | HIGH | MEDIUM | P2 |
| ARCH-001 | ARCH | `requestWorkflowPages.tsx:142,877,1190` | Three workflows tightly coupled in one module. | 2,517 lines, multiple distinct dialogs and mutation paths. | Decompose by workflow and pure selectors, section B. | HIGH | HIGH | P1 |
| ARCH-002 | ARCH | `frontend/src/app/StockDashboardApp.tsx:164-588` | Session/navigation and feature data are centralized. | Many independent loaders/state groups and eager imports; global reload coupling. | Extract session and page-specific data ownership incrementally. | HIGH | MEDIUM | P1 |
| ARCH-003 | ARCH | `InventoryPage.tsx:663`, `PurchasesPage.tsx:944`, `SettingsPage.tsx:1` | Large page containers also implement forms/status/report tasks. | Responsibilities in B, not just file length. | Extract independently testable forms/commands first. | HIGH | MEDIUM | P2 |
| ARCH-004 | ARCH | `features/office/{MeetingRoomsPage,WorkspacePanel,WorkspaceAssignmentForm}.tsx`; three Office CSS files | Dense multi-statement lines and layered overrides obscure dependencies. | Effects/permission expressions compressed on single lines; old list selectors remain in `office.css:94`. | Later readability pass and selector-usage review, not automatic reformat during audit. | HIGH | MEDIUM | P2 |
| ARCH-005 | ARCH | `shared/utils/formatDate.ts:1`, Office `workspaceView.ts:27`, backend `purchases.service.ts:445`, `meeting-time.ts` | UTC, browser-local and Casablanca business dates coexist. | getTodayDate uses ISO UTC; Office explicitly uses Casablanca; formatting helpers use browser locale. | Document time semantics and share only equivalent operations; preserve DST rules. | HIGH | HIGH | P2 |
| DEP-001 | DEP | `frontend/package.json` `xlsx` | Unused direct spreadsheet dependency overlaps active fork. | All source XLSX imports use `xlsx-js-style`; lock has separate `xlsx@0.18.5` tree. | Remove unused declaration in cleanup batch, independently assess active fork security. | HIGH | LOW/MEDIUM | P2 |
| DEP-002 | DEP | `frontend/package.json` `@tailwindcss/cli`, `autoprefixer` | No repository command/config consumes these direct packages. | CSS uses `@tailwindcss/postcss`; scripts/Docker invoke Vite, no Tailwind CLI or autoprefixer plugin. | Confirm out-of-repo developer CLI use, then remove direct declarations. | HIGH for repository usage | LOW | P2 |
| DEP-003 | DEP | `backend/src/main.ts:2`; `backend/test/*.cjs` dotenv imports | Direct imports rely on transitive packages. | `express` is not direct dependency; tests require undeclared `dotenv`. Current hoisting makes build pass. | Declare actual runtime/test requirements appropriately; clean-install/container verification. | HIGH | MEDIUM | P2 |
| DEP-004 | DEP | `backend/package-lock.json` `glob@10.5.0`, `uuid@9.0.1`; frontend spreadsheet packages | Deprecated transitive packages and known spreadsheet advisories need separate upgrade review. | Lockfile deprecation metadata; xlsx GHSA references below; npm audit unavailable. | Trace parent compatibility; no blind transitive override or automatic upgrade. | HIGH for metadata/advisory; MEDIUM for reachability | HIGH | P1 |
| PERF-001 | PERF | `StockDashboardApp.tsx:1-53`, purchases/report/analytics imports | Heavy eager application graph. | Entry bundle 2,178,125 bytes; charts, spreadsheet and PDF code statically imported. | Lazy-load page/export boundaries with actual bundle comparison. | HIGH | MEDIUM | P1 |
| PERF-002 | PERF | `OfficeManagementPage.tsx:29-53`, `MeetingRoomsPage.tsx:48-51`, `OfficeMapDetails.tsx:27` | Parent map fetches remain active on non-map tabs; child loads overlapping data. | Parent effects not gated by page; requests include layout, employees, rooms, desk availability and all room calendars. Child reloads rooms/calendars; sidebar separately fetches week. | Gate map-only requests and share date/role-scoped reads; avoid global indiscriminate cache. | HIGH | MEDIUM | P1 |
| PERF-003 | PERF | Backend `workspace.service.ts:52-56,107-120,200-211` | Per-employee/per-request lookups and repeated assignment scans. | employees calls canManage/visible inside loop; availability fetches employee per occupant; requests loads current/approver per row. | Batch scoped employees/accounts/assignments; index in-memory collections; retain per-row visibility semantics. | HIGH | HIGH | P1 |
| PERF-004 | PERF | Backend `meeting-rooms.service.ts:120-146` | Meeting list enriches each row using several queries. | Per-row room/employee/conflict/block/visibility queries; all history loaded without server pagination. | Bulk join/read enrichment and scoped pagination; retain redaction and locks. | HIGH | HIGH | P1 |
| PERF-005 | PERF | `analytics.service.ts:39-51`, `parts.service.ts:95`, inventory list DTO/entity | Full-table reads/filtering and inline image payloads scale poorly. | Analytics loads four tables with joins then filters; parts list returns entity including text imageData; UI pagination is client-side. | Push exact scope/aggregation/pagination to SQL; summary DTO without image bodies; detail image retrieval. | HIGH for query shape; MEDIUM for current impact | HIGH | P1 |
| PERF-006 | PERF | `notifications.service.ts:48,85,251-275` | Summary GET loads broad notification sets and can create reminders. | Admin summary triggers writes, recipient/admin queries per overdue purchase; result truncates to 50 only after loading. | Dedicated idempotent reminder job/transaction; scoped bounded reads and count queries. | HIGH | HIGH | P1 |
| DB-001 | DB | `app.module.ts:51-77`, `docker-compose.yml:36`, workspace migration/entities | Synchronization enabled by Compose and non-production fallback; live workspace schema lacks migration protections. | Read-only catalog: workspace_assignments/requests have no FKs/checks and only PK indexes; migration defines them. Meeting entities disable sync and retain relevant indexes. | Investigate drift provenance; disable implicit sync; approve new forward repair migration after data checks/backups. | HIGH for mismatch; MEDIUM for cause | HIGH | P1 |
| DB-002 | DB | `requests.service.ts:132-175,310-353`; `purchases.service.ts:280-339`; `reservations.service.ts:100-220` | Related stock/status/rating/notification writes are not atomic. | Read-check-save sequences outside transaction/row lock; purchase receipt writes stock then purchase. | Transaction + deterministic lock/idempotent transition with rollback/concurrency tests. Do not remove Office/meeting locks. | HIGH | HIGH | P1 |
| DB-003 | DB | `reservations.service.ts:133-165,181-220,298-311` | Legacy update uses stale same-part snapshot; transitions can release unheld stock. | Fetch part before releasing prior hold; save release via separate object, then apply using old object. Return allows statuses other than Returned, release adds available even when status not held. | Specify legacy transition matrix and fix under transaction after explicit approval. | HIGH static evidence | HIGH | P1 |
| DB-004 | DB | Entities for notifications, collaborators, requests, purchases, reservations | Query-supporting indexes absent in inspected catalog. | Notifications only PK; collaborators only PK; request/purchase/reservation only PK; user unique email is case-sensitive while lookup LOWER(email). | Benchmark candidate indexes after SQL scope changes; add only justified ones through forward migrations. | HIGH for absence; MEDIUM for benefit | HIGH | P2 |
| DB-005 | DB | `collaborator.entity.ts:14`, `users/user.entity.ts:34`; Office email joins | Email-linked identity lacks consistent case-insensitive uniqueness/FK semantics. | Collaborator email not unique; user email unique case-sensitive; Office handles ambiguous links defensively. | Read-only duplicate review and approved identity strategy; preserve IDs/history; no auto-deduplication. | HIGH | HIGH | P1 |
| SEC-001 | SEC | `users.service.ts:39-43,214-357` | Startup unconditionally creates verified privileged default/test accounts with fixed passwords. | ensureDefaultUsers/ensureTestUsers have no production gate; createSeedUser hashes embedded constants and verifies account. | Separately approved bootstrap redesign and account/password review; do not print credentials or delete accounts blindly. | HIGH | HIGH | P0 |
| SEC-002 | SEC | `auth.module.ts:18`, `jwt.strategy.ts:15`, `docker-compose.yml:37` | Known JWT fallback secrets accepted by deployable configuration. | Both token issue and verification have literal fallbacks; Compose supplies a placeholder by default. | Fail closed for missing production secrets; approved rotation/session invalidation plan. | HIGH | HIGH | P1 |
| SEC-003 | SEC | `auth.controller.ts:11-20`, `main.ts:9-18`, `frontend/nginx.conf:1`, Compose published ports | No repository-configured login rate limit or TLS boundary; token lives in localStorage. | No throttler/login limiter; Nginx listens HTTP; backend/DB exposed ports. Upstream controls are unknown. | Confirm network/reverse-proxy threat model, then rate limits/TLS/exposure review; no claim of observed exploit. | MEDIUM for deployed exposure | HIGH | P1 |
| TEST-001 | TEST | `frontend/eslint.config.js`, 17 affected source files | Existing lint baseline fails. | 39 diagnostics: 32 errors/7 warnings; hook state/dependencies, render purity and mixed exports. | Resolve behavior-aware issues, not blanket disables; preserve baseline count in CI. | HIGH | MEDIUM | P1 |
| TEST-002 | TEST | `frontend/test`, backend inventory/procurement tests | Coverage concentrated in Office and division scenarios, not all business invariants. | Four frontend test files are Office-centric; no frontend auth/stock/procurement interaction suite; no inventory approval/receipt rollback race tests. | Add targeted tests before risky refactoring, especially DB-002/003 and account bootstrap. | HIGH | MEDIUM | P1 |
| TEST-003 | TEST | `frontend/test/workspace-view.test.mjs:3-22` | Three tests exercise the removed assignment-list filter workflow. | No application filterAssignments caller; map/date/link tests in same file remain relevant. | Retire only obsolete tests with helper removal; preserve meaningful retained tests. | HIGH | LOW | P2 |
| TEST-004 | TEST | `tools/office-ui-check.cjs:9-143`; integration suite setup | Useful isolated QA is environment-dependent and overwrites tracked artifacts. | Windows Chrome path, Node WebSocket API, PostgreSQL CREATEDB; screenshots/verification written on run. | Parameterize browser/output/test DB and make artifact writes opt-in; preserve isolation guards. | HIGH | MEDIUM | P2 |
| REPO-001 | REPO | Repository root; nested `.gitignore` files | Root `.env` is not protected by nested ignore files. | No root .gitignore; only frontend/backend .env ignore entries; Compose uses root env. No actual .env/private key/token currently tracked. | Add reviewed root ignore policy in later approved batch; do not touch history. | HIGH | LOW | P1 |
| REPO-002 | REPO | `artifacts/office-ui/*`, root floor-plan image | Generated screenshots and internal design reference are tracked but useful. | Nine screenshots total 1,134,765 bytes, plus verification; referenced QA/docs. Floor plan 617,849 bytes referenced in layout/design docs. | Decide retention/privacy policy; do not label obsolete/unused or delete automatically. | HIGH | MEDIUM | P3 |
| REPO-003 | REPO | `README.md:1`, `frontend/README.md:1`, `PROJECT_ARCHITECTURE.md:45`, old design docs | Documentation does not consistently describe current implementation. | Root README is five lines; frontend template readme; architecture claims class-validator/transformer not present; old brand plan still intentional reference candidate. | Later update current runbook and mark historical/proposed docs; preserve useful references. | HIGH | LOW | P2 |
| REPO-004 | REPO | Root, package scripts, Docker builds | No tracked automated quality/deployment pipeline; runtime versions differ. | No CI workflow; tests locally Node 24.16.0, Docker Node 22; backend has no lint script. | Establish CI on supported deployment Node, lint/type/build/isolated DB tests; pin policy, not blind upgrades. | HIGH | MEDIUM | P1 |

### Dependency security evidence and limitations

`npm audit --json --prefix frontend` and the backend equivalent both failed contacting the registry advisory endpoint. No vulnerability totals or clean bill of health can be reported. No install, uninstall, upgrade or audit fix was run.

The lockfile contains unused direct `xlsx@0.18.5`, within the affected ranges of [GHSA-4r6h-8v6p-xvw6](https://github.com/advisories/GHSA-4r6h-8v6p-xvw6) and [GHSA-5pgg-2g8v-p4x9](https://github.com/advisories/GHSA-5pgg-2g8v-p4x9). The first advisory concerns crafted-file parsing and explicitly excludes export-only workflows. Repository application code imports `xlsx-js-style`, not `xlsx`, and observed spreadsheet usage is export-only; no `XLSX.read` ingestion was found. This is not evidence of an exploitable application parsing path. The active fork's bundled engine must be reviewed separately; advisories cannot simply be assigned to it by package-name similarity. Backend lockfile marks glob and uuid deprecated, but that metadata is not a completed security scan.

Keep framework requirements (`@nestjs/platform-express`, passport, rxjs, reflect-metadata, TypeORM, pg), type packages and build plugins even where direct imports are absent. `jsonwebtoken` is used by test/QA tooling and is also a framework transitive requirement: changing its direct dependency classification offers limited savings and is not a removal recommendation. Direct and transitive dependency presence is not a reason to override versions without compatibility testing.

## D. Confirmed and conditional removal candidates

### Confirmed repository-unused application assets

| Asset | Bytes | Evidence / risk |
|---|---:|---|
| `frontend/src/assets/hero.png` | 13,057 | No source/config/docs/test URL or import reference; absent from dist; LOW removal risk. |
| `frontend/src/assets/vite.svg` | 8,709 | Same checks; template file; LOW. |
| `frontend/src/assets/react.svg` | 4,126 | Same checks; template file; LOW. |

### Confirmed low-risk dead files (453 bytes total)

`frontend/src/App.css` (11 bytes), `frontend/src/features/dashboard/QuickAnalyticsPreview.tsx` (387), and these five 11-byte `export {}` files:

- `frontend/src/features/inventory/components/index.ts`
- `frontend/src/features/inventory/hooks/index.ts`
- `frontend/src/features/requests/components/index.ts`
- `frontend/src/features/reservations/components/index.ts`
- `frontend/src/features/reservations/hooks/index.ts`

Verified by resolving relative imports/re-exports from main, scanning all tracked text references and tests/tools, checking dynamic import/URL patterns and reviewing contents. No frontend application import cycle was found by that relative-import graph. This is not proof against unknown external consumers or backend metadata cycles. Packages are private and no public library API is declared.

### Additional aliases with no repository consumers (DEAD-002)

Each is a re-export, not a duplicate service implementation: `features/analytics/analyticsApi.ts` (56 bytes), `collaborators/collaboratorsApi.ts` (70), `inventory/inventoryApi.ts` (64), `notifications/NotificationBell.tsx` (85), `notifications/notificationsApi.ts` (93), `purchases/purchasesApi.ts` (56), `requests/requestsApi.ts` (60), `reservations/reservationsApi.ts` (68), `settings/settingsApi.ts` (56), `suppliers/suppliersApi.ts` (56), all below `frontend/src`. Total 664 bytes. Consumer-policy confirmation is prudent; local use is absent. Active page/type re-exports, including ReservationsPage and inventoryTypes, must remain.

### Conditional assets: no internal runtime use, external/design confirmation required

| Path | Bytes | Classification and remaining check |
|---|---:|---|
| `frontend/public/Background.jpg` | 58,650 | No runtime reference; not byte-identical to active source background. Confirm public URL consumers. |
| `frontend/public/Background2.jpg` | 200,300 | Same; different source image hash. |
| `frontend/public/black.png` | 18,140 | PDF code imports source black.png instead. Confirm external URL consumers. |
| `frontend/public/logo.png` | 131,859 | SHA-256 prefix `431d9f70888d`, identical to active `src/assets/Logo.png`; retain active source copy. |
| `frontend/public/icons.svg` | 5,031 | No HTML/CSS/sprite href references; confirm external sprite consumers. |
| `Logo.png` | 652,727 | Root branding reference, hash differs from active logo; manual design retention. |
| `black.png` | 10,614 | Root reference, differs from source/public versions; manual retention. |

Application asset-path checks covered imports, CSS/Tailwind/HTML, public paths, dynamic URL construction, backend DTO/entity persistence, PDF helpers, Docker/Nginx and documentation. Read-only aggregate inspection found 14 part records and zero nonempty stored image bodies/paths in the current database. This confirms no current `parts.imageData` references to these assets there, not absence from external databases, old backups, remote consumers or future input.

### Required production and retained evidence assets

| File/group | Bytes | Why retained |
|---|---:|---|
| `frontend/src/assets/Background.jpg` | 1,109,740 | LoginPage import at line 6 and dynamic login background selection. |
| `frontend/src/assets/Background2.jpg` | 421,760 | Registration background import at line 7. |
| `frontend/src/assets/Logo.png` | 131,859 | Header and login branding imports. |
| `frontend/src/assets/black.png` | 25,672 | `downloadReports.ts:2` PDF logo loaded via Fetch/FileReader. |
| `frontend/public/favicon.svg` | 9,522 | `frontend/index.html` reference. |
| Nine `artifacts/office-ui/*.png` | 1,134,765 | QA evidence, regenerated by local browser harness; storage-policy decision only. |
| Root `PLAN_SCALIAN-zone sécurisée (1)_page-0001.jpg` | 617,849 | Architectural reference cited in Office layout/design docs; internal layout sensitivity requires retention/access decision. |

No tracked PDF, WebP or font files were found. No built dist/node_modules/log/actual env/private-key files are currently tracked. Existing drawings/screenshots are not application mock data. Starter assets are not required production code. No runtime-referenced asset was classified confirmed unused solely from a missing TypeScript import.

## E. Refactoring candidates and required invariants

1. **Transport/session boundary (DUP-001, ARCH-002).** Current Axios interceptors, Fetch wrapper and unused factory repeat token and 401 behavior. Introduce one session-aware boundary while retaining adapter call signatures and error text. Affects all feature APIs and root orchestration. Test JSON/non-JSON errors, 401 logout, stale requests during account switch, options/headers, notification mutations and all role entry paths. Do not change token storage/auth contract as incidental cleanup.
2. **Workflow pages and shared presentation (ARCH-001/003, DUP-005).** Extract Requests/My Requests/Reservations and their distinct dialogs, inventory form/detail/buy/request dialogs, purchase form/list/report execution, settings panels. Reuse existing shared controls where contracts match; do not replace quantity/rating/decision dialogs with a generic confirmation that loses fields. Test approvals, reject comments, bulk partial failures, return quantities/damage, PDF/XLSX content, selection/pagination and permissions. Roll out one workflow at a time.
3. **Organization/default configuration (DUP-002).** Centralize frontend defaults and consume current settings. Keep backend enum validation and Admin/shared ownership distinctions. Test custom categories/locations, fallbacks before settings load, invalid/removed settings values and division visibility. Frontend/backend semantic agreement can use contract tests without introducing a shared monorepo package prematurely.
4. **Employee resolution (DUP-003, DB-005).** Requests and missing-item requests have compatible create-if-missing behavior; Office intentionally requires a unique existing email-linked profile. An extraction must accept transaction context and preserve those distinct policies. Test mixed-case/duplicate email, missing profile, cross-division employee reporting, Manager's own request to Admin and no self-approval.
5. **Backend workflow boundaries (DUP-004, DB-002, ARCH-001/003).** Move stock/status/rating writes into explicit transactional operations. Notification creation must share the transaction or use a deliberate reliable post-commit mechanism. Test stock conservation, failures between writes, repeated/double decisions, concurrent approvals/receipts and exactly-once notification/rating effects. A shared universal approval engine is not justified: stock quantities, workspace recurrence and meeting half-open intervals have different constraints.
6. **Office readability/styles (ARCH-004).** Clarify effects, permission expressions, local types and CSS precedence before deduplicating selectors. Confirm selector usage in dialogs mounted outside the Office page. Test all five tabs at desktop/mobile widths, employee equipment/profile calendars, map keyboard selection, room IDs/capacities and mode restrictions. Do not infer unused CSS simply from removed JSX class names: shared/multiple-class selectors and profile dialogs need review.
7. **Time helpers (ARCH-005).** Specify business date versus instant versus display formatting. Keep Casablanca DST/gap/fold conversion and recurrence parity authoritative in backend. Test midnight UTC/Casablanca boundaries, Ramadan changes, year transitions, first/last half-hour bookings and finite/indefinite hybrid windows.

## F. Optimization candidates: evidence, benefit and measurement

| Candidate | Existing evidence | Proposed change / expected benefit | Regression risk and measurement |
|---|---|---|---|
| PERF-001 bundle boundaries | Measured 2.178 MB entry JS; static page/export imports | Load charts/report spreadsheet/PDF execution on demand. Optimize active 1.11 MB login background with approved visual comparison. | MEDIUM; compare before/after initial bytes, cold parse time and login rendering; verify PDF/XLSX/logo exports and navigation. Do not promise a specific reduction without a build comparison. |
| PERF-002 Office requests | Source confirms parent effects on every Office tab plus child fetches | Gate map reads by page and share room/date/role scoped reads; debounce only if measured need. | MEDIUM; network-log requests per tab/date/refresh before/after, stale response/account switch tests. Boolean active guards already suppress stale state in many Office effects, but do not abort network work. |
| PERF-003 workspace queries | For E employees, manager listing can execute per-employee account lookups twice; occupancy and request rows add further sequential reads | Load authorized people/accounts once; group assignment data by workspace/employee. | HIGH; count SQL statements and p50/p95 endpoint time at increasing fixture size; exact same authorized identities and recurrence results. Keep write lock. |
| PERF-004 meeting enrichment | Each visible row adds room/employee/conflict/block/permission reads | Batch read enrichment, reuse catalog per response and add scoped history pagination. | HIGH; query counts/response size at 10/100/1,000 fixtures; overlapping/privacy/pending/back-to-back/concurrent tests. Keep deterministic room lock ordering. |
| PERF-005 full lists/images | Unbounded repository reads, authorization/filtering in JS and entity image payloads | Scope/query aggregate before transferring; explicit summary/detail DTOs and server pagination. | HIGH; SQL/serialized response bytes/heap with representative fixtures; preserve totals, exports and page-selection semantics. Current DB has no image bodies, so image savings are capacity planning, not a measured current incident. |
| PERF-006 notification summary | Reads all recipient items then slices 50; reminder writes inside GET | Separate idempotent reminder scheduling, query counts and bounded result items independently. | HIGH; concurrent Admin summary tests, reminder de-duplication/notification privacy tests, SQL count and endpoint latency before/after. |

The 90 SVG resources are bounded (80 desks + 7 offices + 3 rooms); no frame-time issue was measured. Re-rendering the map is not alone justification for memoizing every desk, useCallback everywhere or replacing SVG/canvas. Listener cleanup in `officeApi.ts:20-23` and object-URL cleanup in `downloadReports.ts` already exist; no generalized memory leak is asserted. Lack of cancellation and eager root loaders are review targets, not proof that every effect is incorrect. Query shape and bundle size are established; production severity depends on real dataset/network/CPU measurements.

## G. Protected functionality and database/security changes requiring separate approval

- All four files in `backend/src/database/migrations/`: preserve applied history; repair with a reviewed forward migration, never deletion/rewrite of applied migrations.
- `backend/src/common/{division-access,roles.guard,roles.decorator,authenticated-request}.ts`, auth guards/strategy, users verification/assignment policy, and matching controller guards. Frontend checks are not replacements.
- `backend/src/modules/office/{workspace.service,workspace-schedule,workspace.dto,workspace-assignment.entity}.ts`: lock domain, recurrence, conflicts, assignment history, reporting hierarchy, Admin private offices and no self-approval.
- `backend/src/modules/meeting-rooms/{meeting-rooms.service,meeting-time,meeting.dto,meeting-room.entity}.ts`: sorted room locks, half-open intervals, 06:00-20:00 maximum plus narrower hours, privacy redaction, pending non-blocking semantics, audit, notification and Casablanca time conversion.
- Stock/procurement state and rating operations in requests/reservations/purchases/missing-item services, legacy compatibility fields and relations. No retirement of backend reservation APIs without external-client inventory and approved migration plan.
- Existing `parts.quantity` and `parts.status` look redundant, but are written by multiple workflows and used by compatibility/normalization. Do not drop columns or remove synchronization casually. `notification_seen` has no active repository reads but remains an entity/table; table removal is separately approved database work, not a dead-import cleanup.
- Employee IDs, email/profile mapping, equipment links and user assignments; no automatic profile merge. Changing `responsibleManagerId`, Admin/private office constraints or fallback routing changes authorization.
- Office map geometry/IDs and all five tab behaviors, employee Workspace & Equipment integration, PDF/XLSX output and existing inventory ownership. Preserve 80/7/3 counts and all business records.

### Database-specific observations

The current workspace schema mismatch is directly observed; synchronization causing it is an inference, not a traced incident. `AddWorkspaceAssignments1794355200000:10-14` declares FKs, schedule CHECKs and a partial workspace/employee index, while entities are synchronizable and lack matching relation/index/check metadata. `AppModule` enables sync outside production and Compose defaults it on even in production. The live catalog lacks these protections. Meeting tables opt out of sync and retain migration-defined indexes. No migration was executed on the application database.

For DB-003, a source-based example: same-part Reserved quantity 3 with available 7 is changed to quantity 2. update fetches part (available 7), separately reloads/releases old hold (available 10), then applies quantity 2 using the stale original object (available 5 instead of 8). This is a deterministic control-flow concern, not a transaction executed against user data. Pending-to-return and Pending-to-borrow transitions also need a specified legal matrix; current return helper increases available stock without requiring a previously held status.

Index candidates include recipient/read/createdAt for notifications, employeeId for assignment history, normalized email lookup, request collaborator/status access, and purchase division/status. Existing meeting partial indexes are useful and must not be duplicated. Use representative EXPLAIN plans before choosing column order or adding overlapping indexes; current tiny datasets do not establish a speedup. Missing nonnegative/stock-balance checks on legacy stock are a forward-integrity review subject to existing-data audit, not permission to add rejecting constraints immediately.

## H. Proposed cleanup roadmap

No batch is approved by this audit. Security P0/P1 review can be scheduled ahead of routine cleanup; batch numbering does not mean postponing security.

| Batch | Findings / affected files | Expected benefit | Risk / required tests | Rollback considerations |
|---|---|---|---|---|
| 1. Assets and repository hygiene | ASSET-001; REPO-001/003; conditional ASSET-002/003 and REPO-002 only after decisions | Small safe savings, protect env files, useful runbook | LOW; build/login/PDF smoke; check public URLs and reference retention | Restore files/ignore/docs change from isolated commit; no history rewrite. |
| 2. Dead code/imports | DEAD-001..007; TEST-003; frontend aliases/helpers, backend imports/injections | Smaller maintained surface; remove obsolete test-only list helpers | LOW except entity/table boundary; both builds/tests, import graph and compiler checks | One small commit per compatible group; restore wrapper path if undiscovered consumer appears. Never drop notification_seen here. |
| 3. Dependencies | DEP-001/002/003; DEP-004 reviewed separately | Reduce unused direct packages and implicit hoisting reliance | LOW/MEDIUM for cleanup, HIGH for upgrades; clean npm ci, Docker build, report exports and full tests | Revert package+lock together; preserve reproducibility. Do not use audit fix --force. |
| 4. Frontend sharing | DUP-001/002/005, ARCH-001..005, TEST-001/002 | Consistent UI/transport, localized state and readable components | MEDIUM/HIGH; role-specific UI interactions, errors, comments, bulk actions, reports, dates | Incremental adapter/component extraction; preserve public prop/API contracts. |
| 5. Backend architecture | DUP-003/004, ARCH-001/003 as backend workflow boundaries | Explicit employee and notification behavior | HIGH; authorization, reporting, identity and side-effect tests | Keep policy implementations until equivalence proven; avoid simultaneous domain-wide engine rewrite. |
| 6. Measurable performance | PERF-001..006; gated indexes from DB-004 | Smaller initial bundle, fewer requests/queries, bounded payloads | MEDIUM/HIGH; benchmark with isolated synthetic fixtures, privacy/recurrence/concurrency/export regressions | Compare metrics before/after; revert individual boundary/query changes; no weaken-lock optimization. |
| 7. Separately approved database/security | DB-001..005; SEC-001..003; DEP-004; REPO-004 CI for protected changes | Restore integrity, atomic writes, secure bootstrap/deployment | HIGH; backup/restore rehearsal, duplicate/data checks, race/rollback tests, auth/session and deployment tests | Forward migration/repair plan; credential rotation cannot safely be undone by restoring known defaults; no destructive down migration assumed. |

CI (REPO-004) and critical tests should be introduced early enough to guard batches 4-7. Defining a policy does not require adding an abstraction framework. Existing baseline failures must remain visible while they are resolved.

## I. Baseline validation results

| Command/check | Result |
|---|---|
| `git branch --show-current`; `git rev-parse HEAD`; `git status --short` | Branch/HEAD above; clean initial status. |
| `npm.cmd test --prefix backend` | PASS: includes `tsc -p tsconfig.build.json` backend production build; 72 passed, 0 failed, 0 skipped; ~46.5 s in concurrent audit run. |
| `npm.cmd test --prefix frontend` | PASS: 20 passed, 0 failed, 0 skipped; ~11.6 s in concurrent audit run. |
| `npm.cmd run build --prefix frontend` | PASS: includes frontend project TypeScript build/check (`tsc -b`) and Vite production bundle. |
| `npm.cmd run lint --prefix frontend` | FAIL: 32 errors, 7 warnings across 17 source files; no fixes run. |
| `node backend/node_modules/typescript/bin/tsc -p backend/tsconfig.build.json --noEmit --noUnusedLocals --noUnusedParameters` | Additional diagnostic probe, not existing acceptance command: FAIL with 2 unused imports and 2 unused injected repository properties (DEAD-005/006). Standard backend build passes. |
| Programmatic existing ESLint API, no output file/fix | Confirmed same diagnostic distribution; no source edits. |
| Backend lint | Not executed: no backend lint script/config provided. |
| `npm.cmd audit --json --prefix frontend` / backend | Both unavailable: registry advisory request failed; cache log write also denied. No vulnerability total established. |
| Existing browser QA harness | Inspected, not rerun: it writes existing tracked screenshots/verification, forbidden in this analysis-only task. Earlier artifacts are historical evidence, not a fresh audit browser pass. |
| Docker deployment/images | Dockerfiles/Compose/Nginx reviewed only; no container/volume change or image install/build performed. Local builds do not establish Node 22 container compatibility. |
| Database analysis | Read-only catalog indexes/constraints and image-usage aggregates succeeded; no migrations/writes against app DB. Integration tests independently create/drop isolated DBs. |

Lint errors include set-state-in-effect (25), render purity (3), mixed component/non-component exports (4); seven exhaustive-deps warnings. Representative locations: StockDashboardApp:569/588, CollaboratorsPage:122/580, OfficeManagementPage:31/39/46, OfficeMapDetails:24-32, WorkspaceAssignmentForm:26, OfficeRequestTable:9/21, WorkspacePanel:17/36/74/90, requestWorkflowPages:41/274/1285/1626, SettingsPage:93-98, SuppliersPage:76/348 and shared pagination/selection hooks. These rules identify review work; not all effect-based loading is a correctness defect and blanket suppression is not recommended.

Existing warnings: Vite chunk-size warning; pg deprecation about overlapping client.query during startup/integration setup; npm global-ignore-file environment warning. Frontend test SSR initializes Vite dependency scanning/bundling in ignored caches. No dependency installation/configuration alteration was used to obtain passing checks.

Test gaps requiring priority: inventory stock conservation under concurrent approval/receipt; rollback between stock/status/rating/notification writes; same-part legacy reservation update; illegal Pending transitions; production seed gating and missing-secret failure; frontend auth/session switching, Admin/Manager/Collaborator stock/procurement actions, ratings and report downloads. Office scenario overlap is useful at service and HTTP levels; do not remove it simply as duplication. Three list-filter tests are obsolete candidates specifically because their UI caller was removed.

## J. Decisions before implementation

1. Approve a specific cleanup batch; no implicit approval is inferred from requesting this report.
2. Confirm ownership/retention of root logos, public URLs/sprite, floor plan, historical brand/integration plans and QA screenshots. Public URLs may have external consumers even when no internal import exists.
3. Confirm whether feature aliases are intended stable import boundaries. Choose central service paths or feature facade paths before deleting their unused alternatives.
4. Decide whether to retire obsolete assignment-list frontend helpers/tests. Backend assignment endpoints, history and profile/map management remain protected.
5. Treat fixed privileged seed accounts and JWT fallbacks as a separate urgent security change. Identify actual deployed seed-account usage and arrange credential/bootstrap/session policy; no passwords/tokens are reproduced here.
6. Authorize a data-integrity investigation and forward schema repair plan for the observed workspace drift, with backups and existing-data checks. Do not delete/rewrite applied migrations or infer safety from passing service tests alone.
7. Confirm external consumers and intended status matrix for legacy `/reservations`. Its stock flaws require repair; removing the API or replacing employee equipment data is not authorized cleanup.
8. Agree on benchmark datasets, response contracts and export pagination semantics before server-side pagination/SQL aggregation. Small current data cannot predict production latency.
9. Restore advisory registry access for a complete vulnerability scan; decide the supported Node/container versions and active spreadsheet export library strategy independently of removing unused xlsx.
10. Confirm upstream TLS/access/rate-limit controls and environment-secret handling. This repository alone cannot establish deployed network exposure.

Scope limits: source/static graph review and local baseline checks are not penetration testing, production load profiling, exhaustive history secret scanning or proof that unknown external integrations do not exist. A tracked-text scan found no private-key blocks, AWS access-key patterns, GitHub token patterns or JWT literals; hardcoded bootstrap passwords/fallback secrets are nevertheless confirmed. No real secret values are printed. No claim is made that all historical Git objects, backup databases or upstream infrastructure are secret-free.

Final preservation check: Git reports only this new report as untracked; no tracked application/source/documentation/manifest/lockfile changes. No cleanup, commit or push performed. Implementation awaits explicit approval.
