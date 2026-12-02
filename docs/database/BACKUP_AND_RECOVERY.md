# PostgreSQL backup and recovery

## Backup

Use a PostgreSQL client matching the server major version and an approved
backup identity with read access to all required schemas, tables and
sequences. Run from a restricted host with a PostgreSQL password file or
your approved secret provider. Put archives on a restricted, encrypted
filesystem. The archive contains password hashes and employee data.

```bash
set -eu
umask 077
stamp=$(date -u +'%Y%m%dT%H%M%SZ')
archive="$BACKUP_DIR/stock-dashboard-$stamp.dump"
pg_dump --no-password --format=custom --no-owner --no-privileges \
  --file="$archive.partial" --dbname="$SOURCE_DB"
pg_restore --list "$archive.partial" > "$archive.toc"
mv "$archive.partial" "$archive"
sha256sum "$archive" > "$archive.sha256"
```

Run each command only after its predecessor succeeds. Use an exclusive
directory per backup run. Record the database major version, application
revision, last successful migration and approved role/grant configuration
separately. The dump preserves the migration ledger and excludes ownership
and grants by design. Store backups and checksums separately from application
hosts. Set retention with the data owner, including expiry of employee data.
A restore drill is the functional integrity check. A checksum and catalog
listing alone verify the file and its table of contents.

## Isolated restore

Use a separate server or an approved empty database on an isolated network.
The restore identity needs permission to create the restored objects. Check
the destination and archive before running the restore.

```bash
sha256sum --check "$archive.sha256"
pg_restore --list "$archive"
pg_restore --no-password --exit-on-error --single-transaction \
  --no-owner --no-privileges --dbname="$EMPTY_REHEARSAL_DB" "$archive"
```

Check schema compatibility and migration history before starting the
application. Compare table counts and business invariants, including stock
buckets, equipment holds, purchase receipts, notification ownership,
assignments, and room bookings. Validate sequence positions by creating a
synthetic record in the clone. Apply approved grants separately, then use
the intended application revision to rehearse any pending migrations and
smoke-test access with synthetic credentials.

To rehearse without copying any production data, build the backend, set
`REHEARSAL_PG_PORT`, `REHEARSAL_PG_USER` and `REHEARSAL_PG_PASSWORD` for a
disposable loopback cluster on a nondefault port, and run
`node tools/backup-rehearsal.cjs`. Set `PG_BIN` to the directory containing
`pg_dump` and `pg_restore` if they are outside `PATH`. The script creates
two databases, seeds representative records, compares row fingerprints and
sequence positions, and drops the generated fixtures. The archive and
checksum stay under ignored `.tmp/backups`.

## Recovery decision

Obtain explicit approval before replacing a live database or redirecting
writers. Stop writers, preserve the current database and its logs, and
restore a verified archive into a separate destination before cutover.
Keep the original volume available during verification. Restoration loses
changes after the chosen snapshot unless independently approved recovery
mechanisms can replay them. Measure recovery point and recovery time under
representative data volumes and network conditions. Synthetic drill
durations cover only the commands measured in the rehearsal.
