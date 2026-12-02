# Phase 5 production readiness

**2026-12-02 · Africa/Casablanca**
**Repository** StockDashboard · **Branch** `AyDo-Task-22` · **Baseline** `9779540`

The local branch and cached remote reference matched the approved Phase 4
commit. The incoming tree was clean. GitHub did not respond to the live
reference query, so this review used the verified local revision.

## Repository changes

- Replaced pagination and draft synchronization effects with event updates
  and guarded state updates scoped to their input. Office requests retain
  cancellation guards and use the same server reads. The authenticated
  bootstrap defers dispatch until transport setup and cancels a replayed
  mount's pending dispatch. ESLint rules and TypeScript settings are intact.
- Standardized the reference runtime to Node 22.23.5 and npm 10.9.9 in
  `.nvmrc`, engine ranges, CI and Node container stages. Windows validation
  also used the available Node 24.16.0 and npm 12.0.2 host runtime. Node 22
  is in maintenance LTS. [Official release schedule](https://raw.githubusercontent.com/nodejs/Release/main/schedule.json)
- Added a read-only GitHub Actions workflow covering clean installs, lint,
  compile and unused-symbol checks, real PostgreSQL integration and
  migrations, production Docker image builds, and full and runtime-only
  npm advisory jobs. Failed PostgreSQL connectivity and skipped backend
  tests fail the relevant step. Production deployment remains a separate
  operation. No hosted workflow execution was recorded.
- Added process liveness and database-backed application readiness under
  the existing API prefix. The original API root response remains
  available. Production Compose uses readiness. Request correlation is
  server-generated and shared by response headers and sanitized exception
  records. Startup records identify database bootstrap, listening and
  startup failure without adding configuration values to those events.
- Added a repeatable synthetic backup drill and consolidated deployment,
  verification, recovery, monitoring and administrator operations guides.
  Production networking, authorization, migrations, and advisory locks
  retain their existing design.

## Dependency security

The incoming backend audit reported one critical and three moderate
findings. The compatible lockfile refresh updated cross-spawn from 7.0.6
to 7.1.2 and cleared the critical finding. The remaining moderate findings
are glob and minimatch and their TypeORM dependency chain. They affect
file traversal or matching, mainly in tooling and migration discovery.
The application's migration paths are repository-controlled. npm
proposes a TypeORM major update, which requires separate compatibility
review. No forced audit fix was used.

The incoming frontend audit reported critical cross-spawn and high-severity
findings in or below Axios, Vite, PostCSS and their dependency chains.
The compatible update retained the declared major-version constraints.
Axios is a runtime HTTP dependency and Vite, PostCSS and ESLint run during
build or development. A successful post-remediation audit returned
zero frontend findings for both complete and production-only audits.
The spreadsheet fork still requires manual
advisory review, as npm metadata does not establish the security of code
embedded in its distributed bundle. The application generates XLSX
reports and has no spreadsheet import path.

A tracked-path and credential-marker scan found environment templates
and no matching tracked private-key or token patterns. Docker build
contexts exclude local environment files. The Nginx image moves to the
supported 1.30 stable line. [Nginx stable and legacy releases](https://nginx.org/en/download.html)

JWT signatures, password hashing, bounded authentication limits, CORS,
proxy trust, CSP, request limits, safe errors, identity ambiguity and
permission enforcement remain covered by isolated validation. Client
logout does not revoke a previously issued JWT. Historical seeded account
passwords, company ingress, TLS, and existing duplicate employee profiles
require administrator review. This phase did not inspect real accounts.

## Recovery evidence

The PostgreSQL 18.4 rehearsal produced a 96,524-byte custom archive,
verified its archive catalog, and restored it in a single transaction to
a newly created database. It compared complete ordered row fingerprints
and 18 sequence positions. The restored fixture contained 4 users, 54
employee profiles, 103 parts, 200 requests, 100 purchases, 500 notifications,
100 workspace assignments, 200 meetings and all 7 migration records.
The backup command took 642 ms and restore took 559 ms on the local
fixture. These timings do not include operational cutover or establish
production recovery objectives. The drill retained the archive and checksum
only under ignored `.tmp/backups/`.

The [backup runbook](../database/BACKUP_AND_RECOVERY.md) covers restricted
storage, file and restore verification, retention and recovery approval.
The [controlled release runbook](../security/PRODUCTION_RELEASE.md) covers
separate PostgreSQL roles, maintenance windows, preservation of the existing
volume, migration rehearsal, HTTPS, smoke tests and rollback.

## Release validation

- Local clean dependency installs, TypeScript unused-symbol checks, both
  production builds and frontend lint passed. All 169 backend tests and
  35 frontend tests passed. New checks cover readiness failure, server-generated
  request IDs and sanitized startup configuration diagnostics. There were
  zero skips.
- The Office browser run caught a calendar reset on room selection during
  lint cleanup. The final calendar state resets when its fetch inputs
  change, while selecting another room reuses the already fetched calendar.
  The retest passed at desktop and mobile widths, with 80 workstations,
  seven enclosed offices, three meeting rooms, and the existing assignment,
  recurrence, meeting and employee-profile workflows.
- The built frontend passed authenticated session isolation, notification
  navigation, settings and supplier refreshes, CSP, chart rendering and
  PDF/XLSX exports. The development authentication run also passed.
- The workflow YAML parsed locally. The lockfile installation, lint,
  compiler, suite, audit and image commands were exercised locally.
  Windows unit/browser runs used Node 24, and the Docker build and
  application steps used the reference Node 22 runtime. Hosted CI remains
  unverified.
- Final development and production Compose projects built and reached
  healthy state on separate synthetic databases and networks. The
  production check verified readiness, nonroot Node 22.23.5, Nginx 1.30.8
  and its CSP, internal
  database/API ports, loopback-only frontend, idempotent migration startup
  and persisted accounts and assignments after restart.
- Actual Docker browser and API workflows covered all-role navigation,
  account verification restrictions, inventory CRUD, stock requests
  and reservations, approval and rejection, returns, employee and settings
  changes, Office assignments and meetings, procurement receipt, and
  fresh PDF/XLSX downloads. The full automated suites also cover damaged
  equipment, missing-item procurement, ratings, notification privacy,
  rollback and transaction concurrency.

## Performance regression check

The saved Phase 4 and final Phase 5 frontend builds used the same synthetic
small dataset and backend in headless Chrome. Each role ran three cold and
three warm samples. API response lengths, normalized content, and SQL call
counts matched for all 11 small-fixture endpoints. Browser startup counts
remained 10 for Admin, nine for Inventory Manager, five for Collaborator and
six for Viewer. The per-page request census also matched across roles.

| Production JavaScript | Phase 4 | Phase 5 |
|---|---:|---:|
| Initial raw bytes | 288,949 | 304,063 |
| Initial gzip bytes | 91,450 | 96,210 |
| Total emitted raw bytes | 2,572,893 | 2,590,285 |
| Total emitted gzip bytes | 827,808 | 833,445 |

The dependency refresh adds 4,760 initial gzip bytes (+5.2%), leaving the
startup bundle roughly 86% below the eager Phase 3C build. The browser
observed one initial script, with charts, jsPDF and XLSX absent from
startup. Warm Inventory medians were 75–82 ms in Phase 4 and 72–83 ms in
Phase 5. Warm Office Map medians were 72–85 ms and 63–96 ms respectively.
The largest movement was the Manager Office Map sample (72 → 96 ms).
These three-sample local medians show variation across roles and do not
establish a sustained regression.

| Large endpoint | Phase 4 → Phase 5 SQL calls | Phase 5 median ms |
|---|---:|---:|
| Manager workspace employees | 3 → 3 | 29.32 |
| Manager workspace assignments | 4 → 4 | 196.15 |
| Admin meeting history | 7 → 7 | 147.90 |
| Admin analytics | 6 → 6 | 856.45 |
| Admin notification summary | 11 → 11 | 46.81 |

Matched Office Map mobile captures were byte-identical. On desktop,
109 of 1,584,000 pixels differed along six rows of workstation glyph
edges. Geometry, furniture, room identities and layout matched. The
stylesheets and Office geometry source were unchanged.

## Original audit assessment

Rows cover all 46 findings of the [original audit](REPOSITORY_AUDIT.md).
Evidence for changes before Phase 5 remains in the historical reviews.

| Finding | Status and evidence |
|---|---|
| ASSET-001 | Resolved. Phase 1 removed 25,892 bytes of starter artwork. |
| ASSET-002, ASSET-003 | Deferred. Public URLs and design references require owner confirmation before removal. |
| DEAD-001, DEAD-002, DEAD-003, DEAD-004 | Resolved. Phase 1 removed dead files, aliases, unused API factory and date helper. |
| DEAD-005, DEAD-006, DEAD-007 | Resolved. Phase 1 removed unused imports/injections and retired the obsolete assignment-list helpers. ORM schema remains intact. |
| DUP-001 | Resolved. Phase 3A unified session-aware HTTP handling. |
| DUP-002, DUP-003, DUP-004 | Partially resolved. Phase 3A shares organization metadata, identity resolution and notification construction; workflow-specific decisions remain local. |
| DUP-005 | Partially resolved. Shared controls are in use and feature-specific dialogs remain. |
| ARCH-001, ARCH-002, ARCH-003 | Partially resolved. Phase 3B split request routes and app data responsibilities, and extracted forms, reports and settings drafts. Large feature containers remain. |
| ARCH-004 | Partially resolved. Office modules have explicit responsibilities and ordered stylesheet layers. Some dense components remain. |
| ARCH-005 | Accepted operational risk. UTC inventory dates and Casablanca scheduling retain their existing meaning and boundary tests. |
| DEP-001, DEP-002, DEP-003 | Resolved. Phase 1 removed unused direct xlsx, Tailwind CLI and Autoprefixer, and declared Express and dotenv directly where consumed. |
| DEP-004 | Partially resolved. Compatible vulnerability updates applied; embedded spreadsheet and moderate TypeORM dependencies remain under review. |
| PERF-001 | Resolved for JavaScript. Phase 4 defers heavy chunks. Login images retain their existing fidelity. |
| PERF-002 | Partially resolved. Phase 4 defers supplier reads and scopes Office map requests. Required startup and feature reads remain. |
| PERF-003 | Resolved for measured employee and assignment reads. Workspace query counts remain bounded under matched fixtures. |
| PERF-004 | Resolved for N+1 query behavior. Full history remains available by contract. |
| PERF-005 | Partially resolved. Analytics uses targeted projections, but low-stock DTOs, inline images and full lists remain public contract fields. |
| PERF-006 | Partially resolved. Admin summary retrieval is bounded; reminder generation remains transactional on the existing endpoint. |
| DB-001, DB-002, DB-003 | Resolved in the repository by Phase 2B migration and transaction controls. Existing installations still require migration preflight. |
| DB-004 | Deferred. Phase 4 plan and write-cost evidence did not justify more indexes. |
| DB-005 | Requires production administrator action. Normalized account email and ambiguity handling are enforced; duplicate employee profiles still need verified ownership and a separately approved plan. |
| SEC-001 | Resolved for startup behavior. Historical seeded passwords require production administrator action. |
| SEC-002 | Resolved for configuration. JWT signing keys are explicit and validated. |
| SEC-003 | Partially resolved. HTTP controls are verified in isolated stacks. External TLS and the current token revocation model remain operational risks. |
| TEST-001 | Resolved. The frontend lint gate reports zero errors and warnings. |
| TEST-002 | Resolved for the identified integration gaps. PostgreSQL suites cover stock, procurement, identity, migration and rollback invariants. |
| TEST-003 | Resolved. Phase 1 retired three tests specific to the removed assignment-list filter. |
| TEST-004 | Partially resolved. Generated evidence is ignored. Browser acceptance still requires Chrome and a disposable database. |
| REPO-001 | Resolved. Root secret and local-output ignore rules are in place. |
| REPO-002 | Accepted operational risk. Existing tracked design and acceptance material remains for reference, subject to company retention policy. |
| REPO-003 | Resolved. README, architecture, authentication, release and recovery guides are linked. |
| REPO-004 | Partially resolved. Local and container runtime/quality gates are implemented. A hosted CI run still needs repository publication. |

| Repository metric | Original audit | Phase 5 |
|---|---:|---:|
| Frontend source entries including assets / source lines | 112 / 13,372 | 121 / 13,827 |
| Backend source entries / source lines | 79 / 7,273 | 104 / 7,922 |
| Backend / frontend tests | 72 / 20 | 169 / 35 |
| Frontend lint errors / warnings | 32 / 7 | 0 / 0 |

The largest current frontend pages are Purchases (798 lines), Requests
(773), Inventory (593), and Settings (533). The largest services are
Requests (489), Purchases (434), Reservations (330), and Missing Item
Requests (310). Line counts include physical TypeScript and CSS lines.

## Readiness verdicts

1. **Repository and source-code readiness.** Ready for independent final
   review. Builds, tests and lint pass. High and critical npm advisory
   counts are zero. Three backend moderate findings remain documented.
2. **Isolated deployment readiness.** Passed with synthetic fixtures,
   including final image builds, readiness, migration/restart verification,
   workflow smoke tests and a separate backup/restore rehearsal.
3. **Actual production deployment authorization.** Pending. A production
   administrator must approve the window, ingress and TLS, runtime image
   digests, deployed database and roles, tested recovery point, historical
   password review, and the employee identity remediation plan. Confirm
   hosted CI results for the approved revision before release.

## Git change summary

Phase 5 leaves 37 tracked files modified and six new files unstaged.
Changes cover frontend lifecycle and pagination, backend health and
startup diagnostics, two focused backend regression cases, package
metadata and lockfiles, runtime image and Compose configuration, benchmark
fixture reuse, a repository CI workflow, and developer and operations
documentation. The new files are `.nvmrc`, `.github/workflows/ci.yml`,
the backup rehearsal tool, two operational runbooks and this report.
Historical audit reports, application geometry, authorization policy,
transaction paths and migration files are untouched. Validation images,
raw timings, archives, logs and synthetic credentials remain ignored.
