# Scalian Inventory and Office Management System

StockDashboard combines a React/TypeScript frontend, a NestJS/TypeORM API and
PostgreSQL. Docker Compose supplies PostgreSQL, the API and an Nginx-served SPA
with an API proxy.

## Features

- Inventory CRUD, images/descriptions, stock quantities, categories and locations.
- Shared and division-owned inventory with backend-enforced access restrictions.
- Collaborators, divisions/groups, ratings and employee equipment profiles.
- Requests, reservations, borrowing, returns and damage reporting.
- Missing-item requests, procurement, suppliers and stock receiving.
- Notifications, operational/financial analytics and workflow-specific reports.
  Purchase/return reports provide PDF/XLSX; analytics provides PDF. No separate
  inventory or analytics XLSX action is implemented.
- Office Map: 80 workstations, seven private offices and three meeting rooms.
- Workspace assignments, full on-site and alternating-week hybrid schedules,
  change requests and assignment history.
- Meeting-room requests/approvals, maintenance blocks and audit history.
  Half-hour bookings stay within 06:00-20:00 Africa/Casablanca and any narrower
  configured room hours.

Roles are Admin, Inventory Manager, Collaborator and Viewer. Inventory uses
division ownership; Office also uses explicit employee reporting relationships.
Frontend visibility does not replace backend authorization.

## Local development

Use Node **22.23.5** with npm **10.9.9** and a disposable PostgreSQL
database. `.nvmrc`, the package engine ranges, GitHub Actions and the Node
Docker build stages use the Node 22 line. Use PostgreSQL 16 for Compose
parity and a Compose v2 client. The Windows examples below use `npm.cmd`
and `Copy-Item`. On Linux use `npm` and `cp` with the same paths.

```powershell
npm.cmd ci --prefix backend
npm.cmd ci --prefix frontend
Copy-Item backend/.env.example backend/.env
Copy-Item frontend/.env.example frontend/.env
```

Configure the copied environment files before starting services. JWT_SECRET is
required and has no fallback; follow [secure authentication setup](docs/auth/SECURE_AUTH_SETUP.md)
for secret generation and explicit first-Admin initialization. In separate terminals:

```powershell
npm.cmd run start:dev --prefix backend
npm.cmd run dev --prefix frontend
```

The frontend normally runs at `http://localhost:5173`; Vite prints its actual
URL. The API uses the configured backend port and `/api` prefix. LDAP/SSO,
automatic collaborator synchronization and Software Center integration remain
proposed integrations, not completed features.

## Environment configuration

| Variable | Purpose |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` | PostgreSQL connection; use disposable data for local development/tests. |
| `BACKEND_PORT` | API listening port. |
| `CORS_ORIGIN` | Comma-separated permitted browser origins. |
| `JWT_SECRET` | Independently supplied signing secret; never deploy a template placeholder. |
| `DB_SYNCHRONIZE` | Defaults false; explicit disposable development opt-in only; disabled in production. |
| `VITE_API_URL` | Browser API base URL including `/api`, supplied when Vite builds the frontend. |

Root `.env.example` describes Compose inputs. Backend/frontend templates configure
their locally started processes. Never commit real environment files or secrets.
`VITE_API_URL` must be reachable by the user's browser; same-origin `/api` can use
the supplied Nginx proxy. Example values are not production configuration.

Startup runs migrations; schema synchronization defaults off and is disabled in
production. See [database initialization and upgrade](docs/database/PHASE_2B_MIGRATIONS.md)
before restarting an existing installation. Startup performs non-auth
compatibility initialization. It no longer creates or rewrites user accounts.
The first Admin is provisioned through an explicit command; existing credentials
and roles are preserved. Review the authentication upgrade/runbook before restart,
especially if an installation used a weak or fallback signing secret. Previously
seeded passwords require an authorized manual review/rotation, not automatic reset.
Do not point development at valuable data. Phase 2B addresses workspace schema
and stock transaction integrity. Phase 2C adds identity guards and deployment
security; collaborator uniqueness is blocked by existing duplicate identities.
DB-004 remains deferred. Preserve migrations and data.
See [Phase 2C deployment and identity runbook](docs/security/PHASE_2C_DEPLOYMENT.md)
before production startup. Use the separate `compose.production.yml` for production;
`docker-compose.yml` retains development ports and defaults.

## Validation and builds

```powershell
npm.cmd test --prefix backend
npm.cmd test --prefix frontend
npm.cmd run build --prefix backend
npm.cmd run build --prefix frontend
npm.cmd run lint --prefix frontend
```

Backend tests build first and create uniquely named disposable PostgreSQL
databases; the configured role needs CREATEDB permission. Destructive fixtures
do not run against the application database. Frontend tests use Node's test
runner and Vite server rendering; its build includes TypeScript checks. Backend
has no lint script.

Optional `tools/office-ui-check.cjs` requires local Chrome and PostgreSQL CREATEDB
access. It writes generated evidence under ignored `artifacts/generated`.

[GitHub Actions quality gates](.github/workflows/ci.yml) use clean lockfile
installs, test PostgreSQL, both production builds, lint, TypeScript unused
checks and isolated dependency-audit jobs. High and critical advisories fail
the audit jobs. The workflow has read-only repository permissions and no
deployment job. A local command run and a GitHub Actions run are separate
release evidence.

## Docker Compose

Review environment configuration, backups and the deferred security/database
findings before deployment. Build images without replacing running containers:

See the [controlled release checklist](docs/security/PRODUCTION_RELEASE.md)
and the [backup and recovery guide](docs/database/BACKUP_AND_RECOVERY.md)
for prerequisites, health checks, restore rehearsal and rollback.

```powershell
docker compose build
```

Services are `postgres`, `backend` and `frontend`. PostgreSQL uses the named
`postgres_data` volume. Nginx serves the SPA and proxies `/api/` to the backend.
Compose startup runs migrations and can initialize/change the database. Schema
synchronization defaults off and is disabled in production. Do not delete volumes or execute application-database
migrations as cleanup. TLS and ingress controls require deployment configuration.

## Documentation

- [Architecture](PROJECT_ARCHITECTURE.md)
- [Frontend development](frontend/README.md)
- [Division access policy](backend/DIVISION_ACCESS.md)
- [Office design](docs/office/SCALIAN_OFFICE_DESIGN.md)
- [Repository audit](docs/audit/REPOSITORY_AUDIT.md)
- [Phase 1 cleanup report](docs/audit/PHASE_1_CLEANUP_REPORT.md)
- [Secure authentication setup](docs/auth/SECURE_AUTH_SETUP.md)
- [Phase 2A security report](docs/audit/PHASE_2A_SECURITY_REPORT.md)
- [Phase 2B data integrity report](docs/audit/PHASE_2B_DATA_INTEGRITY_REPORT.md)
- [Database initialization and upgrade](docs/database/PHASE_2B_MIGRATIONS.md)

Historical branding and integration plans remain references; their presence
does not mean every proposed integration is implemented.
