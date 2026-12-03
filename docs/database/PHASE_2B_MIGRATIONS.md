# Phase 2B database initialization and upgrade

These are operator instructions for a reviewed deployment. No command below was
run against the existing application database during implementation. Back up the
database and rehearse restoration before any approved upgrade. Stop API writers,
background workers and old application instances for the migration window.

## Configuration and schema ownership

`DB_SYNCHRONIZE=false` is the default in both templates and Compose. Production
(`NODE_ENV=production`) disables synchronization even if an operator sets the
flag to true. Normal startup still runs pending migrations through the existing
TypeORM migration runner. Deploy the reviewed code only when ready for that
migration: restarting it is not a read-only schema check.

Development uses the same migrations by default. Only a disposable development
database may opt into `DB_SYNCHRONIZE=true` with a nonproduction NODE_ENV. Never
point this at application data. Office workspace configuration, assignments,
requests, audits and meeting tables are migration-owned (`synchronize:false`),
so explicit development synchronization cannot strip their protections. New
workspace columns must be delivered by a new forward migration. Collaborator
manager-reference metadata matches its foreign key; no employee identity rules
or scheduling rules change.

The new frozen legacy baseline migration precedes the original additive
migrations. It creates all twelve legacy tables and their enums/relations only
when none of those tables exist. If all exist it validates a frozen catalog contract before making no changes.
Required columns, types, nullability, defaults, enum label sets, generated/primary
keys, uniqueness, validated relations and checks must match. Additive enum label
order may differ because workflows use labels rather than enum ordering. Extra
columns/indexes are retained. A partially
provisioned legacy schema is rejected for manual review rather than guessed at
or synchronized. This supports a clean installation and the current prior
application schema; it is not an automatic conversion tool for every historical
schema variant. Check required columns/enums against the frozen migration and
rehearse a copy of the actual installation before deployment.

All previously applied migration source files remain unchanged. The forward
workspace repair restores employee/workspace/actor references, request and audit
references, mode/date/hybrid/status checks and the existing active-assignment
workspace/employee partial index. Equivalent foreign keys/indexes are retained.
Named checks can coexist with equivalent original checks. A hybrid office week
must explicitly be A or B; NULL cannot pass the check. The repair validates all
existing rows and never deletes or edits incompatible records. It obtains an
exclusive lock on affected tables, so plan a maintenance window. Do not use a
nontransactional invocation of its up() method.

## Read-only existing-installation preflight

Ensure backend DB connection variables identify the intended installation. Do
not print credentials or copy environment files into reports. Run:

```powershell
npm.cmd run build --prefix backend
node tools/legacy-schema-check.cjs
node tools/workspace-integrity-check.cjs
```

Both tools use REPEATABLE READ, READ ONLY transactions. The legacy checker
validates the frozen schema contract and reports aggregate candidates for the
removed quantity conversion/purchase-reference rewrite; any such candidates exit
2 and require an explicit authorized maintenance plan before upgrade. It never
normalizes data. The workspace tool reports aggregate row,
orphan, schedule and duplicate counts plus schema definitions, then rolls back.
It prints no employee names/emails, row IDs, credential values or snapshots.
Missing tables/connection errors exit 1; incompatible rows exit 2. Any nonzero
exit or positive incompatibility count means stop and arrange an authorized
review. Do not delete conflicting history, rewrite employee links, repair stock,
or disable validation to make migration pass. Duplicate active schedules are
flagged for review, not automatically merged or given a new uniqueness rule.

The implementation preflight found four assignments and zero change requests,
with no orphan employee/workspace/creator, invalid schedule, exact active duplicate,
request reference/status, audit reference or reporting-manager reference violations.
The legacy catalog matches the supported contract; aggregate legacy quantity
conversion and generated purchase-reference candidates are both zero. These are
point-in-time checks, not permission to migrate or proof of
compatibility with future changes. Repeat immediately before an approved upgrade.

## Explicit migration procedure

For a clean installation, provision a new empty PostgreSQL database using the
existing administrative process. For an existing installation, first take and
verify a backup and rehearse these commands against an isolated restored copy.
Configure the required strong `JWT_SECRET` before API startup; do not rotate a
valid existing secret as part of this phase.

```powershell
npm.cmd run build --prefix backend
npm.cmd run migration:run:production --prefix backend
```

This command uses compiled migrations and production dependencies, without
application business startup hooks or schema synchronization. Supply the intended
DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD and DB_DATABASE privately. In the
existing production image (once Docker runtime verification is available):

```powershell
docker compose run --rm --no-deps backend npm run migration:run:production
```

The database must already be running. Compose also requires JWT_SECRET during
interpolation. No Docker volumes need to be deleted. Container runtime validation
is still unavailable; verify the image and command in isolation before deployment.

After migration, rerun the read-only preflight, confirm the migration ledger and
foreign keys/checks/index, and compare assignment/audit histories and stock counts
with the pre-migration snapshot. Only one migration process may run against a database at a time. Do not start
multiple API instances together while migrations are pending: TypeORM ledger
checks are not a distributed migration lock. Use one explicit CLI migration job,
verify completion, then start one API instance and validate access,
Office/workspace/meeting and inventory workflows before restoring traffic.
Repeated migrations/startup must have no pending migrations or history rewrites.
For a new installation, run the separate [explicit first-Admin procedure](../auth/SECURE_AUTH_SETUP.md)
after schema provisioning and before allowing end-user registration. Never run
Admin initialization as a password reset on existing users.

## Failure and recovery

The standard migration runner executes transactionally. A violating row aborts
the repair; earlier DDL in that transaction rolls back. Preserve the error
privately, stop the upgrade and obtain an authorized data review. No down migration
is provided that drops history, tables or protections. Prefer a reviewed forward
repair. Restore a verified backup only through a separately authorized recovery
procedure; application code rollback must preserve schema and records. Do not
restore an older version that re-enables synchronization against protected data.

Existing legacy stock is not automatically normalized or repaired at startup.
The old quantity/status conversion and generated purchase-reference rewrite were
removed. If an older installation needs them, isolate it for a separate explicit
maintenance plan. Existing non-stock collaborator email compatibility behavior
and fresh/demo business initialization remain; do not treat this work as DB-005
identity cleanup or permission to start an old deployment against valuable data.

## Transaction guarantees

Stock/procurement mutations and associated notifications/ratings commit in one
PostgreSQL transaction. All participating writers take transaction advisory lock
(73424, 2) before reading mutable state. The coarse lock serializes cross-part
operations and reference-based creation, avoiding ordering inversions and the
missing-row race. It is per database, released on rollback/commit, and intentionally
limits write throughput. No external email/network side effects are used: existing
notifications are database rows in the same transaction.

These guarantees apply to the reviewed service paths; manual SQL or old app
instances do not cooperate with the lock. Take old writers offline during upgrade.
No blanket stock constraints or automatic reconciliation of historical quantities
were added. Preserve the existing available/reserved/borrowed/damaged buckets and
quantity/status compatibility fields. Absolute authorized inventory edits retain
their existing contract and should not be used to override active holds.

Legacy cancellation remains DELETE; there is no new Cancelled status or endpoint.
Legacy returns are whole-reservation operations. The newer request workflow allows
a good/damaged split totaling the full requested quantity, not incremental partial
return completion. API retries of completed transitions are rejected, or remain
no-ops where the original contract already did so (markBorrowed). A new purchase
submission may intentionally aggregate quantity into a matching pending request;
without a client idempotency key it is not a duplicate HTTP submission guarantee.

## Startup writes and lock waits

Only the catalog/preflight tools above are read-only. Migration CLI commands apply
DDL and update the migration ledger. API startup runs migrations and business
initializers: CollaboratorsService can seed demo employees when empty;
Phase 2C removes its legacy email-domain rewrite; PartsService can seed demo stock when empty; ReservationsService
can create demo holds when its table is empty and matching employees/available
parts exist; SuppliersService can seed empty suppliers; SettingsService inserts
missing defaults. These are preserved behaviors, including in production. They
are not privileged user initialization, which remains explicit. Do not describe
API startup as read-only or run it against the existing installation during review.
Review these conditions on the restored rehearsal copy before deployment. DB-005
employee uniqueness enforcement is blocked by existing duplicates. Phase 2C adds
`UniqueNormalizedUserEmail1795100000000` after the existing migrations. It checks
account email compatibility under a table lock and adds a normalized unique index
without rewriting accounts. It has not been applied to the application database.
See [Phase 2C precautions](../security/PHASE_2C_DEPLOYMENT.md).

No application-specific inventory lock/statement timeout or automatic retry has
been introduced. PostgreSQL role/session lock_timeout and statement_timeout apply;
the usual zero settings allow an unbounded wait. Operators must choose limits
appropriate to their environment and rehearse timeout/rollback handling. A DB
cancellation/error rejects the operation and rolls back its transaction. HTTP
client disconnect/timeout alone does not guarantee DB cancellation: inspect the
persisted status before retrying. Completed transitions cannot be double-applied.
Do not retry an arbitrary create/aggregate submission blindly. An outer caller
supplying a transaction manager must use READ COMMITTED and call the stock boundary
before reading mutable inventory; nested operations reuse that connection and
are rolled back if the outer transaction fails. No network calls are made inside
the stock transaction.

The repair validates existing named constraints, compares them with PostgreSQL's
parsed expected definitions, and rejects conflicting names instead of accepting
weaker constraints/indexes. The temporary NOT VALID parsing probes are removed
inside the same exclusive-lock transaction and are never left after rollback.
