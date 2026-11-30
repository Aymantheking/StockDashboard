# Scalian Inventory and Office Management Architecture

## 1. Project Overview

StockDashboard is an internal inventory management application . It tracks stock availability, reservations, borrowing, returns, damaged
items, missing-item requests, suppliers, procurement, notifications, and
operational and financial analytics.

The application supports four roles:

- **Admin**: system administration, user verification, inventory control,
  procurement approval and execution, reporting, and settings.
- **Inventory Manager**: operational stock visibility, request processing,
  reservations, returns, and purchase requests.
- **Collaborator**: inventory browsing, part requests, missing-item requests,
  and return declarations.
- **Viewer**: read-only access to the permitted dashboard, inventory,
  reservation, and analytics views.

The principal workflows are authentication and verification, inventory
tracking, part requests, reservations and borrowing, returns, missing-item
requests, purchases, notifications, analytics, and report generation.

## 2. Technology Stack

### Frontend

- React 19
- TypeScript
- Vite
- Tailwind CSS utility classes
- Lucide React icons
- Recharts for charts
- jsPDF and jspdf-autotable for PDF reports
- `xlsx-js-style` for formatted XLSX exports

### Backend

- NestJS
- TypeScript
- TypeORM
- PostgreSQL
- JWT authentication with an eight-hour token lifetime
- bcryptjs password hashing
- Explicit service/DTO validation; class-validator/class-transformer are not installed

## 3. High-Level Architecture

The React frontend calls the NestJS REST API. NestJS authenticates requests,
applies role guards, runs business rules, persists data through TypeORM, and
creates notifications when workflow events occur. PostgreSQL is the persistent
system of record.

```text
User Browser
    |
    v
React Frontend
    |
    v
REST API (JSON over HTTP)
    |
    v
NestJS Backend
    |
    v
TypeORM
    |
    v
PostgreSQL Database
```

## 4. Frontend Architecture

The frontend is organized around three top-level areas:

```text
frontend/src/
  app/
    App.tsx
    StockDashboardApp.tsx
    routes.tsx
    layout/
  shared/
    api/
    components/
    hooks/
    types/
    utils/
  features/
    auth/
    dashboard/
    inventory/
    requests/
    reservations/
    purchases/
    collaborators/
    suppliers/
    analytics/
    settings/
    notifications/
    office/
```

### `app/`

`app/App.tsx` is the small application entry component. `routes.tsx` owns the
role-aware page list. `layout/` contains the fixed header, collapsible sidebar,
and application shell. `StockDashboardApp.tsx` owns the authenticated session,
role-gated startup, page composition and cross-feature refresh coordination.
It also owns the shared request and analytics snapshots. Session-scoped hooks
own navigation and notification highlighting (`useAppNavigation`), notification
data and commands (`useNotificationSummary`), parts, reservations and employee
data (`useStockData`), purchases and suppliers (`useProcurementData`), and
server settings and users (`useSettingsData`). Each hook is mounted inside the
authenticated application instance and uses its existing session transport.

### `shared/`

- `api/`: endpoint constants and the shared `ApiFetch` type. `VITE_API_URL`
  overrides the browser API base. Active Axios services live in `services/api/`;
  other workflows use the root authenticated Fetch wrapper.
- `components/`: reusable controls including modal shells, confirmations,
  pagination, icon buttons, table text truncation, selection cells, bulk action
  bars, priority badges, status badges, filters, and report download choices.
- `hooks/`: pagination, filter evaluation, and current-page table selection.
- `types/`: cross-feature organization types such as divisions and groups.
- `utils/`: date formatting, currency formatting, permissions, logo/chart
  capture, and PDF footer helpers.

### `features/`

- `auth`: login/signup UI, auth endpoint helper, and authenticated-user types.
- `dashboard`: statistic cards and dashboard analytics presentation.
- `inventory`: part listing, filters, stock controls and mutation coordination
  in `InventoryPage`. Feature dialogs own edit, detail, purchase and request
  form state. `inventoryWorkflow.ts` holds inventory defaults, status and error
  interpretation.
- `requests`: the manager queue (`RequestsPage`) and personal queue
  (`MyRequestsPage`) own their filters and workflow commands. Feature dialogs
  own missing-item, decisions, detail and return input. `requestWorkflow.ts`
  contains shared request selectors and action labels.
- `reservations`: reservation/borrowing orchestration and its edit dialog.
  It uses the request feature's return and detail dialogs where the
  interaction is equivalent.
- `purchases`: procurement filters, decisions and receipt orchestration in
  `PurchasesPage`, supplier and price inputs in `PurchaseModal`, and list export
  formatting in `exportPurchaseList.ts`.
- `collaborators`: collaborator administration and Office profile integration,
  with distinct employee edit and rating history dialogs.
- `suppliers`: supplier CRUD and supplier selection for purchases.
- `analytics`: charts and tables in `AnalyticsPage`; PDF preparation and
  download in `downloadAnalyticsPdf.ts`.
- `settings`: manager assignments and user verification in `SettingsPage`;
  configuration drafts and saves in `useSettingsDraft`; category and location
  editors in `SettingsListSection`. Saved state is reloaded from the server.
- `notifications`: notification types and dropdown UI composed by the root.
- `office`: interactive map, assignments, full on-site/hybrid schedules,
  workspace requests, meeting-room reservations and employee profile integration.

Inventory date limits use a UTC calendar day. Request records retain
calendar-only contract dates and timestamp presentation uses browser-local
formatting. Office resolves the business day in Africa/Casablanca and performs
date-only recurrence arithmetic separately from meeting times.

Important reusable components include:

- `Modal`: accessible common modal shell.
- `ConfirmModal`: destructive or workflow confirmation with optional comment.
- `Pagination`: current-page navigation and result range.
- `StatusBadge`: compact status display.
- `PriorityBadge`: icon and color representation of purchase criticality.
- `IconButton`: consistent labeled action button.
- `BulkActionBar`: selected-row count and bulk actions.
- `TableTextCell`: ellipsis plus full-text tooltip.
- `DownloadChoiceModal`: PDF/XLSX report selection.

## 5. Backend Architecture

The backend follows NestJS modules. Controllers define HTTP contracts, services
contain business rules, and TypeORM repositories persist entities.

### AuthModule

Responsible for registration, login, profile authentication, password hashing,
and JWT creation.

- `POST /auth/register`
- `POST /auth/login`
- `GET /auth/profile`
- Entity: `User`

### UsersModule

Lists users, assigns roles/divisions, and handles account verification.

- `GET /users`
- `PUT /users/:id/assignment`
- `PUT /users/:id/verify`
- `PUT /users/:id/reject`
- Entity: `User`

### PartsModule

Owns inventory parts and enforces inventory modification permissions.

- `GET /parts`, `GET /parts/:id`
- `POST /parts`
- `PUT /parts/:id`
- `DELETE /parts/:id`
- Entity: `Part`

### RequestsModule

Owns collaborator part requests, approval/rejection, return declarations, return
confirmation, and damage processing.

- `GET /requests`, `GET /requests/my`, `POST /requests`
- `PUT /requests/:id/approve`, `/reject`
- `PUT /requests/:id/declare-return`, `/confirm-return`
- Legacy operational actions: `/return`, `/mark-damaged`
- Entities: `PartRequest`, `Part`, `Collaborator`, `RatingHistory`

### MissingItemRequestsModule

Handles requests for unavailable or unknown items.

- `GET /missing-item-requests`, `GET /missing-item-requests/my`
- `POST /missing-item-requests`
- `PUT /missing-item-requests/:id/approve`
- `PUT /missing-item-requests/:id/reject`
- Entity: `MissingItemRequest`

### ReservationsModule

Provides direct reservation CRUD and stock transitions.

- `GET /reservations`, `GET /reservations/:id`
- `POST /reservations`, `PUT /reservations/:id`
- `PUT /reservations/:id/mark-borrowed`, `/return`
- `DELETE /reservations/:id`
- Entity: `Reservation`

### PurchasesModule

Owns purchase requests, approval and procurement transitions, receive
validation, inventory updates, cancellation, deletion, and reminders.

- `GET /purchases`, `GET /purchases/:id`
- `POST /purchases`, `PUT /purchases/:id`
- `PUT /purchases/:id/approve`, `/order`, `/in-transit`, `/receive`, `/cancel`
- `DELETE /purchases/:id`
- Entities: `Purchase`, `Part`, `User`

### CollaboratorsModule

Owns collaborator records, division/group details, ratings, and rating history.

- CRUD under `/collaborators`
- `GET /collaborators/:id/rating-history`
- `PUT /collaborators/:id/rating`
- Entities: `Collaborator`, `RatingHistory`

### SuppliersModule

Owns supplier contact and status data through CRUD endpoints under `/suppliers`.

- Entity: `Supplier`

### AnalyticsModule

Provides `GET /analytics/summary`, including inventory, request, collaborator,
division/group, and purchase financial analytics.

- Entities read: `Part`, `Collaborator`, `PartRequest`, `Purchase`

### SettingsModule

Provides application settings and the configurable low-stock threshold.

- `GET /settings`
- `PUT /settings/low-stock-threshold`
- Entity: `AppSetting`

### NotificationsModule

Stores workflow notifications, returns the current user's summary, and handles
read/delete operations.

- `GET /notifications`, `GET /notifications/summary`
- `PUT /notifications/:id/read`, `PUT /notifications/read-all`
- `DELETE /notifications/:id`, `DELETE /notifications/clear-read`
- Entities: `Notification`, `NotificationSeen`

## 6. Database Design

### User

Important fields: `id`, `name`, `email`, `passwordHash`, `role`, `division`,
`group`, `managedDivision`, `emailVerificationStatus`,
`verificationComment`, `createdAt`, and `updatedAt`.

### Collaborator

Important fields: `id`, `name`, `email`, `division`, `group`, `role`, and
`rating`. A collaborator has many reservations and rating-history records.

### Part

Important fields: `id`, `name`, `category`, `manufacturer`, `reference`,
`totalQuantity`, `availableQuantity`, `reservedQuantity`, `borrowedQuantity`,
`damagedQuantity`, `location`, `description`, `stockAllocationNote`, and
`status`.

### PartRequest

Important fields: collaborator and part foreign keys, quantity, request type,
reason, start/usage/due/return dates, status, manager comment, declaration and
confirmation timestamps, good quantity, damaged quantity, and return comments.
It has many-to-one relationships to `Collaborator` and `Part`.

### MissingItemRequest

Important fields: collaborator, optional source part, item name, category,
manufacturer, reference, quantity, reason, needed date, status, and manager
comment.

### Purchase

Important fields: item identity, quantity, reason, priority, status,
`requestedById`, optional `sourcePartId`, division, supplier and contact, unit
and total prices, expected and received dates, admin comment,
`lastReminderAt`, `createdAt`, and `updatedAt`.

A purchase may reference an existing inventory part. If it does not, receiving
the purchase creates or resolves the corresponding inventory item.

### Supplier

Important fields: name, contact person, email, phone, website, country, notes,
status, and timestamps.

### AppSetting

Stores key/value application settings, currently including the low-stock
threshold.

### Notification

Important fields: recipient user, title, message, type, target page/section/id,
read state, actionable state, and timestamps.

### NotificationSeen

Stores `userId`, a unique `notificationKey`, and `createdAt`. This legacy entity
remains registered; current notification code does not query its repository.
Pending purchase reminders use `lastReminderAt` on purchases.

### RatingHistory

Stores collaborator, previous rating, new rating, reason, actor, and timestamp.

### Relationships

- Users and collaborators belong to a division/group; managers may be assigned
  a managed division.
- Part requests link one collaborator to one part.
- Reservations link one collaborator to one part.
- Purchases identify their requesting user and may link to an existing part.
- Notifications identify one recipient user and a navigable workflow target.

## 7. Role-Based Access Control

- **Admin**: full user verification and assignment, inventory CRUD, request and
  return decisions, supplier CRUD, purchase approval/procurement/receipt,
  settings, deletion, analytics, and reports.
- **Inventory Manager**: inventory visibility, purchase-request creation,
  collaborator and supplier visibility, request handling for managed work,
  reservations and returns. Managers can manage inventory owned by their managed
  division under the service policy, but cannot modify shared/other-division
  inventory or approve/order purchases.
- **Collaborator**: inventory visibility, part and missing-item requests, own
  request history, and return declarations.
- **Viewer**: read-only access to explicitly exposed pages.

The frontend hides forbidden controls for usability. Backend JWT and role guards,
plus service-level ownership/status checks, remain the security authority.

## 8. Main Business Workflows

### 8.1 Inventory Stock Tracking

Each part tracks:

- `totalQuantity`
- `availableQuantity`
- `reservedQuantity`
- `borrowedQuantity`
- `damagedQuantity`

The stock invariant is:

```text
totalQuantity =
  availableQuantity +
  reservedQuantity +
  borrowedQuantity +
  damagedQuantity
```

Workflow services transfer quantities between buckets instead of directly
overwriting total stock.

### 8.2 Part Request Workflow

```text
Pending -> Approved | Rejected
```

For an approved reservation request, stock moves to `Reserved`. For an approved
borrow request, stock moves to `Borrowed`. Approval validates available stock.

### 8.3 Return Workflow

The collaborator declares a return:

```text
Borrowed/Reserved -> Return Pending
```

The manager/admin confirms quantities:

```text
Return Pending -> Returned | Damaged
```

Good quantity returns to `availableQuantity`; damaged quantity moves to
`damagedQuantity`. Damage or return-policy events can create collaborator rating
history and penalties.

### 8.4 Purchase Workflow

The standard manager-created workflow is:

```text
Pending -> Approved -> Ordered -> In Transit -> Received
```

A manager creates a pending request and an Admin approves and procures it. An
Admin-created pending request bypasses self-approval and can move directly to
`Ordered`. Receiving requires complete supplier, supplier contact, price,
arrival date, quantity, and item identity data. Receipt updates inventory.
Final PDF/XLSX reports are available after `Received`.

### 8.5 Missing Item Workflow

A collaborator requests an unavailable or unknown item. A manager/admin reviews
the request and can approve or reject it. Approved missing items can be used to
initiate a purchase while preserving the original collaborator as the eventual
notification recipient.

### 8.6 Notification Workflow

Workflow services generate actionable notifications for the responsible
managers/admins and informational notifications for collaborators/requesters.
Notifications include navigation targets so the frontend can open and highlight
the related row. Users can mark one/all as read and delete one/all read items.
`NotificationSeen` remains registered legacy ORM metadata; the active reminder
flow uses purchase `lastReminderAt`, not that repository.

## 9. Analytics and Reporting

The dashboard and analytics page include:

- Inventory totals and low-stock indicators
- Reserved, borrowed, returned, and damaged quantities
- Most borrowed parts
- Most active collaborators
- Division and group activity
- Financial totals based only on received purchases
- Pending purchase forecast value
- Monthly and yearly spending
- Spending by category, supplier, and division
- Top expensive purchases

PDF analytics reports contain executive, inventory, workflow, and financial
sections. Purchase and return reports support PDF and formatted XLSX downloads.
Purchase-table exports respect active filters.

## 10. Security

- Stored user password hashes use bcryptjs. Startup no longer seeds/rewrites
  accounts; an explicit empty-installation Admin command hashes operator-supplied
  credentials. Previously seeded accounts need manual credential review.
- Login issues HS256 JWT access tokens using a centrally validated explicit
  secret and the existing eight-hour expiry; no fallback secret is supplied.
- Protected controllers use JWT and role guards.
- Services enforce ownership, role, status-transition, and stock rules.
- Frontend permission checks improve UX but do not replace backend enforcement.
- TypeORM parameterization prevents ad hoc SQL interpolation in normal
  repository/query-builder operations.
- Production deployments must provide secure JWT and database secrets through
  environment variables.

## 11. Current Development Status

Implemented:

- Registration, login, JWT authentication, and user verification
- Role-based access control
- Inventory CRUD and stock-bucket tracking
- Part and missing-item requests
- Reservations, borrowing, returns, and damage handling
- Purchase approval and procurement workflow
- Supplier and collaborator management
- Rating history
- Persistent notifications and reminders
- Operational and financial analytics
- PDF and XLSX reporting
- Low-stock, rating rules, categories/locations and user role/division settings
- Office Map (80 workstations, seven offices, three meeting rooms)
- Full on-site and alternating-week hybrid workspace assignments/history
- Workspace requests with explicit responsible-Manager/Admin approval
- Meeting-room requests, half-hour calendars, maintenance blocks and audit
- Employee Workspace & Equipment integration
- Fixed/collapsible navigation and bulk table actions

The frontend has an application entry, a session-scoped composition layer and
feature-owned pages, forms and reports. The application hooks and request page
extraction described in section 4 are implemented. The backend suite covers
migration compatibility, identity, authorization, transaction rollback and
concurrency against isolated PostgreSQL. The frontend suite and browser harnesses
cover session isolation, representative workflows, Office rendering and exports.

Development and production Compose builds and runtime behavior have been verified
in isolated projects with synthetic accounts and separate database volumes.
Production configuration includes explicit secrets, CORS and proxy trust,
rate limits, request limits and compatible browser security headers. External
TLS and production deployment require environment-specific verification.

## 12. Next Steps / Deployment

1. Configure and validate the external production reverse proxy and TLS for the
   intended deployment environment.
2. Add CI/CD for linting, builds, tests, migrations, and image publishing.
3. Review existing duplicate employee identities before proposing a separately
   authorized remediation.
4. Establish database backup, monitoring, audit logging, and retention policies.
5. Prepare company Software Center packaging and managed desktop deployment
   after the web production process is stable.


## 13. Office Management and operational reference

Office inventory consists of 80 workstations, seven private offices and three
meeting rooms. Full on-site and alternating-week hybrid schedules use existing
backend recurrence/conflict checks. Workspace requests use explicit employee
reporting links: Collaborator requests route to the responsible Manager, Manager
requests to Admin, with fallback routing and self-approval checks enforced by the
backend. Private-office direct assignment is Admin-only. Employee profiles retain
workspace history, attendance and borrowed equipment relationships.

Meeting requests use 30-minute intervals within 06:00-20:00 Africa/Casablanca and
any narrower room hours. Pending proposals do not reserve a room. Approved
conflicts, maintenance, permissions, capacity and Casablanca offset handling are
validated server-side. Workspace and meeting writes use their existing
advisory-lock and transaction boundaries. Phase 2B introduced the frozen legacy
baseline, forward repairs, and transaction protections for stock workflows.

The [root README](README.md) documents installation, development, build/test and
Docker commands plus environment variables. Frontend build includes TypeScript
checks. Backend integration tests create disposable fixture databases and
require an isolated PostgreSQL connection. Backend unused-symbol checks run
through TypeScript. The current frontend lint baseline is 31 errors and seven
warnings. Browser runs write generated evidence to ignored paths and preserve
the tracked Office references.

Startup runs migrations and non-auth compatibility initialization. Phase 2B
provides a frozen legacy baseline and forward workspace repair; synchronization
defaults off and is disabled in production. Workspace/meeting tables are owned by
migrations. Stock/procurement/rating writes use a shared transaction advisory lock
and transaction-scoped repositories, including related notification rows. See the
[database runbook](docs/database/PHASE_2B_MIGRATIONS.md). Phase 2A removes automatic user seeding and user field rewrites,
requires explicit JWT configuration and fixes session logout/cancellation.
Existing accounts/roles/passwords are preserved. The explicit admin:init command
refuses installations containing any users and does not run schema changes.
See [secure setup](docs/auth/SECURE_AUTH_SETUP.md) for bootstrap, upgrade and
rotation procedures. Client logout is not server-side JWT revocation.
Phase 2C addresses SEC-003 with explicit CORS/proxy configuration, body limits,
authentication rate limiting, safe errors and compatible HTTP headers. DB-005 uses
normalized unique candidate matching and a forward user-email index; employee
uniqueness is blocked by existing duplicates. DB-004 remains deferred.
See [Phase 2C runbook](docs/security/PHASE_2C_DEPLOYMENT.md). Phase 2B addresses DB-001/002/003 and
TEST-002 without applying repairs to application data or broadening permissions. LDAP/SSO, directory synchronization
and Software Center packaging remain proposed integrations.
