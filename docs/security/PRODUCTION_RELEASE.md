# Controlled production release

Use this checklist with the [deployment security guide](PHASE_2C_DEPLOYMENT.md),
[migration guide](../database/PHASE_2B_MIGRATIONS.md),
[backup and recovery guide](../database/BACKUP_AND_RECOVERY.md), and
[authentication setup](../auth/SECURE_AUTH_SETUP.md).

## Before the maintenance window

1. Record the approved revision, tested image digests, PostgreSQL and
   Compose versions, volume names, firewall rules, rollback image tags,
   operator roles and maintenance window.
2. Keep PostgreSQL and the API on private Compose networks. Bind the supplied
   frontend to loopback. Use a company-managed HTTPS proxy, restrict inbound
   traffic to that edge, and confirm that forwarded headers come from the
   explicitly trusted proxy. Verify TLS and hostname routing before enabling
   HSTS at the TLS edge.
3. Supply the existing PostgreSQL bootstrap and application role credentials
   and JWT signing secret through approved secret storage. Keep the
   application role distinct from the bootstrap role, and confirm the
   migration role can perform the reviewed schema changes. Set exact HTTPS
   CORS origins and confirm the production config disables synchronization.
4. Rehearse migration and restart against a verified isolated backup,
   including data and ledger checks. Confirm the expected account state.
   Review historical credentials and ambiguous employee identities with
   the production administrator.

## Release and verification

1. Stop old writers and capture or confirm the final verified recovery
   snapshot. Preserve the existing project and configured database volume.
2. Run the reviewed migration command from the release image using the
   approved migrator identity. Inspect migration exit status and ledger.
3. Start the approved release images with the production Compose file.
   Startup verifies and runs any pending migration. On a verified empty
   fresh installation only, use the explicit first-Admin initialization
   procedure. Existing installations keep existing accounts.
4. Verify Compose health, liveness, readiness, HTTPS, forwarded headers,
   role restrictions, request limits, login/logout, and representative
   inventory, procurement and Office operations. Record the result before
   reopening access.

## Health and troubleshooting

| Surface | Meaning |
|---|---|
| `GET /api` | Legacy API process response |
| `GET /api/health/live` | The listening API process can respond |
| `GET /api/health/ready` | Startup finished and a PostgreSQL probe passed. A probe failure returns 503 with a generic body |
| Backend container not listening | Inspect boot logs, connectivity, grants and migration status. The application binds after database bootstrap |

Use `docker compose ps`, container health inspection, `docker compose logs
--since 10m backend postgres frontend`, and `docker stats --no-stream` with
the explicit production project and configuration. Correlate requests
with the generated `X-Request-Id` header and the sanitized server error
event. Keep logs access-controlled and use the company retention policy.
Verify database connectivity internally, without opening a host port.
Set timeouts in the health checker and alert on repeated readiness failures.

## Rollback and identity review

Rollback application images only if the previous revision is compatible
with the current schema and records. Stop new writers before rollback.
If recovery requires a database restore, follow the separate approval and
isolated restore steps in the recovery guide. Retain the original volume.

For ambiguous employee profiles use the existing read-only identity
compatibility checks. Have the administrator verify the employee and
responsible Manager through authoritative company records, then review
equipment, request, rating and workspace histories for every candidate.
Prepare a record-by-record plan, approval, verified restoration point and
rollback procedure before any write. Verify role and profile access,
history, assignments and ambiguity results afterward. Merging, deletion,
ID changes and new identity constraints require separate approval.

JWT logout clears client state. Already issued tokens remain valid until
expiry under the current revocation model. An administrator must review
historical seeded passwords through the company's credential process.
Actual company ingress, HTTPS, backups, ownership and account state require
environment-specific validation and authorization.
