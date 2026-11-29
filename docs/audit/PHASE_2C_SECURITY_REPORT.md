# Phase 2C Identity and Deployment Security Report

Review date: 2026-11-29 (Africa/Casablanca). Original implementation snapshot.

The [final technical review](PHASE_2C_FINAL_REVIEW.md) supersedes the original
validation/dependency/Docker limitations below. It adds deterministic JS/SQL keys,
bounded counters, ambiguous-notification guards, dependency fixes and stronger
migration tests. Final validation: 172 tests; both Node/Docker builds and browser
checks pass; three moderate dependency findings remain. Docker was initially
blocked by sandbox permissions but became accessible for isolated runtime review.
No real deployment or application-database mutation was performed.

## A. Executive summary

Branch AyDo-Task-22 started clean at 4176c8358c44d5bf616b12a3a97c0a50fe36dea6,
with the Phase 2B follow-up committed. The measured baseline was 152 tests
(126 backend, 26 frontend), superseding the request's older 145-test figure.
The Phase 1, 2A, 2B and repository audits and both authentication/database runbooks
were reviewed before implementation.

Implemented normalized identity matching, safe signup/employee field selection,
concurrent account uniqueness, authentication abuse protection, explicit CORS and
proxy trust, HTTP headers/CSP, bounded legacy inputs, safe unexpected errors and
separate production deployment configuration. All 169 retained/new tests pass.
Frontend source, visual assets, Office geometry and report implementations are unchanged.

Employee uniqueness enforcement is explicitly blocked: two normalized duplicate
employee-email groups exist. Runtime identity selection fails closed; no records
were merged, deleted, rewritten or reassigned. The new user-email index migration
is prepared and tested only on disposable databases, not applied to application data.
No actual credentials, local environments or live sessions were changed.

## B. Finding resolution

| Finding / exact implementation | Root cause and supporting evidence | Minimal implementation / compatibility | Validation | Status |
|---|---|---|---|---|
| DB-005: users.service.ts, requests.service.ts, missing-item-requests.service.ts | Exact email queries and automatic department overwrite could create/select inconsistent profiles | common/email-identity.ts normalizes candidate selection; ambiguous matches reject; mismatch rejects instead of rewriting | Case/whitespace login, concurrent signup, ambiguous profile, ID/hash preservation tests | Runtime addressed; employee index blocked |
| DB-005: collaborators.service.ts | Startup legacy-email rewrite mutated identity; unrestricted spread accepted ID/nested fields; email changes could retarget a link | Removed rewrite; explicit Admin-managed whitelist; duplicate guards under existing advisory lock; linked email edits reject 409 | Admin edit, duplicate prevention and relationship-preservation tests | Addressed for cooperating writers |
| DB-005: workspace.service.ts, meeting-rooms.service.ts, notifications.service.ts | Inconsistent lowercase-only comparisons and first-match account queries | Trim/case-normalized matching, unique candidate selection; workspace own-profile access verifies unique ID | Existing Office suites plus ambiguous-profile and browser checks | Addressed within existing email-link model |
| Registration: auth.service.ts | Public input was spread before forced role/status; ownership claims lacked explicit boundary documentation | Explicit name/email/password/division/group fields; always Pending Collaborator, no scope/JWT; existing Admin verification retained | Forged Admin/Manager/ID/hash/approval fields and privileged employee signup tests | Technical escalation prevented; approval policy remains operational |
| SEC-003: main.ts, common/http-security.ts | No login/register attempt limits, unrestricted origin default and default proxy behavior | Two maintained per-endpoint counters (IP and IP/account), explicit exact origins, bounded proxy trust; case-insensitive limiter paths match Express routing | 429/recovery/shared-IP/spoofed-XFF/trusted-chain/mixed-case-path tests | Addressed with process-local limitations |
| Headers: frontend/nginx.conf, common/http-security.ts | No compatible explicit browser CSP/security headers | Helmet for API; Nginx browser policy and forwarding overwrite; no blind HSTS | Headers integration tests; actual built-frontend CSP/images/charts/map/PDF/XLSX browser run | Browser validated; Docker/Nginx runtime pending |
| Legacy controllers, common/legacy-body-validation.ts | Unchecked object/string/date/identifier inputs could throw or reach writes | Narrow body pipe on ten legacy controllers, service whitelists/validation; Office DTOs unchanged | Invalid body/date/identifier tests plus retained stock rollback/concurrency suites | Targeted gaps addressed; no global DTO conversion |
| Unexpected errors: common/http-security.ts | Unhandled driver errors could expose sensitive diagnostic material in logs | Generic500 with random correlation ID; safe class/status log only; business4xx preserved | Synthetic private-marker exception never appears in response; stock message retained | Addressed HTTP boundary; startup/driver diagnostics still require private operator handling |
| Deployment: Dockerfiles, compose.production.yml | Development DB/API ports/default credentials and backend root user unsuitable for production | Separate no-public-DB/API production stack, explicit configuration, backend node user, health checks, private DB network | Static inspection, Node builds and dependency tree | Runtime validation unavailable |
| Trusted proxy dependency: backend/package-lock.json | npm advisory GHSA-jqcg-44mw-7w3h affected proxy-addr 2.0.7, including mapped IPv6 proxy trust | Targeted compatible patch 2.0.8 only | Installed runtime dependency tree, proxy tests, audit metadata | Critical advisory removed; remaining advisories below |

File paths in this table are under backend/src/modules unless explicitly qualified.
Original findings were established by source inspection and reproduced with isolated
synthetic integration/browser fixtures; live employee values were not used as evidence.

## C. Employee identity analysis

User accounts have stable numeric IDs, credentials, verification and roles; employee
profiles are separate Collaborator rows selected by matching email, without an
explicit account foreign key. responsibleManagerId references User; requests,
equipment, ratings and Office histories reference Collaborator IDs. An email match
is a candidate, not proof of ownership. Authentication requires existing Admin
verification and current-account checks. Public claims cannot confer Admin/Manager
role or management scope; neither employee job-role text nor an email match promotes
a User. Admin must verify claims through an approved private channel before approval.

Read-only compatibility inspection used an explicit REPEATABLE READ READ ONLY
transaction and aggregate counts only:

| Check | Count |
|---|---:|
| Duplicate normalized user-email groups |0|
| Duplicate normalized employee-email groups |2|
| Missing/invalid user emails |0|
| Missing/invalid employee emails |0|
| Users without an employee candidate |9|
| Employee records without an account candidate |4|
| Accounts with multiple employee candidates |2|
| Orphan responsible-manager references |0|
| Orphan equipment, part-request, workspace, meeting references |0 each|
| Unique one-to-one account/employee division mismatches |0|
| Unique one-to-one account/employee group mismatches |0|

Unlinked records can be legitimate and are not automatically defects. Names,
emails, IDs, hashes and row values were not printed. The aggregate-only reusable
preflight is tools/identity-compatibility-check.cjs (exit 2 for conflicts).

Normalization is trim/lowercase; existing rows remain untouched. New account and
explicit employee-email inputs are validated. uniqueEmailMatch rejects multiple
candidates rather than arbitrarily choosing one. Account creation and cooperating
employee writers serialize using the preserved Phase 2B lock. The new
1795100000000 migration checks compatibility under a users table lock and adds
UQ_users_normalized_email; it rejects conflicts without repairing data, retains
old migrations, and refuses rollback that would silently remove safeguards.
Concurrent registration has one success, one generic 400. Notifications and pending
user creation share a transaction. Employee uniqueness has no new index because
existing duplicates block enforcement. Direct SQL can still bypass employee guards.

Linked employee-email changes reject 409 until reviewed maintenance; authorized
unlinked employee management stays available. Existing user-email update APIs were
not added. Request creation no longer silently changes an existing department.
See the separate remediation plan in the deployment runbook. No identity repair
or new verification/invitation workflow was assumed or executed.

## D. Security configuration

See [deployment runbook](../security/PHASE_2C_DEPLOYMENT.md) for full variables,
units, topology and examples. Proposed defaults: 900000ms window; login300/IP and
20/IP-account; signup60/IP and5/IP-account; body5242880 bytes. Counters are
per-route/per-process, expire, use IPv6 grouping and salted HMAC account keys,
and emit generic 429/retry headers. No recovery endpoint exists. Limits count
successful and unsuccessful attempts. They do not impose permanent account lockout.

CORS grants exact configured HTTP(S) origins only; production requires explicit
HTTPS except local loopback. No credentialed wildcard. Bearer headers and current
methods including HEAD remain. Unapproved origins receive no browser CORS grant;
nonbrowser clients still require normal authorization. TRUSTED_PROXY_CIDRS accepts
only explicit bounded IP/CIDR values; blank distrusts forwarding. Nginx overwrites
XFF. Mixed-case/trailing-slash auth routes share the same limiter.

Helmet 8.3.0 (Node >= 18) and express-rate-limit 8.7.5 (Node >= 16, Express>=4.11)
are pinned runtime additions compatible with local Nest 11/Express 5/Node 24 and the
Node 22 image requirements. ip-address 10.7.7 is the new transitive dependency.
Only proxy-addr received a targeted existing-dependency patch; no general upgrade.
Manifest/lock root dependency entries agree and npm ls --omit=dev passes.

API headers deny framing/sniffing; unexpected500 responses carry correlation IDs
without SQL/stack/body details. Business4xx messages remain useful. Nginx policy
permits established images/fonts/styles/charts/downloads without unsafe script
execution. Headers are not duplicated inconsistently. HSTS remains disabled on
local HTTP; valid TLS termination and HTTPS policy belong at the trusted edge.

## E. API compatibility

Successful response shapes, routes, JWT payload/lifetime, role rules, stock
accounting and scheduling algorithms are preserved. Deliberate invalid-request
changes: malformed/oversized inputs fail 400/413 before mutation; excess auth
attempts 429; ambiguous identity and linked email reassignment 409; department
mismatches 403; duplicate public signup 400 uses generic text. Missing-user login
performs a dummy bcrypt comparison; wrong-password pending accounts get the
same 401 as other wrong credentials. Correct pending credentials retain the
existing pending-verification message. Protected public fields are safely excluded.

Division/group remain applicant claims awaiting Admin verification, including the
existing Admin-division option. Restricting choices or adding external ownership
proof requires approval; an optional policy question was asked, with no answer.
No change to that workflow was made. Signup success and duplicate responses still
differ in status/body; rate limiting is not full account-enumeration prevention.
The request is therefore not represented as a new email-verification guarantee.

The body pipe is deliberately narrow; it does not whitelist every legacy DTO or
strip unknown fields globally. Existing service enum/stock/Office validators remain
in place. No pagination API, upload storage architecture or response redesign was added.

## F. Deployment instructions

[Phase 2C deployment and identity runbook](../security/PHASE_2C_DEPLOYMENT.md)
provides prerequisites, exact environment meanings, separate development/production
Compose use, strong secret requirements, TLS/proxy/clientIP validation, application
role provisioning, volume/project preservation, single migration runner and restored
backup rehearsal. README, architecture, auth and database runbooks now link to it.

Do not start the real application during review: startup can run pending migrations
and preserved non-auth empty-table initializers. Collaborator legacy-email rewriting
is removed; empty-table demo initializers remain. New account index is pending.
Never delete volumes, accidentally change project/volume identity, run sync against
valuable data, rotate credentials implicitly or use initial Admin setup on an
established installation. An existing valid JWT_SECRET must be configured before
restart. Production credential checks apply to HTTP startup, not a replacement
for intentional CLI/operator security. Bootstrap and app DB roles must be provisioned
privately; template variables do not create/update existing roles.

## G. Test results

| Validation | Result |
|---|---|
| Baseline |126 backend +26 frontend =152|
| Final npm test --prefix backend (includes production build) |143 passed,0 failed/skipped|
| Final npm test --prefix frontend |26 passed,0 failed/skipped|
| Total retained/new tests |169 passed (+17 backend tests)|
| Frontend production build |Passed; existing large-bundle warning remains|
| Backend noUnusedLocals/noUnusedParameters |Passed|
| Frontend lint |Existing 32 errors,7 warnings; exit1, unchanged frontend source|
| PostgreSQL integration |All retained migration/stock/Office suites and new identity/security suite passed on disposable DBs|
| Vite authentication browser |Passed login/logout/refresh, protected views, old-request isolation and account switching|
| Built-frontend CSP browser |Passed signup, all tested roles/navigation, logos/images,80-desk Office map, employee modal, assignments, meetings, inventory/procurement, charts, PDF/XLSX downloads, logout/isolation; no unexpected runtime/CSP errors|
| Dependency consistency |npm ls --omit=dev passes; lock changes inspected|
| git diff --check |Passed|
| Docker runtime |Unavailable: Docker config access/daemon pipe permission failure; no runtime claim|

Browser validation uses tools/auth-security-check.cjs, synthetic records in uniquely
named disposable databases and a fresh Chrome profile. AUTH_SECURITY_STATIC=1
builds an isolated frontend and serves the actual template's policy through a QA
Node server; this verifies browser policy compatibility, not Nginx syntax/runtime
or official entrypoint rendering. Default mode uses Vite. Both pass. Browser
outputs/downloads remain ignored under artifacts/auth-security and .tmp. Existing
tracked reference assets are untouched. Vite reports existing stream externalization
warnings; no unexpected page exception occurred. Node integration fixtures report
a pg concurrent-query deprecation warning; no test fails. No existing test was
removed or weakened: the old migration fixture only includes the new migration
in its DataSource so its existing no-pending assertions remain meaningful.

## H. Modified files

No files deleted. The complete added/modified inventory is below. Existing
controller changes install the narrow body pipe; identity services use the shared
normalization/guard logic; deployment/templates/docs/tests implement the changes
explained above. Historical reports, prior migrations and frontend product code
are unchanged.

- `.env.example` - Document safe configuration inputs with blank production secrets.
- `PROJECT_ARCHITECTURE.md` - Update current setup/architecture guidance and link deployment precautions.
- `README.md` - Update current setup/architecture guidance and link deployment precautions.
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
- `docs/audit/PHASE_2C_SECURITY_REPORT.md` - Record findings, evidence, validation, blocked work and limitations.
- `docs/auth/SECURE_AUTH_SETUP.md` - Update current setup/architecture guidance and link deployment precautions.
- `docs/database/PHASE_2B_MIGRATIONS.md` - Update current setup/architecture guidance and link deployment precautions.
- `docs/security/PHASE_2C_DEPLOYMENT.md` - Document configuration, safe upgrade, proxy/TLS and authorized identity remediation.
- `frontend/Dockerfile` - Render the Nginx CSP template through the official entrypoint.
- `frontend/nginx.conf` - Template compatible browser headers/CSP, cap bodies and sanitize forwarding.
- `tools/auth-security-check.cjs` - Extend isolated browser checks with actual middleware and built-frontend CSP/export validation.
- `tools/identity-compatibility-check.cjs` - Provide repeatable aggregate-only read-only identity preflight.

## I. Remaining limitations

- Docker/image/Nginx runtime unavailable. Linux Node 22 image behavior, nonroot
  filesystem permissions, network health checks, TLS and template rendering must
  be rehearsed before rollout. Nginx retains its upstream root master.
- Two employee duplicate groups/two ambiguous accounts require separately
  authorized private review; no collaborator index/automatic remediation.
- Admin verification remains the identity trust boundary; no external proof of
  email ownership was added. Department/group claims require human review.
- Public signup success/duplicate outcomes remain distinguishable. Uniform
  acknowledgment would require an API/workflow decision.
- Rate counters are per process; restarts reset them, replicas multiply them and
  distributed clients can evade per-IP-account limits. Corporate NAT/host TLS edges
  can aggregate clients. Verify actual attribution; only trust an explicit edge
  when configuring Nginx real_ip, or enforce per-client limits at that edge.
- Previously seeded passwords require manual review and authorized rotation.
  Client logout does not revoke issued eight-hour JWTs. No token blacklist/refresh
  architecture was added; password changes alone do not revoke tokens.
- A valid JWT_SECRET and explicit production DB/CORS configuration are required
  before restart; no existing secrets were rotated.
- npm audit after the targeted proxy patch reported 9 remaining backend advisories
  (4 moderate,5 high;0 critical): @nestjs/platform-express, body-parser, brace-expansion,
  glob, minimatch, multer, qs, typeorm, uuid. These remain disclosed dependency
  risks requiring separate targeted review, not an automatic npm audit fix.
- Existing 32 lint errors / 7 warnings, frontend bundle warning and pg fixture warning
  remain. No repository-wide cleanup or performance refactor was attempted.
- Existing non-auth startup demo initialization remains; startup is not read-only.
  Safe HTTP errors reduce routine diagnostics; authorized private synthetic
  reproduction may be necessary for investigation. Startup/DB operator logs must
  remain private and must not be copied wholesale into evidence.

## J. Git summary

Branch: AyDo-Task-22. HEAD remains
4176c8358c44d5bf616b12a3a97c0a50fe36dea6. All listed Phase 2C files are unstaged;
index is empty, with no unrelated starting changes. Git diff includes tracked
changes plus the new files listed above (ordinary git diff --stat excludes new
untracked files). Final statistics are recorded below. No commit, push, merge,
reset, deployment, real DB mutation/migration, credential rotation or Phase 3 work
was performed. Reviewed secret-pattern hits were blank-template parsing false positives and existing
development defaults; no new actual secret material was found.
Actual environment files and generated browser artifacts are not
part of the changes. Local values were not copied into this report.

Final snapshot excluding this report: 37 modified tracked files, 9 other new files; 775 insertions and 130 deletions across those files. The report is one additional new file. No files deleted.

## Final review addendum

Final corrections also modify backend/.dockerignore and frontend/.dockerignore
(exclude all local secret variants), and tools/office-ui-check.cjs (ignored output,
account-mount synchronization and deterministic synthetic unlinked fixture).
The new final review report lists all final files and line-specific findings.
AUTH_RATE_MAX_KEYS defaults 10000 per limiter. ASCII folding/ECMAScript whitespace
and C collation are identical in JS/SQL; no stored emails are rewritten.
Two ambiguous profiles also block email-routed notifications with 409 so associated
transactional operations roll back safely. Existing passwords/roles/IDs and
non-auth inventory auto-profile creation remain unchanged.
