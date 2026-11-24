# Division inventory ownership

`Part.assignedDivision` uses the existing organization identifiers. A division
value means private inventory for that division; SQL `NULL` means **All Divisions
(Shared)**. New parts must explicitly supply this property, including `null` when
shared. `/api/parts/divisions` supplies the valid inventory divisions to React.
The existing `Admin` organization value is not an inventory owner.

Admin can read and manage all owners. Inventory Managers use `managedDivision`
(falling back to their account division) and can read shared inventory and their
own division's parts. Only Admin can directly change shared inventory or reassign
ownership. Collaborators can read and request shared parts and their own
division's parts, in every equipment category. Viewers remain read-only, scoped
to their division and shared inventory.

Requests for shared inventory are reviewed by the requesting collaborator's
division manager, with Admin retaining oversight. Those approvals and returns
may move shared quantities through the existing workflow; they do not grant
managers permission to edit shared stock directly. Collaborators submit requests
instead of creating already-approved legacy reservations. Reservations, requests,
missing-item links, purchases, analytics, collaborator details, and notifications
also enforce the relevant division scope. JWT authentication reloads the current
verified user from the database, so stale role or division claims do not grant
access. Request bodies and query parameters never determine the actor's scope.

Reassignment is blocked while a part has reserved or borrowed stock, so an active
return cannot become inaccessible to its original division. Historical personal
requests retain their records but omit the nested part when its current owner is
no longer visible to the requester. Purchase receiving uses the source part ID
when provided, otherwise reference **and ownership**. New received inventory
inherits the purchase division (`Admin` purchases create shared inventory).

## Migration

`AddPartDivision1793404800000` adds a nullable column and a database check
constraint without deleting records or changing stock counts. Existing parts
become shared. If a deployment already has a legacy `parts.division` assignment,
valid assignments are copied only into unassigned rows. Existing non-null
`assignedDivision` values are preserved.

The migration is registered with TypeORM and runs at backend startup before the
existing development schema synchronization. It can also be run explicitly from
`backend` using `npm run migration:run`, with the same `DB_*` configuration as the
application. For an existing production database keep `DB_SYNCHRONIZE=false` and
`NODE_ENV=production`; this migration does not require schema synchronization.
The migration intentionally refuses automatic rollback to avoid deleting
ownership assignments. A fresh database still requires the application's
existing baseline schema setup; this is an incremental migration.

## Validation

From `backend`, run `npm test`. This compiles the backend, runs policy tests, and
tests the migration and authenticated HTTP endpoints against real PostgreSQL.
The configured database account needs `CREATEDB`. Tests create a database named
`stock_division_test_<random suffix>` and remove that database in cleanup. They
do not synchronize or migrate the configured application database. No external
test packages are required.

From `frontend`, run `npm run build` for the TypeScript and Vite production build.
On Windows PowerShell, `npm.cmd` can be used where script execution policy blocks
`npm.ps1`.
