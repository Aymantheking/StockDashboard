# Authentication configuration and administrative initialization

Phase 2A preserves existing accounts, passwords, roles, employee IDs and the
eight-hour JWT lifetime. It removes startup account creation/rewriting and
predictable login-field defaults. No accounts or secrets are changed by applying
these source changes alone.

## Required JWT configuration before restart

Set `JWT_SECRET` explicitly in the backend environment or deployment secret
manager. There is no development or production fallback. Missing, short,
low-diversity or recognizable placeholder values cause a clear `JWT_SECRET`
startup error. The error never includes the supplied value. Signing and
verification both use the shared configuration, HS256 and an eight-hour expiry.

Generate at least 32 cryptographically random bytes. For example, in PowerShell,
capture the generated value directly into the process environment:

```powershell
$env:JWT_SECRET = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
```

Store that value securely and persist the same value for all API instances and
subsequent restarts. Do not paste it into source, documentation, frontend Vite
variables, screenshots or logs. Do not run the generation command on every normal
startup: doing so rotates the secret and signs out existing sessions. Local
`.env` files are not overwritten by this phase; update them securely yourself.
Environment templates intentionally leave the secret blank.

An existing installation with a sufficiently strong explicit secret should
retain it for a compatible upgrade. HS256 tokens issued with that unchanged
secret keep their original expiry; the backend continues loading current roles
and verification status from the database rather than trusting stale role claims.
An installation using a weak/fallback value must arrange an explicit operator
rotation before restart. Changing `JWT_SECRET` invalidates all previous tokens;
coordinate the change across instances and ask users to log in again. It does not
reset their passwords or alter employee assignments. Secret quality cannot be
proven from length alone: use the cryptographic generator or a trusted secret
manager, not a human-selected long phrase.

## First-time installation: explicit Admin command

Ordinary API startup never creates default/test users or resets account fields,
regardless of NODE_ENV. Test accounts are created only by isolated regression/QA
fixtures. There is no environment switch that silently enables production test
account creation.

Keep a new installation inaccessible to end users until first-Admin initialization
has completed; public registration must not race initial provisioning.

For a new installation, first provision its database schema using the existing
[migration-first procedure](../database/PHASE_2B_MIGRATIONS.md) against a new empty
database. Phase 2B provides legacy table initialization and workspace repair;
synchronization defaults off and is disabled in production. Other non-auth startup
initialization remains. Do not point development at valuable data. The Admin
command below requires the `users` table to exist and never runs migrations,
schema synchronization or other application startup hooks.

Build the backend, supply the intended DB connection variables, and collect
bootstrap configuration into a temporary administrative process environment:

```powershell
npm.cmd run build --prefix backend
$env:BOOTSTRAP_ADMIN_EMAIL = Read-Host 'First administrator email'
$env:BOOTSTRAP_ADMIN_NAME = Read-Host 'First administrator display name'
$env:BOOTSTRAP_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Initial password' -AsSecureString)).Password
npm.cmd run admin:init --prefix backend
Remove-Item Env:BOOTSTRAP_ADMIN_PASSWORD, Env:BOOTSTRAP_ADMIN_EMAIL, Env:BOOTSTRAP_ADMIN_NAME
```

Use a unique randomly generated password held in a password manager: at least
16 characters and no more than 72 UTF-8 bytes, respecting bcrypt's input limit.
Do not pass a password as a command-line argument or commit bootstrap settings.
Avoid recording the administrative terminal/environment. The CLI reports only
success/no changes or a generic failure; database errors/parameters are not
logged. Restore secure handling of the operator environment when finished.

The command locks initialization transactionally, checks the users table is
empty, hashes the supplied password with the existing bcrypt cost (10), and
creates a verified Admin in the Admin division/Group 1. If *any* users already
exist it makes no changes, including when the specified email already exists or
an Admin was previously deleted. Repeating the command cannot overwrite a
password. Restarting the application never recreates that Admin. Initialization
configuration must be complete even for a repeated explicit command; ordinary
startup does not require bootstrap variables.

This is first-install initialization, not account recovery or password rotation.
It does not create or link a collaborator/employee profile. Continue using the
existing employee management/reporting workflow for legitimate profile links.

## Docker

The existing backend image includes the compiled command and existing runtime
dependencies. Compose now requires an explicit `JWT_SECRET` rather than injecting
a placeholder. A blank/unset value fails Compose interpolation; an invalid
nonempty value fails backend configuration validation. Backend startup performs
the same validation outside Docker. Frontend containers never receive the secret.

With a provisioned *new* database and bootstrap variables set in the operator's
environment, an explicit container command is:

```powershell
docker compose run --rm --no-deps -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_NAME -e BOOTSTRAP_ADMIN_PASSWORD backend npm run admin:init
```

This uses the backend service's DB connection. Confirm the intended installation
before running it. Remove bootstrap variables afterward. Normal service startup
does not receive/use them. Do not delete volumes, automatically rotate secrets,
or run this command against existing users as an upgrade step. Docker daemon
validation is environment-dependent; local Node checks do not establish Linux
container runtime compatibility. Phase 2C supplies separate production Compose,
CORS, proxy trust and rate limits; TLS must terminate at a trusted edge. Read the
[Phase 2C deployment runbook](../security/PHASE_2C_DEPLOYMENT.md) before deployment.
Phase 2B disables production schema synchronization.

## Existing installation upgrade and previously seeded accounts

1. Back up the installation and review accounts through the existing authorized
   administration workflow. Preserve IDs, verification, roles/divisions/groups,
   reporting links and existing password hashes during deployment.
2. Set/verify a strong explicit JWT secret before restart. Keep a valid existing
   secret if retaining active sessions is intended; otherwise schedule rotation
   and re-login. No local secrets are automatically rewritten.
3. Do not run `admin:init` on an established installation. UsersService no longer
   rewrites legacy user email domains or missing managed-division assignments at
   startup. If an old installation still depends on those compatibility rewrites,
   review its identity/reporting consistency separately under DB-005 instead of
   silently editing accounts during restart. Non-auth business initializers remain
   unchanged and should be reviewed before any existing-database startup.
4. Arrange manual rotation for accounts that actually retained the historical
   fixed credentials: legacy default Admin/Manager/Collaborator accounts and the
   former demonstration Admin, division Managers/Collaborators and Viewer. Do
   not assume every matching name/email is unused or safe to disable. No old
   password values are reproduced here, and source removal does not remediate
   hashes already stored for those accounts.
5. There is no new self-service password reset endpoint in this phase. For each
   verified affected account, an authorized administrator/DB operator must approve
   a targeted maintenance reset: verify the user's identity and exact account ID;
   generate a unique replacement through a trusted password manager; compute a
   bcrypt cost-10 hash in a trusted offline process without logging inputs; apply
   a parameterized single-account update of `passwordHash` in a transaction,
   checking that exactly one intended row matched (preferably with an old-hash
   precondition); commit only after that check. Preserve every other field and
   employee relationship. Deliver the new credential through an approved private
   channel and verify login. Do not use broad SQL updates, log plaintext or run
   an unreviewed reset script. No such reset is executed by this implementation.
6. Retain a verified legitimate Admin session during a planned maintenance window
   until access is confirmed. If no legitimate Admin remains, use a separately
   approved account-recovery procedure; first-install initialization deliberately
   refuses to promote/overwrite an existing user. Password changes alone do not
   revoke existing JWTs: plan signing-secret rotation when revocation is needed.

## Client logout and token lifetime

Logout clears the existing localStorage credential/user keys, ends the mounted
authenticated session, aborts its Fetch/Axios work and clears the expiry timer.
User-scoped component data is discarded on unmount. Late responses and old 401s
cannot apply to a subsequent session; multiple simultaneous unauthorized
responses end a session once. Expired-token detection is a client UX mechanism;
the backend signature/expiry/current-account checks remain authoritative.

The server is stateless: **logout does not revoke an issued JWT**. A copied token
can remain valid for the remainder of its original eight-hour lifetime unless
the account is deleted/unverified or the signing secret is rotated. Password
reset alone does not revoke it. No refresh-token system, server logout endpoint,
token denylist or general transport consolidation was added.

## Isolated validation

```powershell
npm.cmd test --prefix backend
npm.cmd test --prefix frontend
npm.cmd run build --prefix backend
npm.cmd run build --prefix frontend
node tools/auth-security-check.cjs
```

The browser tool needs local Chrome, Node 24 and PostgreSQL CREATEDB permission.
It uses a uniquely named disposable database and fresh profile, never an actual
employee/inventory fixture. Evidence is in `artifacts/auth-security`, separate
from tracked Office QA screenshots. The original failure evidence was captured
before the fix. See the Phase 2A report for measured results and limitations.

## Phase 2C identity and registration review

Account and employee matching trims ECMAScript edge whitespace and ignores ASCII email case.
Non-ASCII local-part characters remain distinct with their case preserved.
Existing stored emails are not rewritten. Ambiguous employee matches fail closed;
linked employee email changes require an authorized maintenance procedure.
Public signup still creates a Pending Collaborator with no session, regardless of
role/management/approval fields supplied by the applicant. Division and group are
untrusted claims until the existing Admin verification step. Before approving,
verify the person's identity, email ownership, department/group and any existing
employee match through an approved private channel. An email match alone proves
no ownership. No email verification, invitation or new approval model is introduced.
The existing signup response distinguishes accepted from duplicate submissions;
rate limiting bounds abuse but is not complete account-enumeration prevention.
Existing JWT lifetime, password review and logout limitations above still apply.
