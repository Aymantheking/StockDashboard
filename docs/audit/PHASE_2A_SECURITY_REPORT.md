# Phase 2A authentication and security report

Date: 2026-11-28. Branch: `AyDo-Task-22`.
Baseline/current HEAD: `a1b2b479965ddc95ccac08117933563b2e629547`.
The initial implementation working tree was clean. The Git snapshot below records the pre-commit implementation; a subsequent user-authorized final review approved committing Phase 2A.

## Executive summary

SEC-001 and SEC-002 are addressed in source. Ordinary startup no longer creates predictable users or rewrites existing user fields. A separate, explicit first-install Admin command refuses to modify any existing installation. JWT signing and verification share validated configuration with no fallback. The existing eight-hour lifetime and token payload remain unchanged.

The Phase 1 logout failure was reproduced before modification in an isolated browser/database. Header forwarded a React click event into a logout callback whose optional argument was treated as an error message. LoginPage then attempted to render that object, producing an uncaught React error and blank screen. Header now calls logout without the event; the root accepts only string messages. A mounted authenticated-session boundary discards user data, cancels requests and timers, and isolates late responses and unauthorized handlers from subsequent users. Login requests are also canceled on unmount.

No actual employee, inventory or account data was modified. All database validation used uniquely named disposable fixtures. No local environment secrets, schema, migrations, dependencies, authorization guards, business modules, styles, Office geometry or report generation were changed. Existing tests were retained unchanged.

## Finding resolution

| Finding | Root cause | Implementation | Validation | Status |
| --- | --- | --- | --- | --- |
| SEC-001 | UsersService startup created fixed-password privileged/demo accounts and rewrote user fields | Remove all automatic user initialization; explicit transactional first-install command with supplied configuration, bcrypt cost 10, advisory lock and empty-table guard | Real PostgreSQL concurrent/repeated initialization, missing configuration, account-field preservation, restart and deleted-Admin checks | Addressed; historical account passwords need operator review |
| SEC-002 | Signing/verification separately fell back to a known secret; Compose supplied a placeholder | Shared ConfigService settings; validate before DB startup; explicit strong secret; HS256 and eight-hour expiry | Missing/invalid configuration subprocess tests; real login, correct/wrong signature, expiration and algorithm tests | Addressed; operator configuration required before restart |
| Logout | Click event rendered as login error; retained feature state and unscoped asynchronous handlers risked cross-session effects | Event-safe callback; session unmount; shared cancellation/generation boundary for existing Fetch and Axios; scoped expiry timer; canceled login requests | Unit/transport tests and real browser reproduction, logout, user switching, stale requests, invalid/expired tokens | Fixed |

## Authentication and authorization review

Registration remains restricted to the existing Collaborator/pending-verification policy. Existing password hashes, bcrypt cost, login DTOs, JWT payload and server-side current-account/role checks remain unchanged. Anonymous/expired/incorrect-key tokens are rejected. Admin user access succeeds; Manager and Collaborator user administration remains forbidden even with forged role claims, while representative inventory access succeeds. Existing business suites cover the retained Office/workspace/meeting workflows. This is representative validation, not an exhaustive manual exercise of every permission combination.

No refresh tokens, server logout/revocation endpoint, transport consolidation or broader authentication redesign was introduced. There was no notification polling interval to remove; authenticated request activity stops with the session. The new expiry timer is disposed with it. React StrictMode effect replay is covered by tests.

## Security configuration and compatibility

See [secure setup and remediation](../auth/SECURE_AUTH_SETUP.md) for exact commands and upgrade instructions.

- `JWT_SECRET` is mandatory for API startup: at least 32 UTF-8 bytes, no outer whitespace, at least eight distinct characters, and no recognized placeholder. These checks reject obvious weak values; they cannot prove entropy. Generate 32 random bytes cryptographically and store the result in the deployment secret manager. No actual secret is supplied or rotated by this change.
- Signing and verification use HS256 and the existing eight-hour expiry. Existing tokens remain valid with an unchanged acceptable secret and current eligible account. An operator secret rotation invalidates all previously issued tokens and must be coordinated across instances.
- `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME`, and `BOOTSTRAP_ADMIN_PASSWORD` are required only for explicit `npm run admin:init` after building and provisioning a new empty users schema. Passwords require at least 16 characters and at most 72 UTF-8 bytes. Initialization never runs synchronization, migrations or application startup hooks, and never logs credentials/driver query parameters.
- If any users exist, initialization does nothing. It cannot recover, promote or overwrite an account. Concurrent command invocations serialize. First installation must be run administratively before opening registration to users.
- Existing accounts and password hashes remain valid. Source removal does not change previously seeded hashes. Authorized operators must verify affected legacy/demo account identities and rotate retained fixed credentials individually using the documented targeted maintenance procedure. No password reset or account deletion was performed.
- Legacy email-domain and missing managed-division rewrites no longer run at startup. Existing installations depending on these implicit mutations need explicit identity/reporting review under deferred DB-005. Other business startup initializers remain unchanged.
- Existing weak/fallback-secret installations must explicitly configure a strong secret before restarting. Actual `.env` files were not overwritten.
- Logout is client-side only. A copied JWT can remain usable for its original eight-hour lifetime unless the account becomes ineligible/deleted or the signing secret changes. Password change alone does not revoke it. Browser validation confirms this limitation.

## Validation results

| Check | Baseline | Final result |
| --- | --- | --- |
| Backend tests | 72 passing | 84 passing, zero failures/skips |
| Frontend tests | 17 passing | 26 passing, zero failures/skips |
| Total | 89 passing | 110 passing |
| Backend production build | Passing | Passing |
| Frontend production build | Passing | Passing; existing large-bundle warning remains |
| Backend unused locals/parameters | Passing | Passing with build tsconfig and noEmit |
| Frontend lint | 32 errors, 7 warnings | Same 32 errors, 7 warnings; nonzero exit is existing debt |
| Diff whitespace | Clean | `git diff --check` passing |
| Real browser smoke | Pre-existing logout blank screen | Passing with no runtime exceptions or unauthorized loop |
| Docker runtime/build | Unavailable previously | Still unavailable: Docker configuration access denied and engine pipe absent |

Commands run: `npm.cmd test --prefix backend`, `npm.cmd test --prefix frontend`, both `npm.cmd run build --prefix ...`, `node backend/node_modules/typescript/bin/tsc -p backend/tsconfig.build.json --noEmit --noUnusedLocals --noUnusedParameters`, `npm.cmd run lint --prefix frontend`, and `node tools/auth-security-check.cjs`.

New backend tests exercise actual Nest startup rejection before a DB connection, CLI configuration failures, real PostgreSQL initialization/restart preservation and HTTP authorization. New frontend tests exercise storage, cancellation, expiry, StrictMode replay, concurrent 401s, real Axios interceptors and the actual Header callback.

Browser validation used Chrome, a fresh temporary profile and disposable PostgreSQL database. It passed actual Admin login; Dashboard/notifications logout; Office logout; logout with a held API request; cleared storage; refresh/protected-content rejection; Manager and Collaborator login; previous-user data isolation; invalid/expired tokens; and subsequent login. Final review run recorded 71 canceled requests and no runtime exceptions. Existing Vite stream externalization warnings remain; these did not fail the browser checks. An early QA assertion expected Collaborator to land on Inventory; inspection confirmed the existing Dashboard landing behavior, and only the harness was corrected to navigate to Inventory.

Evidence is under `artifacts/auth-security/`: original blank screenshot and sanitized console/root-cause metadata, three corrected logout screenshots, Manager/Collaborator isolation screenshots, invalid-token screenshot and final verification JSON. Original evidence identifies baseline source blobs. No tracked Office screenshots were overwritten. Evidence contains synthetic fixture UI data, never actual application records or authentication credentials.

Dockerfiles and Compose were inspected: compiled command is included through the existing build, no new runtime packages are required, Compose now rejects unset/blank secrets, and backend validation rejects invalid nonempty secrets. Container builds/startup remain an outstanding environment-dependent check; no containers or volumes were reset.

## Modified and added files

| File | Purpose |
| --- | --- |
| `.env.example`, `backend/.env.example` | Blank mandatory secret and explicit bootstrap configuration documentation |
| `docker-compose.yml` | Require explicit JWT secret instead of placeholder |
| `backend/package.json` | Add explicit Admin initialization script; dependency declarations unchanged |
| `backend/src/app.module.ts` | Validate authentication environment before connection initialization |
| `backend/src/modules/auth/auth-configuration.ts` | Shared secret validation, algorithm and expiry |
| `backend/src/modules/auth/auth.module.ts` | Token issuance uses shared configuration |
| `backend/src/modules/auth/jwt.strategy.ts` | Verification uses shared configuration, retaining current account checks |
| `backend/src/modules/users/users.service.ts` | Remove automatic account seeds and account-field rewrites; retain CRUD |
| `backend/src/modules/users/admin-initialization.ts` | Explicit empty-install transactional Admin creation |
| `backend/src/commands/initialize-admin.ts` | Safe CLI using non-synchronizing DataSource |
| `frontend/src/app/StockDashboardApp.tsx` | Session-only root and disposable authenticated feature state |
| `frontend/src/app/layout/Header.tsx` | Prevent click event from becoming logout message |
| `frontend/src/features/auth/LoginPage.tsx` | Remove predictable input defaults; cancel stale login requests |
| `frontend/src/features/auth/authSession.ts` | Storage helpers and per-session Fetch/cancellation/expiry boundary |
| `frontend/src/services/api/client.ts` | Bind existing Axios stack to originating session |
| `backend/test/auth-security.test.cjs` | Configuration/startup/CLI regressions |
| `backend/test/auth-security.postgres.test.cjs` | Isolated real DB and HTTP regressions |
| `frontend/test/auth-session.test.mjs` | Storage/Fetch/session lifetime regressions |
| `frontend/test/auth-transports.test.mjs` | Actual Axios and Header regression coverage |
| `tools/auth-security-check.cjs` | Isolated browser smoke and evidence capture |
| `README.md`, `frontend/README.md`, `PROJECT_ARCHITECTURE.md` | Correct setup and authentication lifecycle descriptions |
| `docs/auth/SECURE_AUTH_SETUP.md` | First install, upgrade, remediation and operational limitations |
| `docs/audit/PHASE_2A_SECURITY_REPORT.md` | This report |
| `artifacts/auth-security/original-logout.json`, `original-logout.png` | Baseline failure metadata/screenshot |
| `artifacts/auth-security/after-dashboard-logout.png`, `after-office-logout.png`, `after-pending-logout.png` | Fixed logout screenshots |
| `artifacts/auth-security/manager-after-switch.png`, `collaborator-after-switch.png` | User-switch isolation evidence |
| `artifacts/auth-security/invalid-token-login.png`, `verification.json` | Invalid-token behavior and final smoke results |

Manifests/lockfiles retain identical dependencies; adding an npm script requires no lockfile dependency update. Original tests and tracked QA assets are unchanged. Actual `.env` files are excluded. Diff review found no credential values added to implementation/docs/evidence. Deliberately invalid secret test cases and cryptographically generated ephemeral fixture values are test-only, not production defaults. Historical audit documents are retained unchanged.

## Remaining risks and deferred work

Existing seeded credentials require authorized manual review/rotation; applying this patch alone does not remediate stored hashes. Stateless JWT lifetime/localStorage exposure remain. Container runtime validation is pending. DB-001 through DB-005, SEC-003 (deployment hardening/rate limiting), existing schema synchronization and non-auth initializers, lint debt, bundle size, query optimization and general duplication remain deferred. No Phase 2B work was performed.

## Git summary

At implementation handoff, no commit, staging, push, merge, history rewrite or repository reset had been performed. The status below preserves that pre-commit snapshot including this report. `git diff --stat` excludes untracked additions; the file inventory/status above includes them.

### git status --short

```text
 M .env.example
 M PROJECT_ARCHITECTURE.md
 M README.md
 M backend/.env.example
 M backend/package.json
 M backend/src/app.module.ts
 M backend/src/modules/auth/auth.module.ts
 M backend/src/modules/auth/jwt.strategy.ts
 M backend/src/modules/users/users.service.ts
 M docker-compose.yml
 M frontend/README.md
 M frontend/src/app/StockDashboardApp.tsx
 M frontend/src/app/layout/Header.tsx
 M frontend/src/features/auth/LoginPage.tsx
 M frontend/src/services/api/client.ts
?? artifacts/auth-security/
?? backend/src/commands/
?? backend/src/modules/auth/auth-configuration.ts
?? backend/src/modules/users/admin-initialization.ts
?? backend/test/auth-security.postgres.test.cjs
?? backend/test/auth-security.test.cjs
?? docs/audit/PHASE_2A_SECURITY_REPORT.md
?? docs/auth/
?? frontend/src/features/auth/authSession.ts
?? frontend/test/auth-session.test.mjs
?? frontend/test/auth-transports.test.mjs
?? tools/auth-security-check.cjs
```

### git diff --stat

```text
 .env.example                               |   8 +-
 PROJECT_ARCHITECTURE.md                    |  25 ++--
 README.md                                  |  21 +--
 backend/.env.example                       |   8 +-
 backend/package.json                       |   3 +-
 backend/src/app.module.ts                  |   3 +-
 backend/src/modules/auth/auth.module.ts    |   9 +-
 backend/src/modules/auth/jwt.strategy.ts   |   5 +-
 backend/src/modules/users/users.service.ts | 216 +----------------------------
 docker-compose.yml                         |   2 +-
 frontend/README.md                         |   6 +-
 frontend/src/app/StockDashboardApp.tsx     |  88 ++++--------
 frontend/src/app/layout/Header.tsx         |   2 +-
 frontend/src/features/auth/LoginPage.tsx   |  19 ++-
 frontend/src/services/api/client.ts        |  42 +++---
 15 files changed, 129 insertions(+), 328 deletions(-)
```

## Final security and regression review (2026-11-28)

Reviewed all tracked diffs and new source, tests, tooling, setup documentation and browser evidence against the baseline on AyDo-Task-22. Found and fixed one regression before committing: requests canceled by React StrictMode effect replay could leave a false inventory loading error after a successful load. Loaders now capture the session generation and suppress obsolete catch/finally state updates; the existing lifecycle regression test verifies checkpoints across replay, and browser checks now explicitly reject that stale inventory banner for both Manager and Collaborator. Refreshed screenshots show loaded scoped inventory without that banner. No original test was changed or removed.

Repeated frontend tests (26 passing), frontend production build and frontend lint after the fix. Backend tests (84 passing, including their production build) and unused-symbol checks passed during this review; no backend source changed afterward. All 110 tests pass with zero skips/failures. Lint remains 32 errors and 7 warnings; the root retains the same existing rule/severity diagnostics with shifted source locations, and other original linted files are unchanged. Browser smoke passed again using only its disposable DB/profile. No application records or existing credentials were changed.

Production source contains no test-account initialization path. First-install CLI is explicit, uses supplied credentials, refuses any populated users table and does not run schema initialization. Setup now explicitly requires keeping first-install registration inaccessible until provisioning completes. Central JWT settings and current-account authorization remain intact. No schema/entity/migration, original test, dependency lockfile, Office geometry/branding/export or tracked Office evidence file changed. Secret scans and evidence review found no actual credentials or signing secrets introduced; local environment files are ignored and untracked. Historical Git objects were not rewritten by this review.

Remaining limitations are unchanged: Docker runtime validation is unavailable; historically seeded passwords require authorized manual review and rotation where needed; client logout does not revoke issued JWTs (up to their original eight-hour lifetime); a valid explicit JWT_SECRET is required before application restart. No secret rotation, deployment, push, merge or Phase 2B work is authorized or performed. The reviewed Phase 2A paths are approved for the requested local commit.
