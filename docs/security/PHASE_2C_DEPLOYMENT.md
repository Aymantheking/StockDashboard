# Phase 2C deployment and identity operations

These are operator instructions for a later authorized deployment. No deployment,
application-database migration, credential rotation or identity repair was executed
during implementation or final review. The final review subsequently built both
images and validated isolated development/production Docker stacks on Node 22,
including Nginx/CSP and real browser exports. See the final review report for the
measured results. Host TLS termination and a real external proxy/client path still
require deployment-specific validation.

## Configuration

Development keeps `docker-compose.yml`, existing exposed ports and explicit
NODE_ENV=development. Never expose it as the production stack. Backend local
startup uses `backend/.env`; Compose inputs use the root environment. Keep actual
`.env`/`.env.production` files private and ignored. Templates contain no secrets.

Production uses standalone `compose.production.yml` with
`deployment.production.env.example` copied to a private `.env.production`. Use
`docker compose --env-file .env.production -f compose.production.yml` consistently;
do not merge the development port map. Validate configuration privately before
starting: resolved Compose output contains secrets and must not enter logs/reports.

Supply explicit DB host/user/database, a strong unique DB password (minimum 16
characters, no known default/placeholder prefix), and a cryptographically random
validated JWT_SECRET. Keep an existing valid signing secret to retain sessions.
Do not generate or rotate credentials automatically on upgrade. All API instances
must share the intended signing configuration. These checks do not prove entropy.
BACKEND_PORT and DB_PORT must be integers 1..65535. DB_SYNCHRONIZE stays false.

CORS_ORIGIN is a comma-separated exact origin allowlist: scheme, host and optional
port; no paths, trailing slash, wildcard or credentials. Production requires HTTPS
except explicit localhost/loopback HTTP. Example: https://inventory.example.invalid.
Development defaults allow http://localhost:5173 and http://localhost; add an actual
Vite alternate port/origin explicitly when needed. Bearer Authorization and
Content-Type plus existing GET/HEAD/POST/PUT/PATCH/DELETE/OPTIONS are supported.
No credentialed CORS is enabled. CORS controls browsers, not authentication.

TRUSTED_PROXY_CIDRS defaults blank (no forwarding trust). Specify only verified
proxy IPs/bounded CIDRs, never true, hop counts or /0. Production Compose trusts
only frontend 172.30.20.10/32 on its private web network. Check the subnet does not
conflict with the host network. Nginx overwrites incoming X-Forwarded-For with
its socket peer; arbitrary client headers cannot select a new rate-limit identity.
A host TLS edge in front of Nginx may therefore aggregate clients under the edge
IP. Before wider rollout, verify the real network path; configure Nginx real_ip
only for an exact authenticated/trusted edge address with sanitized forwarding,
or apply per-client abuse controls at that edge. Never trust public forwarding
headers wholesale. Test client attribution after any topology change.

| Variable | Proposed initial default | Unit/meaning |
|---|---:|---|
| AUTH_RATE_WINDOW_MS |900000| milliseconds (15 minutes), maximum 3600000 |
| AUTH_LOGIN_IP_LIMIT |300| attempts per clientIP/window |
| AUTH_LOGIN_ACCOUNT_LIMIT |20| attempts per clientIP + normalized account/window |
| AUTH_REGISTER_IP_LIMIT |60| attempts per clientIP/window |
| AUTH_REGISTER_ACCOUNT_LIMIT |5| attempts per clientIP + normalized account/window |
| AUTH_RATE_MAX_KEYS |10000| distinct keys per limiter, maximum 100000 |
| API_BODY_LIMIT_BYTES |5242880| bytes (5MiB), maximum 10 MiB |

These are tunable proposals, not an established organizational policy. Both
per-route counters apply; account keys are salted HMACs and never logged. IPv6
addresses use maintained library grouping. Responses are generic 429 with retry
headers; counters recover after the window. No permanent lockout or account-only
lock shared across all employees is added. Counters are in-memory per API process;
restarts clear them and replicas/distributed attacks multiply the effective limit.
There are four stores (IP and IP/account on each endpoint). Each store has a hard
AUTH_RATE_MAX_KEYS cap across both expiry maps; saturation returns temporary 429
for new keys without evicting active keys or bypassing protection. Expired keys
are reclaimed within two windows. Established keys continue counting. Capacity
saturation can deny new clients temporarily; monitor 429 and tune capacity/edge
controls deliberately.
Use one instance until approved shared enforcement exists; no Redis was added.
There is no password-recovery endpoint to protect.

## TLS, headers and containers

Production publishes only frontend HTTP on 127.0.0.1:8080. A trusted host/edge proxy
must terminate HTTPS with valid certificates. Postgres and backend have no host
ports. Configure HSTS at the TLS edge only after validating HTTPS; no HSTS is sent
for local HTTP. Enforce network restrictions at the host too.

Helmet protects JSON responses. Nginx owns the browser policy and hides duplicate
upstream policies. CSP permits existing inline styles, images/data/blob, self
scripts/fonts and existing PDF/XLSX workers/downloads; it forbids inline scripts,
objects and framing. CSP_CONNECT_SRC must be rendered by the official Nginx
entrypoint: production is 'self'; development image also permits the documented
localhost:3000 API. A custom external VITE_API_URL requires an exact approved
CSP connect origin. Never install nginx.conf literally without rendering its
variable. Vite development does not use the production HTML CSP.

The backend runs as node. The Nginx image retains its upstream root master and
unprivileged workers; a fully nonroot frontend conversion is not validated here.
Backend health checks use GET/api, and Postgres readiness gates backend startup.
No Docker execution or image-build compatibility is claimed from Node tests.

## Existing installation upgrade

1. Back up and restore to an isolated rehearsal DB; inventory current migration
   ledger, user/employee compatibility, roles and volume/project identity privately.
   Run `node tools/identity-compatibility-check.cjs` only with the intended connection;
   it performs an explicit read-only transaction and prints aggregate counts only.
   Exit2 means review required, not permission to repair. Unlinked profiles/accounts
   can be legitimate. Resolve conflicts only under separate authorization.
2. Stop old writers for the planned maintenance window. Preserve the exact Compose
   project name and existing volume mapping. A different project name creates a
   different empty volume; never use down-v or replace an existing volume. Inspect
   the intended mount before startup. Rehearse rollback from backup.
3. Separate the Postgres bootstrap/admin role from the runtime app role. Provision
   runtime grants and schema ownership/migration permissions deliberately on the
   rehearsal copy, then through authorized maintenance. POSTGRES_ADMIN_* controls
   initialization of a new volume only; changing it does not rotate existing DB
   roles. Do not point the app at an unprovisioned role or use the bootstrap
   superuser for routine access. No actual role/grant/password changes were made.
4. Review all pending Phase 2B migrations and the new
   UniqueNormalizedUserEmail1795100000000. Run the documented migration CLI once
   against the rehearsal copy, then the authorized target using one runner before
   scaling APIs. It locks users, rejects incompatible emails and creates the
   normalized unique index without data updates. Existing migration files remain
   unchanged. A conflicting index name fails safely. Do not use synchronization
   or migration revert to bypass safeguards. Check ledger and constraints privately.
5. API startup still runs pending migrations and non-auth initializers, including
   empty-table demo employees/stock/holds/suppliers and missing settings defaults.
   Only collaborator legacy-email rewriting is removed. Review empty-table behavior
   in rehearsal; ordinary startup is not read-only. Do not restart the real
   application merely to test this phase.
6. Configure exact origins/proxy path/TLS, body caps, strong existing secrets and
   rate limits. Verify backend nonroot filesystem access, Nginx template rendering,
   health checks, actual clientIP attribution and denied direct DB/API access.
7. After separately authorized rollout, smoke-test all roles, images/map/charts,
   procurement/stock/Office flows and PDF/XLSX. Monitor generic 429 and correlated
   request_failed IDs. Unexpected500 logs retain class/status/correlation only;
   reproduce with synthetic data privately for deeper diagnosis. Never enable
   broad SQL/body/token logging on live employee traffic.

## Identity conflicts and maintenance

The existing model uses verified User email to select a Collaborator candidate;
responsibleManagerId references User, whereas equipment, requests, ratings and
Office histories reference Collaborator IDs. IDs and histories remain stable.
The shared key trims exactly ECMAScript edge whitespace and folds ASCII A-Z.
SQL uses the identical character set/translation and explicit C collation, avoiding
locale-dependent Unicode aliases. Non-ASCII local-part characters are preserved
case-sensitively, not transliterated. The inspected installation has zero non-ASCII
user/employee emails; re-run compatibility checks for each target installation.
New/explicitly edited email values use this key; old rows are not
rewritten. Runtime guards serialize cooperating writers under the existing stock
lock. User uniqueness also has a new pending database index. Employee uniqueness
has no new index because two existing normalized duplicate groups were found.
Direct SQL/noncooperating writers can still violate employee uniqueness.

A separate authorized plan must privately identify conflicting records, confirm
ownership/department/reporting and inventory/Office histories, and agree which
independent identities need corrected email values. Back up, rehearse targeted
changes with row-count/old-value preconditions and stable IDs, then re-run the
read-only compatibility check. Do not merge/delete profiles or reassign history
automatically. Add employee uniqueness only through a separately reviewed forward
migration once compatible. Linked employee email edits fail 409 pending this
maintenance workflow; legitimate unlinked Admin-managed edits remain available.

Signup keeps existing Pending Collaborator and Admin approval workflow. Admin
must verify identity/email ownership and division/group claims before approval.
Matching an email, including a privileged employee email, grants no session or
role. Invitations/email verification/restricted division claims require a business
decision; no new workflow was assumed. Existing signup success/duplicate responses
remain distinguishable despite generic duplicate text and abuse protection.

Historical seeded passwords still need approved manual review/rotation. Logout
does not revoke existing eight-hour JWTs; password changes alone do not revoke
them. A valid JWT_SECRET must be configured before restart. No passwords/tokens
were rotated, no real data changed, and no revocation architecture was introduced.

## Validated container command precautions

Production's backend has a static proxy-network IP. While that service is running,
use `docker compose --env-file .env.production -f compose.production.yml exec -T`
with the documented temporary bootstrap environment to run explicit initialization
commands. A concurrent `run` container may collide with that static IP. Keep a new
installation inaccessible until initialization completes; never bootstrap existing
users. With backend stopped, a single one-off container can use that address.
Normal restarts do not run admin:init. After setting bootstrap variables privately
as described in the authentication runbook, the explicit running-container command is:

```powershell
docker compose --env-file .env.production -f compose.production.yml exec -T -e BOOTSTRAP_ADMIN_EMAIL -e BOOTSTRAP_ADMIN_NAME -e BOOTSTRAP_ADMIN_PASSWORD backend npm run admin:init
```

Remove the temporary bootstrap variables afterward. Do not print their values.

Both .dockerignore files exclude .env and all local .env.* variants while retaining
.env.example. They prevent local secret variants entering COPY/build layers.

The final dependency review pins TypeORM 0.3.31, patches compatible parser/brace
transitives and scopes a Multer 2.5.0 override to @nestjs/platform-express. NestJS
itself is unchanged. Three moderate glob/minimatch/TypeORM advisories remain on
configuration-owned startup/CLI glob paths; no HTTP-controlled glob input was found.
Do not use audit fix --force or a framework major upgrade as an incidental rollout.

The final review stopped only its disposable containers and retained their uniquely
named volumes; it did not delete any volume or alter the existing deployment.
