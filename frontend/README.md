# Scalian StockDashboard frontend

React and TypeScript UI for Inventory and Office Management, built with Vite.
Styling uses Tailwind CSS through `@tailwindcss/postcss`, shared Scalian CSS
variables and existing shared controls. Charts use Recharts; PDF reports use
jsPDF/jspdf-autotable and formatted XLSX exports use `xlsx-js-style`.

## Commands

From the repository root:

```powershell
npm.cmd ci --prefix frontend
npm.cmd run dev --prefix frontend
npm.cmd test --prefix frontend
npm.cmd run build --prefix frontend
npm.cmd run lint --prefix frontend
npm.cmd run preview --prefix frontend
```

Build runs `tsc -b` and Vite. Preview serves the built UI without starting the
NestJS API. Tests use Node's test runner and Vite server rendering. Existing lint
failures are documented in the audit/cleanup report; no rules are disabled.

## Configuration and organization

Copy `.env.example` to `.env` and configure `VITE_API_URL`, including `/api`.
This browser-facing URL is baked into builds; Docker accepts it as a build
argument. Keep real environment files local.

- `src/main.tsx` and `src/app/`: boot, session/data orchestration, navigation/layout.
- `src/features/`: authentication, dashboard, inventory, collaborators,
  requests/reservations, purchases, suppliers, analytics, settings, notifications
  and Office Management.
- `src/services/api/`: active Axios services and interceptor setup.
- `src/shared/api/`: endpoint constants and shared `ApiFetch` type.
- `src/shared/components`, `hooks`, `types`, `utils`: reusable controls,
  filtering/selection/pagination, domain types, date/permission/report helpers.
- `src/assets/`: active login/header/PDF branding; `public/favicon.svg` is linked
  by HTML. Other public images are retained for possible external consumers.

Axios services and authenticated Fetch remain separate, with a shared per-session
cancellation/expiry boundary. Logout clears credentials and unmounts user-scoped
data; it does not revoke issued server tokens. Backend
guards enforce access independently of frontend role visibility. Office retains
the map, assignments, hybrid schedules, workspace requests, meeting calendars
and employee Workspace & Equipment integration.

Purchase and return reports provide PDF/XLSX; analytics provides PDF. No separate
inventory or analytics XLSX action has been added. Active logos, formatting,
styles and filenames are preserved.

See the [root runbook](../README.md), [architecture](../PROJECT_ARCHITECTURE.md)
and [Office design](../docs/office/SCALIAN_OFFICE_DESIGN.md).

See [authentication setup and token lifetime](../docs/auth/SECURE_AUTH_SETUP.md).
