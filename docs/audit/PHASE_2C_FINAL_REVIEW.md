# Phase 2C Final Technical Review

Date: 2026-11-29, Africa/Casablanca. Branch: AyDo-Task-22.
Reviewed parent: 4176c8358c44d5bf616b12a3a97c0a50fe36dea6.

## Executive summary and verdict

PASS for the reviewed source commit, with explicit deployment/data limitations
below. No unresolved critical/high implementation defect or verified functional/
visual regression remains in the reviewed scope. This is not authorization to
roll out to the existing database. Employee duplicate remediation remains blocked
and separately authorized. Existing business/authentication approval rules remain.

The review inspected implementation and full tracked/untracked changes, exercised
new counterexamples, corrected verified defects, assessed all nine original
advisory packages individually and performed actual isolated Docker validation.
The original 169-test result increased to 172 (146 backend +26 frontend). Both
local production builds and Docker images pass. Lint remains 32 errors/7 warnings.
The source cleanup/Phase 2A/Phase 2B commits are present: a1b2b47,21ac65d,3ddff13,
4176c83. No historical migration or existing historical audit report was edited.

## Findings, severity and corrections

| Severity | Verified finding and evidence | Correction / final status |
|---|---|---|
| High (latent, fixed) | TypeORM 0.3.20 was below patched save/update and CLI-generation releases. Persistence accepts HTTP-derived fields. `backend/package.json:32` | Pin 0.3.31 within the existing 0.3 series; associated uuid now 11.1.1. Full migration, API, stock and concurrency suites plus Node 22 runtime pass. |
| High (fixed) | Public JSON parser body-parser 2.2.2 had a compressed-body trailing-bytes DoS advisory; the invalid-limit advisory was already mitigated by validated numeric limits. `backend/src/common/http-security.ts:79` | Compatible 2.4.0 patch and qs 6.17.1; malformed/oversize body and actual Nginx 413 checks pass. |
| Medium (fixed) | JS trim removed tabs/Unicode edge whitespace while SQL BTRIM removed only ASCII spaces; locale-sensitive LOWER could disagree with JS. `backend/src/common/email-identity.ts:6` | One explicit whitespace set and deterministic ASCII fold in JS/SQL, C collation; non-ASCII local-part characters retain case. Every trim character and Unicode counterexample tested. No existing non-ASCII emails found. |
| Medium (fixed) | Window expiry alone did not hard-bound distinct rate-limit keys from distributed sources. `backend/src/common/http-security.ts:62` | AUTH_RATE_MAX_KEYS = 10000 per store (maximum 100000); cap includes both expiry maps. New keys return 429 at capacity, existing keys count normally, no eviction/fail-open. Recovery tested; saturation can temporarily deny new clients. |
| Medium (fixed) | Notification recipient lookup was unique by User but could still route another ambiguous employee profile's request details to that account. `backend/src/modules/notifications/notifications.service.ts:188` | Validate unique employee candidate on email-routed delivery and own-notification filtering (`backend/src/modules/notifications/notifications.service.ts:65`). Duplicate identities fail 409 and transactional work rolls back. No ID/history reassignment. |
| Medium (hardening, fixed) | Docker build contexts excluded .env but not every .env.* secret variant. `backend/.dockerignore:9` | Both ignore files now exclude all local variants, retain the example, and both images build. No actual secret variant was copied into source/report. |
| Low (coverage corrected) | Existing notification_seen validator was safe, but tests omitted explicit absent/nonunique/invalid-index cases. `backend/src/database/legacy-schema-contract.ts:56` | Retain validator/migration history; strengthen `backend/test/data-integrity.postgres.test.cjs:139` and `backend/test/data-integrity.postgres.test.cjs:162` with a real failed concurrent unique index. |
| Low (corrected) | Office QA wrote tracked historical output and raced account reload/automatic inventory-profile creation. `tools/office-ui-check.cjs:11` | Ignored output, wait for the actual mounted account, and deterministically prepare only the synthetic empty unlinked fixture (`tools/office-ui-check.cjs:120`). All existing assertions retained. |
| Low (corrected during review) | A Windows text rewrite briefly changed meeting notification separators' encoding. | Restored exact original UTF-8 separator strings; final diff changes only identity matching, with no notification-format redesign. Final suite/image rebuilt. |
| Informational | Production backend static IP makes concurrent one-off run containers collide with an already running backend. | Runbook documents exec with explicitly forwarded bootstrap environment for a running service; actual idempotent CLI execution passes. |

Key references: `backend/src/common/email-identity.ts:6`, `backend/src/common/http-security.ts:62`, `backend/test/deployment-security.postgres.test.cjs:28`, `backend/package.json:32`, `backend/package.json:43`.

The original implementation already covered mixed-case/trailing-slash routes;
review exercised that protection through the real Nginx proxy too. No UI redesign,
stock-model change, scheduling refactor or authorization-scope expansion was made.

## Database, identity, authorization and transactions

The existing User/Collaborator email-candidate model is retained. Numeric IDs,
password hashes, roles/divisions/groups, responsible-manager links, equipment,
requests, ratings and Office histories remain stable. Signup whitelists fields
(`backend/src/modules/auth/auth.service.ts:37`), forces Pending Collaborator/no JWT/no management scope; current Admin
verification remains mandatory. Division/group are untrusted claims for that
existing approval, not independent proof of employee ownership. No invitation,
external email verification or new registration model was assumed.

Account creation (`backend/src/modules/users/users.service.ts:61`) reuses transaction-scoped repositories and notification
manager, so user creation and pending notification are atomic. Cooperating account/
employee/auto-profile creation uses the existing 73424/2 lock. Nested stock work
reuses its manager/connection; it does not wait on a separate connection holding its
own lock. Office 73421/2 and sorted room 73423 locks remain unchanged. All retained
concurrent registration, stock, receipt, assignment and meeting tests pass, without
skipping or weakening existing assertions. No fine-grained lock redesign occurred.

Employee whitelists (`backend/src/modules/collaborators/collaborators.service.ts:193`) exclude IDs, timestamps and nested relationships.
Admin-controlled explicit department/group/rating/reporting edits remain legitimate.
Linked email reassignment fails 409 pending authorized maintenance. Requests and
missing-item requests reject a department mismatch instead of rewriting it. Unique
matching rejects ambiguity across request/profile/notification paths. Meeting
history uses stable requesterUserId authorization even when filtering an employee
history; no arbitrary employee ownership is inferred from email alone.

Read-only preflight used REPEATABLE READ READ ONLY with SELECT aggregates and
ROLLBACK. Findings: 0 duplicate user groups; 2 duplicate employee groups; 2 ambiguous
accounts; 0 invalid/missing user/employee emails; 9 unlinked accounts; 4 unlinked
profiles; 0 orphan manager/equipment/request/workspace/meeting references; 0 unique-
pair division/group mismatches; 0 non-ASCII user/employee emails. No names, addresses,
user/employee IDs or hashes were emitted. Unlinked records alone are legitimate.

Operational impact of the two duplicate groups: affected accounts can authenticate
with their existing verified credentials but ambiguous own-profile, inventory/my
and some Office-list operations reject 409. Creating a meeting requires a unique
profile and rejects ambiguity. Email-routed notifications fail 409 rather than
exposing another profile's data; affected approvals/returns using those transaction-
scoped notifications may roll back. Administrators must not bypass guards or merge
histories automatically. Normal operations for unambiguous users and authorized
ID-scoped management remain covered. The runbook supplies a separate private
ownership/backup/rehearsal/precondition plan; no repair or employee unique index was
applied. Direct SQL/noncooperating employee writers remain outside runtime guards.

The new migration (`backend/src/database/migrations/1795100000000-UniqueNormalizedUserEmail.ts:6`) locks users SHARE ROW EXCLUSIVE, rejects incompatible
keys, then creates the normalized unique expression index in the migration runner's
default transaction. It performs no UPDATE/DELETE or ID/password rewrite. Fresh,
existing-compatible, duplicate-rejecting and repeated-startup tests pass. The entity
marks the expression index synchronize:false so disposable sync cannot replace it;
production synchronization remains disabled. The application database has not been
migrated or restarted. Existing historical migrations remain byte-identical.

The Phase 2B notification_seen fix is present in commit 4176c83. `backend/src/database/legacy-schema-contract.ts:56` reads
pg_index and requires unique, valid, ready, full-table, non-expression keys,
ignoring INCLUDE payload columns and comparing key-column sets without order.
Tests accept reversed (notificationKey,userId) order, reject missing uniqueness,
nonunique indexes, incomplete partial uniqueness, different keys and a real invalid
index left by failed CREATE UNIQUE INDEX CONCURRENTLY. The fixture is disposable;
no system catalogs were manually altered and no validator check was weakened.

## HTTP security and compatibility

Execution order in `backend/src/common/http-security.ts:79`: disable powered-by/set bounded proxy trust; Helmet;
bounded JSON/flat-urlencoded parsing; exact-origin CORS; IP counter then salted
IP/account counter for each sensitive route; global safe exception handling. Nest
uses bodyParser:false to avoid a second parser. `backend/src/common/http-security.ts:89` covers case and trailing
slashes; query suffixes do not change router path matching. Valid preflight returns
204, unauthorized origins get no CORS grant, and no credentialed wildcard is used.
Bearer authentication/required methods and business4xx messages remain intact.

IPv4 and mapped IPv6 normalize to the same key. IPv6 hosts share the maintained
/56 grouping; tests distinguish different prefixes. Untrusted forwarding is ignored;
trusted chains use the nearest untrusted hop. Actual Nginx overwrites client XFF,
and changing spoofed headers does not reset its429 threshold. Proxy trust is an
explicit IP/CIDR list, never unrestricted true/hop count or/0. Pair keys are HMACs
with an ephemeral salt, not raw email addresses. The hard cap bounds four stores;
expiry/reset avoids permanent user lockout. Multi-instance/distributed limits and
corporate NAT aggregation remain documented operational limitations.

The narrow body pipe remains on ten legacy controllers; Office DTOs, scheduling,
stock transactions and response shapes are preserved. Invalid identifiers/types,
calendar dates, quantities, malformed bodies and excessive bodies reject before
writes. Protected signup/employee fields are excluded explicitly. Unexpected500
responses retain only a generic message/correlation ID; logs exclude body/SQL/
parameters/token/stack. Intended business errors remain descriptive. Startup/DB
operator logs must stay private. Existing pending-signup/duplicate responses remain
distinguishable; no claim of full account-enumeration prevention is made.

## Office Map visual regression investigation

Approved reference identified from f3e4faa's renderer/refinement work and c89a836's
workflow refinement, documented in docs/office/SCALIAN_OFFICE_DESIGN.md with tracked
desktop/mobile screenshots. `frontend/src/features/office/WorkspaceMap.tsx:36`, `backend/src/modules/office/office-layout.ts:13` and refinement/workflow `frontend/src/features/office/OfficeManagementPage.tsx:17` match that
approved source; component selection is OfficeManagementPage -> WorkspaceMap,
not a resurrected simplified renderer. `frontend/src/features/office/OfficeManagementPage.tsx:17` imports remain office.css then
refinement then workflow (`frontend/src/features/office/OfficeManagementPage.tsx:17`). Phase1 removed only unused assignment-list/filter
selectors/types/helpers; it retained all renderer geometry, furniture, shadows,
carpet/glass/hatch patterns, room labels and source assets. Source/public asset
hashes and this final diff show no Phase 2C frontend product-code change.

Fresh Vite desktop 1440x1100 and mobile 390x1000 browser checks pass all map/selection,
zoom, room position/identity, profiles, calendars, assignment/request and responsive
assertions. The desktop screenshot was visually compared against the tracked
reference: same refined furniture, geometry, spacing, colors and sidebar layout;
only fixture date changed. Actual Docker/Nginx screenshots independently display the
same refined design with 80 desks, 7 enclosed offices and 3 meeting rooms. Charts,
images and PDF/XLSX work under the real rendered CSP. All generated evidence is
ignored under artifacts/generated or artifacts/auth-security.

Both Dockerfiles copy the correct build contexts and the Vite dist/public assets.
Fresh images contain and render the current renderer. Read-only inspection of the
pre-existing stockdashboard-frontend container also finds refined-floor-map and
refined-desk-label assets; it was not restarted or signed into. Its earlier
simplified-map observation cannot be reproduced/proven from available evidence.
Stale images/browser caching or an earlier build are hypotheses, not an established
root cause. No verified source/design regression remains; no historical frontend
was restored. Review actual image/content hashes and clear cache during a later
authorized rollout if that observation recurs.

## Actual Docker validation

Initial sandbox Docker access failed on ~/.docker/config.json/daemon pipe. A
read-only elevated availability check succeeded: engine 29.5.3. Therefore the
original 'runtime unavailable' limitation is superseded by this review, not silently
repeated. Both production images built using Node 22-alpine; backend runtime is
Node v22.23.5, uid 1000 and can read compiled files and dependencies. npm ci and
production npm ci --omit=dev succeeded in the images.

Two separate projects were used: stock_phase2c_review_4208d1ee and its_dev variant.
Each has its own PostgreSQL volume/database/network; credentials are random
synthetic values in ignored local fixtures. Production frontend used a unique
loopback port and alternate private subnet; development ports were overridden to
random loopback mappings. Neither stack touched the existing application DB/volume.
Production uses distinct bootstrap and application DB roles. Runtime checks passed:

- Both Compose configurations validate; both Docker images build.
- PostgreSQL/backend health; production DB/API have no published host ports;
  frontend is loopback-only. Development frontend/API startup and proxy connectivity.
- Nginx-t; official entrypoint renders CSP with no unresolved placeholder; CSP/header
  compatibility; no blind HSTS on local HTTP.
- No startup users, explicit first Admin command repeated safely, actual role login,
  Pending/no-privilege signup and profile authorization.
- Fresh migration ledger/index; final C-collation expression on fresh development
  DB; repeated backend startup preserves user credentials/roles and assignments.
- Invalid/missing JWT, weak DB password, wildcard CORS and true proxy trust fail
  before connecting to an intentionally unreachable DB host in separate processes.
- Malformed400, oversized413, permitted preflight, unauthorized-origin CORS denial,
  actual proxy spoof resistance and mixed-case/trailing-slash login 429.
- Inventory create/read and reservation hold/release stock conservation; workspace
  assignment and responsible-manager meeting approval through real Nginx APIs.
- Actual headless Chrome against container-served frontend: all-role login/map,
  refined desktop/mobile layout, charts and PDF/XLSX downloads; no unexpected
  runtime/network/CSP failures; logout clears authentication storage.

External host TLS edge/HSTS, real corporate client attribution and multi-host
network policies remain deployment-specific and were not validated. Nginx retains
its upstream root master/unprivileged workers; backend is nonroot. Static backend
IP means concurrent one-off run containers can collide; runbook documents exec
for explicit bootstrap while backend is running. Only these review containers were
stopped after validation. Their two isolated volumes are retained; none were deleted.

## Dependency advisory assessment

Source: current npm registry audit metadata queried on 2026-11-29, plus installed
package manifests and TypeORM runtime call sites. Initial audit 9 package findings
(5 high, 4 moderate); final 3 moderate, 0 high,0 critical. Aggregate package findings
include transitive effects and are not 9 distinct root vulnerabilities. All 9 assessed:

| Package and initial installed version | Directness / deployment exposure | Reachability and compatible action | Regression risk / final state |
|---|---|---|---|
| @nestjs/platform-express 11.1.24 | Direct runtime | High aggregate via bundled multer 2.1.1; no FileInterceptor/UploadedFile/multipart endpoint in application. | Keep Nest unchanged; scoped multer override removes aggregate; API/browser tests pass. |
| body-parser 2.2.2 | Transitive runtime via Express | Compressed-body DoS reachable before auth; validated numeric limit already prevents bad-limit bypass. Patch2.4.0 within parent's range. | Parser strictness/encoding risk; malformed/oversize/CORS tests and actual proxy requests pass. |
| brace-expansion 2.1.1 | Transitive runtime install via glob/minimatch | Patterns are operator-owned startup/CLI paths, not HTTP input. Patch2.1.8 fixes six expansion DoS advisories in same major. | Glob edge semantics risk; fresh/existing migrations, builds and runtime pass. |
| glob 10.5.0 | Transitive runtime install via TypeORM; startup/CLI use | AbortSignal cancellation and minimatch aggregate; TypeORM uses glob.sync on fixed config paths, not attacker patterns or AbortSignal. No compatible10.x fix from audited tree. | Remains moderate; forcing modern glob/framework major risks loader/Node compatibility and is outside scope. |
| minimatch 9.0.9 | Transitive runtime install via glob | Amplified attacker glob could consume CPU/memory, but no public glob-controlled input found. Advisory fixed>=11.0.1 outside current dependency major. | Remains moderate; defer major override with dedicated loader compatibility review. |
| multer 2.1.1 | Transitive runtime install, pinned by Nest adapter | Six nested-field/aborted-upload/filter-teardown DoS or size-bypass advisories. No application multipart interceptor, but remove latent exposure. Scoped2.5.0 same-major override. | Multipart adapter risk; Nest unchanged, compiled/runtime/browser smoke pass; no claim of testing a nonexistent upload feature. |
| qs 6.15.2 | Transitive runtime via Express/body-parser | Three parse/stringify DoS reports; extended:false mitigates nested parser exposure, no attacker callable own methods from JSON, but parser is installed on HTTP path. Update6.17.1 within range. | URL encoding/query edge risk; integration/browser tests pass; no public contract migration. |
| typeorm 0.3.20 | Direct runtime/CLI | save/update SQL injection potentially relevant to HTTP-derived persistence; MySQL orderBy advisory not reachable on PostgreSQL; migration template injection is CLI-only. Pin 0.3.31 fixes direct advisories and uuid. | Metadata/driver/schema risk; all migration/concurrency/role suites plus fresh/restart Node 22 images pass. Final aggregate moderate via glob only. |
| uuid 9.0.1 | Transitive runtime via TypeORM | v3/v5/v6 caller-supplied-buffer bounds report; no such application input/call path found. TypeORM 0.3.31 legitimately updates to11.1.1. | UUID export/format risk; installed version is parent's intended dependency and all tests/builds pass. |

- body-parser: [GHSA-v422-hmwv-36x6](https://github.com/advisories/GHSA-v422-hmwv-36x6), [GHSA-27r3-jxmh-p828](https://github.com/advisories/GHSA-27r3-jxmh-p828).
- brace-expansion: [GHSA-3jxr-9vmj-r5cp](https://github.com/advisories/GHSA-3jxr-9vmj-r5cp), [GHSA-mh99-v99m-4gvg](https://github.com/advisories/GHSA-mh99-v99m-4gvg), [GHSA-rgw5-rvv9-x895](https://github.com/advisories/GHSA-rgw5-rvv9-x895), [GHSA-q2hr-2g5m-vwhr](https://github.com/advisories/GHSA-q2hr-2g5m-vwhr), [GHSA-qhr7-859c-m2p7](https://github.com/advisories/GHSA-qhr7-859c-m2p7), [GHSA-6j4f-fj2g-mc7p](https://github.com/advisories/GHSA-6j4f-fj2g-mc7p).
- glob: [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4).
- minimatch: [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249).
- multer: [GHSA-72gw-mp4g-v24j](https://github.com/advisories/GHSA-72gw-mp4g-v24j), [GHSA-3p4h-7m6x-2hcm](https://github.com/advisories/GHSA-3p4h-7m6x-2hcm), [GHSA-wc9g-mqfw-jrwm](https://github.com/advisories/GHSA-wc9g-mqfw-jrwm), [GHSA-qvfw-j98x-7q72](https://github.com/advisories/GHSA-qvfw-j98x-7q72), [GHSA-535w-7cp7-47q4](https://github.com/advisories/GHSA-535w-7cp7-47q4), [GHSA-q7qp-rjg7-q26m](https://github.com/advisories/GHSA-q7qp-rjg7-q26m).
- qs: [GHSA-x5fp-wj9c-mxmx](https://github.com/advisories/GHSA-x5fp-wj9c-mxmx), [GHSA-4mjr-xmp4-gh2g](https://github.com/advisories/GHSA-4mjr-xmp4-gh2g), [GHSA-6pq8-jhm2-2vcw](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw).
- typeorm: [GHSA-q2pj-6v73-8rgj](https://github.com/advisories/GHSA-q2pj-6v73-8rgj), [GHSA-9ggv-8w38-r7pm](https://github.com/advisories/GHSA-9ggv-8w38-r7pm), [GHSA-2rp8-mm9q-fp49](https://github.com/advisories/GHSA-2rp8-mm9q-fp49).
- uuid: [GHSA-w5hq-g745-h8pq](https://github.com/advisories/GHSA-w5hq-g745-h8pq).

No audit fix --force, major Nest/TypeORM upgrade, general dependency cleanup,
Redis or new authentication infrastructure was introduced. Lock changes are the
security additions, targeted security patches and their dependency graphs only.
Manifest/lock dependency roots and installed runtime tree agree. Docker clean
installs validate the lock and production dependency closure.

## Final validation and retained-test review

| Check | Result |
|---|---|
| Complete backend npm test (includes production tsc build) |146 pass,0 fail,0 skip|
| Complete frontend npm test |26 pass,0 fail,0 skip|
| Total |172 pass; +3 compared with 169 at review entry; original pre-Phase 2C 152 retained|
| Frontend tsc/Vite production build |Pass; existing large-chunk warning|
| Backend noUnusedLocals/noUnusedParameters |Pass|
| Frontend ESLint JSON |32 errors,7 warnings, same baseline; exit1 remains explicit|
| PostgreSQL migration/concurrency suites |Pass, including all required notification_seen counterexamples|
| Authentication browser (Vite) |Pass; actual logout, pending requests, old-response/account isolation|
| Built-frontend CSP browser |Pass; signup, images, profiles, Office, inventory/procurement, charts and exports|
| Office desktop/mobile browser |Pass; ignored output and synthetic unlinked-state preparation|
| Docker build/runtime and actual container browser |Pass as scoped above|
| git diff --check and staged whitespace check |Pass|

Retained tests were not removed/skipped or weakened. The existing migration test
fixture includes the new migration so pending-ledger assertions remain meaningful;
new missing/nonunique/invalid-index checks strengthen it. Office QA still asserts
actual disabled unlinked controls: the old inventory loader auto-creates the newly
logged-in synthetic profile, so the harness removes only that new empty fixture row
inside its disposable DB before exercising Office. It does not delete live records
or remove assertions. Authentication/browser synthetic credentials are random and
not written to tracked evidence. Existing pg overlap, Vite stream-externalization
and bundle warnings remain; no new lint diagnostic was introduced.

## Remaining deployment limitations

- Two duplicate employee groups/two affected accounts need separately authorized
  remediation; employee uniqueness remains unapplied. Real application schema/data
  were only inspected in explicit read-only transactions.
- Three moderate glob/minimatch/TypeORM aggregate advisories remain on operator-
  controlled loader paths; no public pattern input was identified.
- Historical seeded passwords still need approved manual review/rotation. No existing
  passwords/JWT secrets changed. Logout/password changes do not revoke existing
  eight-hour JWTs. Configure a valid JWT_SECRET before any authorized restart.
- Current Admin approval must verify identity/email ownership and department/group;
  public signup outcome enumeration remains distinguishable by the existing API.
- Per-process counters restart/reset and do not coordinate across replicas. NAT/TLS
  edges may aggregate clients. Validate exact trusted-edge realIP handling and HTTPS
  before deployment; no blind HSTS. Capacity429 is deliberately fail-closed.
- Existing non-auth empty-table demo initialization and inventory automatic profile
  creation remain. Startup is not a read-only validation operation.
- Frontend lint debt remains 32 errors/7 warnings. No broad lint/performance cleanup.
- Review Docker containers are stopped; synthetic volumes retained per instruction.
  No actual deployment was restarted; only its public frontend assets were read.

## Complete Git summary

Review began on expected branch/HEAD with 47 Phase 2C files unstaged and an empty
index. All starting changes were Phase 2C; no unrelated user change was staged.
Additional reviewed changes: two .dockerignore files, Office browser harness, and
this final report. All final changed files and purposes are listed below. No file
was deleted. Frontend product source/assets, prior migrations, frozen legacy
validator and historical audit reports remain unchanged. Generated PNG/JSON/video,
local .env, synthetic Docker credentials and .tmp scripts are excluded from staging.

- `.env.example` - Document safe configuration inputs with blank production secrets.
- `PROJECT_ARCHITECTURE.md` - Update current setup/architecture guidance and link deployment precautions.
- `README.md` - Update current setup/architecture guidance and link deployment precautions.
- `backend/.dockerignore` - Exclude all local secret variants from backend build contexts.
- `backend/.env.example` - Document safe configuration inputs with blank production secrets.
- `backend/Dockerfile` - Run the backend production process as the existing node user.
- `backend/package-lock.json` - Lock added middleware/transitive dependency and targeted proxy-addr patch.
- `backend/package.json` - Pin the two maintained runtime security middleware dependencies.
- `backend/src/app.module.ts` - Register the new forward user-email migration in runtime and CLI paths.
- `backend/src/common/email-identity.ts` - Centralize validated normalization and fail-closed unique candidate selection.
- `backend/src/common/http-security.ts` - Configure bounded settings, middleware, rate limits, headers, CORS and safe errors.
- `backend/src/common/legacy-body-validation.ts` - Validate concrete legacy JSON types, identifiers, quantities and dates.
- `backend/src/database/data-source.ts` - Register the new forward user-email migration in runtime and CLI paths.
- `backend/src/database/migrations/1795100000000-UniqueNormalizedUserEmail.ts` - Add forward compatibility-checked normalized user-email uniqueness, without rewriting data.
- `backend/src/main.ts` - Validate deployment settings before AppModule loading and install shared HTTP controls.
- `backend/src/modules/auth/auth.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/auth/auth.service.ts` - Whitelist signup claims, retain pending approval and bound login disclosure/timing.
- `backend/src/modules/collaborators/collaborators.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/collaborators/collaborators.service.ts` - Remove startup identity rewrite, whitelist employee edits and guard duplicates/link reassignment.
- `backend/src/modules/meeting-rooms/meeting-rooms.service.ts` - Normalize employee/account matching while retaining requester-ID authorization and booking rules.
- `backend/src/modules/missing-item-requests/missing-item-requests.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/missing-item-requests/missing-item-requests.service.ts` - Use unique normalized employee selection and reject silent department reassignment.
- `backend/src/modules/notifications/notifications.service.ts` - Normalize recipient/visibility matching and reject ambiguous account candidates.
- `backend/src/modules/office/workspace.service.ts` - Normalize ownership and reject ambiguous own-profile access, retaining Office scheduling.
- `backend/src/modules/parts/parts.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/purchases/purchases.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/requests/requests.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/requests/requests.service.ts` - Use unique normalized employee selection and reject silent department reassignment.
- `backend/src/modules/reservations/reservations.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/settings/settings.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/suppliers/suppliers.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/users/admin-initialization.ts` - Reuse centralized email normalization; preserve explicit idempotent bootstrap.
- `backend/src/modules/users/user.entity.ts` - Retain the migration-owned normalized email index during optional disposable synchronization.
- `backend/src/modules/users/users.controller.ts` - Apply the narrow legacy body-validation pipe; retain routes and guards.
- `backend/src/modules/users/users.service.ts` - Normalize unique account lookup and serialize validated creation with atomic notifications.
- `backend/test/data-integrity.postgres.test.cjs` - Include the new migration in the existing fixture without changing its assertions.
- `backend/test/deployment-security.postgres.test.cjs` - Exercise identity, privilege, validation, rate/proxy/CORS/header/error protections in a disposable DB.
- `compose.production.yml` - Separate production ports/networks, required credentials, proxy trust and health checks.
- `deployment.production.env.example` - Document safe configuration inputs with blank production secrets.
- `docker-compose.yml` - Keep exposed development workflow with explicit development NODE_ENV.
- `docs/audit/PHASE_2C_FINAL_REVIEW.md` - Record independent findings, corrections, advisory assessment, visual/Docker evidence and verdict.
- `docs/audit/PHASE_2C_SECURITY_REPORT.md` - Record findings, evidence, validation, blocked work and limitations.
- `docs/auth/SECURE_AUTH_SETUP.md` - Update current setup/architecture guidance and link deployment precautions.
- `docs/database/PHASE_2B_MIGRATIONS.md` - Update current setup/architecture guidance and link deployment precautions.
- `docs/security/PHASE_2C_DEPLOYMENT.md` - Document configuration, safe upgrade, proxy/TLS and authorized identity remediation.
- `frontend/.dockerignore` - Exclude all local secret variants from frontend build contexts.
- `frontend/Dockerfile` - Render the Nginx CSP template through the official entrypoint.
- `frontend/nginx.conf` - Template compatible browser headers/CSP, cap bodies and sanitize forwarding.
- `tools/auth-security-check.cjs` - Extend isolated browser checks with actual middleware and built-frontend CSP/export validation.
- `tools/identity-compatibility-check.cjs` - Provide repeatable aggregate-only read-only identity preflight.
- `tools/office-ui-check.cjs` - Protect historical artifacts and make account/unlinked QA deterministic.

The commit condition review passes subject to the documented separate operational
limitations. Intended commit message:
`fix(security): harden employee identity and deployment configuration`.
The resulting hash/status are returned after committing (the report cannot embed
its own final commit hash without changing that hash). No push, merge, history
rewrite, real DB migration/data mutation, credential rotation, volume deletion or
Phase 3 work was performed. Disposable fixture DB writes and migrations are the
only permitted test mutations. No existing user/employee record was repaired.

Final pre-stage inventory: 40 modified tracked files and 11 new files (51 total); no deletions. Diff excluding this report: 1347 insertions, 495 deletions. Final index secret/whitespace/path checks are required before the commit.
