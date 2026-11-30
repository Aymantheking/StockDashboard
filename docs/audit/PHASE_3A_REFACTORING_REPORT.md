# Phase 3A Shared Logic and Duplication Removal

Date: 2026-11-29 (Africa/Casablanca).
Branch: AyDo-Task-22. Baseline and unchanged HEAD:
5cce0efd61f75a9cdbefdf1aafaf2bee79baecb7.

## Executive summary

Implemented narrow shared logic behind existing adapters and feature boundaries.
No public route, business workflow, security policy, database schema, dependency,
branding, Office geometry or report implementation changed. All changes remain
unstaged; no commit/push/deployment or actual application-data mutation occurred.

Reproduced the clean baseline: 146 backend +26 frontend =172 tests, both production
builds passing. Final result:151 backend +30 frontend =181 passing tests, no failures
or skips. Both builds, backend unused-symbol checks and all requested browser and
isolated Docker checks pass. Frontend lint decreases from 32 errors/7 warnings to 31
errors/7 warnings, with no new diagnostic signatures or suppressions.

Reviewed REPOSITORY_AUDIT.md, PROJECT_ARCHITECTURE.md, the Phase 1/2A/2B/2C reports
and especially PHASE_2C_FINAL_REVIEW.md. Previous security/transaction improvements
were retained rather than replaced. The new shared code comprises one small badge
component and three domain-focused helper/default modules, plus extensions to the
existing session/API/organization boundaries. No service/page decomposition was done.

## DUP-001: HTTP and authentication transport

Original consumers: AuthSession.fetch and services/api/client.ts. Phase 2A already
centralized session state, expiry timers, unauthorized invalidation, request-generation
checks, StrictMode reactivation and abort-on-logout in AuthSession. The unused old
HTTP factory had already been removed in Phase 1. Those are not claimed as new work.

Remaining duplication: bearer-string construction, combining caller/session signals,
response-generation checks and separate API-base normalization expressions.

Now AuthSession.prepareRequest supplies captured generation, token authorization
and the combined signal. acceptResponse shares the generation/401 decision while
each adapter retains its error representation. shared/constants/api.ts owns
API_BASE_URL, using the existing environment override/default and trailing-slash
normalization; endpoints.ts and the Axios client consume it.

Before (in both adapters):

```ts
const request = session.beginRequest()
// Construct Bearer header and combine caller signal with request.signal here.
```

After:

```ts
const request = session.prepareRequest(callerSignal)
// The adapter installs request.authorization using its own header type.
// The adapter retains its original cancellation/error/Response semantics.
```

Intentionally preserved differences:

- Fetch returns the original Response, including 401 and 429, and throws DOM AbortError
  for stale successes. Callers retain JSON/text/error-message interpretation.
- Axios keeps AxiosHeaders, CanceledError, rejection identity, status/data and binary
  responseType. Only rejected 401 responses trigger invalidation, as before; an
  application-specific validateStatus accepting 401 is not newly reinterpreted.
- Error arrays, business error text, Retry-After and binary bytes are not rewritten.
  getApiErrorMessage in request workflows has one implementation and remains there.
- Login/signup transport remains unauthenticated. No mutation retry, refresh-token
  handling, token persistence change or new HTTP dependency was introduced.

Existing stale-response/logout tests remain. Added tests exercise Fetch 429 and binary
bodies without retries, Axios caller cancellation, error-object identity, binary mode,
429 session preservation and agreement between Axios/Fetch endpoint base values.

## DUP-002: organization values and frontend defaults

Original division arrays were repeated in LoginPage, CollaboratorsPage, request
workflows, PurchasesPage and SettingsPage. Group arrays repeated in the first three.
The same 13 default categories appeared in the root settings state, request fallback,
purchase choices and Analytics color-order catalog. Root state also embedded the canonical frontend stock-location
and numeric settings defaults.

shared/types/organization.ts now owns the ordered division/group values and derives
their TypeScript unions. Existing Division, CollaboratorGroup and InventoryDivision
exports remain. All five division consumers and three group consumers use those
values; spelling/order and the Admin option are unchanged. Backend common/organization.ts
and persisted enums were already centralized and were left unchanged. Roles already
have their appropriate frontend/backend sources; no role/permission array was merged
with a UI label list.

features/settings/settingsDefaults.ts owns frontend fallback categories and creates
fresh AppSettings arrays per mounted session. Root state uses defaultSettings;
request workflows, purchases and Analytics import the same category fallback.
Analytics retains the exact category order used to assign chart colors. The
PurchaseDivision export now aliases the canonical Division type, retaining its
export name and allowed values. The backend
settings service remains authoritative for server settings/default validation, in
its own build boundary. No cross-build package was introduced.

Before:

```ts
const partCategories = [/* the same 13 categories */]
const [appSettings, setAppSettings] = useState<AppSettings>({ /* duplicate defaults */ })
```

After:

```ts
import { defaultInventoryCategories as partCategories } from '../settings/settingsDefaults'
const [appSettings, setAppSettings] = useState<AppSettings>(defaultSettings)
```

User-configured settings still override root fallbacks through the unchanged
loadSettings path. Missing-item forms still accept inventoryCategories props;
purchases retain their existing fallback-only choices rather than silently gaining
a different configuration policy. Category merging with Other, validation, filters
and all default amounts/locations/labels are unchanged. New tests verify ordered
contract values and independent mutable settings arrays without modifying the
fallback catalog. Removing the mixed constant export from the request component
also removes one existing react-refresh lint error; no rule was disabled.

## DUP-003: inventory employee resolution

Phase 2C already supplied deterministic email keys, unique matching and ambiguous-
identity rejection across modules. No change to email-identity.ts, migration/index
expressions or account-linking trust was needed here.

The requests and missing-item services had equivalent lookup/create persistence,
but different caller division/role expressions. New collaborators/inventory-employee.ts
extracts only that inventory operation:

```ts
return findOrCreateInventoryEmployee(repository, user, validatedDivision, profileRole)
```

Both original private policy entry points remain. Requests explicitly retains
Admin-division handling and user.role; missing-item requests retains its existing
requireDivision and role fallback. Each passes its existing transaction-scoped
repository after the existing inventory advisory lock. The helper starts no
transaction and acquires no separate connection/lock.

Behavior stays: unique existing match returned unchanged; department mismatch 403;
ambiguous match 409; new profile uses the canonical email, existing name/group/role
fallbacks and stable identifiers. Existing group/job role/rating/reporting fields
are not overwritten. Office requires unique existing profiles and does not import
the inventory helper. Meeting history still authorizes with requesterUserId.
Employee management and notification ambiguity guards remain unchanged.

Focused tests cover new canonical profiles, stable existing fields/IDs with no
writes, department mismatch, ambiguity and default fields. Existing integration
suites retain concurrent duplicate prevention and stock/Office transaction checks.
The two real duplicate employee-email groups were neither repaired nor queried
for employee values; no real DB write was performed.

## DUP-004: notification construction

Phase 2B already made inventory/procurement/rating/account notification writes
transactionally consistent. Phase 2C added ambiguous-employee privacy guards. Those
boundaries remain unchanged.

Three equivalent entity-construction paths existed: NotificationsService batch
creation, workspace notifications and meeting notifications. New notification-input.ts
owns the typed CreateNotificationInput and notificationEntities builder: stable
recipient deduplication, exact title/message/type/page/section/id/actionability and
existing default handling. NotificationsService re-exports its original input type
for existing imports.

Before:

```ts
for (const recipientUserId of new Set(ids)) {
  await manager.save(Notification, manager.create(Notification, { /* shared fields */ }))
}
```

After:

```ts
for (const notification of notificationEntities(manager.getRepository(Notification), ids, input)) {
  await manager.save(Notification, notification)
}
```

The builder constructs entities only. It does not deliver, query recipients, start
transactions, generate timestamps or save. Recipient authorization remains in each
module. Inventory/account/procurement still use the batch save on the supplied
repository; Office still awaits each save sequentially on its existing manager.
Rollback behavior, message interpolation, target pages/sections, notification types,
read/seen behavior and timing remain with the original workflows. The omitted
workspace targetSection now constructs as null, matching its existing stored NULL;
no caller exposes the unsaved entity, and no response field contract changed.

Tests verify recipient order/deduplication, empty recipients, exact payload/defaults,
input immutability and construction without independent persistence. All original
PostgreSQL rollback/privacy/approval/concurrency tests remain passing.

## DUP-005: genuinely shared presentation

Office already uses its shared tables/modals/confirmations from the prior UI work.
Requests already had one ActionCommentModal reused locally; its required-comment,
quantity/return and tone behavior is workflow-specific and was not extracted merely
to move code. Loading/error/empty rows have different colSpans, timing and copy.
No universal table/dialog/state component was introduced.

The verified equivalent presentation was the request StatusPill and purchase badge.
WorkflowStatusBadge now renders both through a two-variant typed interface. Request
and purchase palettes, case-sensitive labels, pending fallback, markup and exact
class ordering are preserved independently. Dashboard StatusBadge and Office status
styles remain separate because their dimensions/colors differ.

Before: StatusPill in 7 request table/detail positions, plus PurchaseStatusBadge in
one purchase table position. After: one WorkflowStatusBadge,8 positions across 2
consumer modules. Golden HTML assertions cover every defined status, unknown fallback
and statuses supported only by the other workflow. No CSS or styling file changed.

## Architecture, interfaces and dependencies

Four focused runtime files were added: inventory-only resolution, notification
construction, frontend settings defaults, and workflow badges. Existing AuthSession,
API constants and organization types were extended rather than adding parallel
frameworks. Inputs/results use TypeScript types; no new any, DI wiring, package,
schema or build-architecture change was introduced.

Static relative-import analysis, including type imports, found the same one existing
cycle group before/after (existing entity relationships); zero new cycle groups.
New helpers have no back-reference to their consuming services/pages. Full builds
and actual startup validate runtime imports. No manifests/lockfiles were changed.
No Phase 3B page decomposition, Phase 3C service decomposition, Phase 4 optimization,
event bus, asynchronous delivery or new authentication architecture was attempted.

## Before/after measurements

Measurements use the same working directory and local build settings. Runtime
source includes all.ts/.tsx/.css under frontend/src and backend/src; tests/docs,
node_modules and build outputs are excluded. Bytes are on-disk bytes, lines are
splitlines counts. Affected-file totals do not mean every line was edited.

| Measure | Before | After |
|---|---:|---:|
| Runtime source files |179|183|
| Runtime source lines |20992|20903|
| Runtime source bytes |913922|914087|
| Lines in affected existing 18 files plus new helpers |9463|9374|
| Changed runtime lines added/removed |0|172 added,261 removed|
| New focused shared component/helper modules |0|4|
| Local redundant badge renderer functions |2|0 (one shared renderer)|
| Active auth/session implementations |1 boundary with 2 adapters|same boundary/adapters; shared metadata preparation|
| Duplicated bearer/signal preparation bodies |2|1|
| API base normalization expressions |2|1|
| Frontend division/group/category literal catalogs |5/3/4|1/1/1|
| Equivalent inventory lookup/create implementations |2|1 (two caller policy wrappers retained)|
| Notification entity-construction implementations |3|1 (persistence remains caller-owned)|
| Workflow badge renderers / positions |2/8|1/8|
| Automated tests |172|181|
| Frontend lint errors/warnings |32/7|31/7|
| Largest local entry JS bytes |2180727|2179819|
| Same entry gzip bytes (Python gzip level 9) |703564|703474|

Net source line change: -89; source bytes: +165. These are modest organization changes,
not an artificial source-size or runtime-speed target. Entry JS decreases 908 bytes
and level 9 gzip decreases 90 bytes. Compression figures are a consistent local
comparison, not measured network delivery or a runtime performance improvement.
CSS asset filename/hash remains index-CPk04SGP.css; branding image assets are unchanged.

Direct consumer counts: session metadata 2 adapters; API base 2 modules; divisions 5
pages, groups 3 pages; category defaults 4 consumers (root/request/purchase/analytics); inventory
resolver 2 services; notification constructor 3 services; badge 2 modules/8 positions.
These overlapping groups are not summed as distinct files.

## Validation

| Check | Result |
|---|---|
| Baseline npm test backend/frontend |146 +26 =172 passed|
| Final npm test --prefix backend |151 passed,0 failed/skipped; includes backend production tsc build|
| Final npm test --prefix frontend |30 passed,0 failed/skipped|
| Frontend production build |Pass (tsc-b and Vite); existing chunk-size warning|
| Backend unused-symbol checks |Pass: noUnusedLocals/noUnusedParameters|
| Frontend ESLint JSON |31 errors,7 warnings; exit1 remains explicit; zero new file/rule/severity/message-prefix signatures, one removed|
| Authentication browser (Vite) |Pass: logout, stale responses, pending cancellation, Manager/Collaborator isolation, invalid/expired tokens|
| Built-frontend CSP browser |Pass: registration, inventory/images, profiles, assignments/meetings, procurement, charts and PDF/XLSX|
| Office desktop/mobile browser |Pass: geometry/selection/zoom, request/assignment/profile/meeting flows and responsive width|
| PostgreSQL regressions |All retained migrations, stock/receipt/notification rollback, identity, authorization and concurrency suites pass|
| Docker development/production |Both images built and both isolated stacks pass actual runtime checks|
| Actual Nginx browser |All-role login/navigation; refined desktop/mobile map; charts; PDF/XLSX; no unexpected runtime/network/CSP failures|
| Whitespace and protected-path diff checks |git diff --check passes; no entity/migration/Office frontend/CSS/assets/manifest changes|

Nine focused tests were added: 5 backend,4 frontend (two append to existing auth
suites). No existing assertion/test was removed, skipped or weakened. Existing pg
overlapping-query deprecation, Vite development stream warning and large-bundle
warning remain. No repository-wide lint cleanup was attempted.

Docker validation used stock_phase3a_review_a42e2be1 and its_dev project, with
new synthetic credentials, separate PostgreSQL databases/volumes, private networks
and unique/random loopback ports. Production app DB role remains separate from the
bootstrap role. Both images build on Node 22; runtime is nonroot uid 1000. Checked
Nginx syntax/template rendering, headers/CSP, CORS, valid/invalid startup settings,
health/port isolation, explicit Admin initialization, fresh/repeated migrations,
credential/assignment preservation on restart, inventory hold/release accounting,
workspace assignment, manager meeting approval, and actual proxy spoof/rate limits.
The development frontend/API path works. Actual PDF and XLSX downloads also passed
format-signature checks (%PDF and ZIP/PK) and were nonempty, newly generated files. Only review containers were stopped;
volumes remain, and no existing deployment container or actual DB was modified.

## Office visual verification

The approved f3e4faa/c89a836 renderer, geometry, CSS import precedence and furniture
remain unchanged. Current Vite desktop screenshot was visually compared with the
tracked approved desktop reference: same colors, layout and furniture; fixture date
differs. Fresh Docker desktop/mobile rendering was also inspected. 80 desks, 7 enclosed
offices and 3 meeting rooms remain, along with room positions/identities, hybrid
recurrence and Casablanca scheduling. The CSS hash and source diff independently
support preservation. This is selected browser/visual verification, not exhaustive
pixel comparison of every application state.

Generated screenshots/verification/exports remain ignored under artifacts/generated,
artifacts/auth-security and .tmp. Historical screenshots were not overwritten in Git.
The existing Office QA fixture preparation remains unchanged: it removes only an
automatically generated empty synthetic employee inside its disposable database to
exercise the unlinked form; it does not repair/delete actual employee records.

## Remaining limitations and deferred work

- Two existing normalized duplicate employee-email groups still require separately
  authorized remediation. Phase 2C fail-closed behavior remains, including affected
  notification/transaction failures rather than accidental identity assignment.
- Three moderate glob/minimatch/TypeORM aggregate advisories remain as documented
  in Phase 2C; no dependency changes or new audit-fix work was attempted here.
- Historical password review, stateless JWT logout/revocation limitations, explicit
  JWT configuration and Admin identity/department verification remain unchanged.
- Rate limits remain per-process, with bounded capacity and shared-IP limitations.
  Real external TLS/edge/client attribution still needs installation-specific review.
- Large workflow/page/service decomposition, general error/empty-state redesign,
  whole-transport replacement, configurable purchase-policy changes, broad CSS
  extraction, batching/index/performance work are intentionally deferred. None is
  implied by extracting four focused shared modules.
- Existing 31 lint errors/7 warnings and build/deprecation warnings remain visible.

## Complete Git change summary

Started clean on the requested branch/commit. Final HEAD is unchanged; no staged
files, no commits/pushes/merges/history changes. All listed files belong to Phase 3A.
No file was deleted. There are 20 modified tracked files and 7 new files (including
this report). No real environment, dependency manifest, database entity/migration,
security configuration, frontend Office source, CSS, branding asset or report-export
implementation was modified. New test artifacts and isolated Docker scripts remain
ignored and are not part of the review diff.

- `backend/src/modules/collaborators/inventory-employee.ts` - Shared locked-repository inventory lookup/create policy; Office is excluded. Lines 0 -> 25; bytes 0 -> 1157.
- `backend/src/modules/meeting-rooms/meeting-rooms.service.ts` - Reuse notification construction; preserve recipient policy and persistence context. Lines 278 -> 279; bytes 20314 -> 20403.
- `backend/src/modules/missing-item-requests/missing-item-requests.service.ts` - Delegate equivalent inventory persistence; retain caller policy/transaction. Lines 326 -> 310; bytes 11928 -> 11373.
- `backend/src/modules/notifications/notification-input.ts` - Typed deduplicated notification construction without persistence. Lines 0 -> 20; bytes 0 -> 785.
- `backend/src/modules/notifications/notifications.service.ts` - Reuse notification construction; preserve recipient policy and persistence context. Lines 370 -> 347; bytes 14193 -> 13742.
- `backend/src/modules/office/workspace.service.ts` - Reuse notification construction; preserve recipient policy and persistence context. Lines 264 -> 265; bytes 18549 -> 18639.
- `backend/src/modules/requests/requests.service.ts` - Delegate equivalent inventory persistence; retain caller policy/transaction. Lines 700 -> 684; bytes 24430 -> 23875.
- `backend/test/shared-workflow.test.cjs` - Five focused identity/notification behavioral tests.
- `docs/audit/PHASE_3A_REFACTORING_REPORT.md` - Record decisions, exact consumers, before/after metrics and validation.
- `frontend/src/app/StockDashboardApp.tsx` - Initialize editable settings from a fresh shared fallback factory. Lines 867 -> 840; bytes 29949 -> 29420.
- `frontend/src/features/analytics/AnalyticsPage.tsx` - Reuse the identical ordered category catalog; chart palette/export algorithms stay unchanged. Lines 827 -> 813; bytes 28526 -> 28356.
- `frontend/src/features/auth/LoginPage.tsx` - Consume shared organization/default catalogs or exact workflow badge variant. Lines 348 -> 347; bytes 12526 -> 12416.
- `frontend/src/features/auth/authSession.ts` - Reuse session request preparation and generation/unauthorized checks. Lines 101 -> 114; bytes 3778 -> 4109.
- `frontend/src/features/collaborators/CollaboratorsPage.tsx` - Consume shared organization/default catalogs or exact workflow badge variant. Lines 667 -> 655; bytes 24356 -> 24211.
- `frontend/src/features/purchases/PurchasesPage.tsx` - Consume shared organization/default catalogs or exact workflow badge variant. Lines 1279 -> 1239; bytes 48312 -> 47546.
- `frontend/src/features/purchases/purchasesTypes.ts` - Preserve PurchaseDivision export as an alias of the canonical Division contract type. Lines 41 -> 38; bytes 905 -> 896.
- `frontend/src/features/requests/requestWorkflowPages.tsx` - Consume shared organization/default catalogs or exact workflow badge variant. Lines 2517 -> 2480; bytes 92275 -> 91226.
- `frontend/src/features/settings/SettingsPage.tsx` - Consume shared organization/default catalogs or exact workflow badge variant. Lines 794 -> 788; bytes 27262 -> 27207.
- `frontend/src/features/settings/settingsDefaults.ts` - Canonical frontend fallback categories and fresh settings factory. Lines 0 -> 30; bytes 0 -> 845.
- `frontend/src/services/api/client.ts` - Reuse session request preparation and generation/unauthorized checks. Lines 48 -> 46; bytes 1840 -> 1725.
- `frontend/src/shared/api/endpoints.ts` - Use one normalized API base configuration. Lines 21 -> 19; bytes 817 -> 756.
- `frontend/src/shared/components/WorkflowStatusBadge.tsx` - One renderer with preserved request/purchase presentation variants. Lines 0 -> 24; bytes 0 -> 1122.
- `frontend/src/shared/constants/api.ts` - Use one normalized API base configuration. Lines 1 -> 3; bytes 60 -> 161.
- `frontend/src/shared/types/organization.ts` - Canonical ordered frontend values and derived organization types. Lines 14 -> 8; bytes 266 -> 481.
- `frontend/test/auth-session.test.mjs` - Append Fetch 429 and binary-response regression coverage.
- `frontend/test/auth-transports.test.mjs` - Append Axios error/cancellation/binary and URL agreement coverage.
- `frontend/test/shared-presentation.test.mjs` - Ordered domain defaults, state isolation and exact badge HTML tests.

All implementation changes remain available unstaged for independent review.
