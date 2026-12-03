# Task 23 — Independent Final Review

## Verdict

The source-level workspace correction and isolated demo seed are validated.
The release candidate is ready for commit. No existing database was accessed
or modified.

## Findings and corrections

The Manager self-assignment defect was caused by `WorkspaceService.canManage`:
it excluded a Manager's own normalized-email employee profile. The correction
allows only that Manager's own profile in the direct assignment path. Manager
collaborator management still requires `responsibleManagerId === user.id` and
rejects Admin/Manager employee identities. Admin behavior remains unrestricted
for eligible employees. Private offices remain Admin-only.

Request routing is already based on the collaborator's responsible Manager.
Focused PostgreSQL coverage now verifies that the responsible Manager sees and
can approve a collaborator request, an unrelated Manager cannot see it, and an
actionable notification is created for the responsible Manager.

All existing recurrence, conflict, advisory-lock and transaction logic is
unchanged. The workspace tests cover self-assignment, Full Présentiel,
opposite-week Hybrid sharing, same-workspace conflict handling, open-ended
assignments, employee reassignment and concurrent approval/assignment behavior.

## Demo hierarchy and seed

`backend/src/commands/seed-demo-accounts.ts` adds the explicit transactional
`npm run demo:seed` command. It proposes 3 Admins, 4 Managers, 20
collaborators (five per Manager, including at least three directly assigned),
and 2 Viewers: 29 accounts. It never overwrites collisions, passwords, roles,
profiles or business records. Passwords are bcrypt-hashed and generated
credentials are written only to the ignored repository-root `users.txt`.

The existing organization enum has no HR division. The demo HR Manager uses
Division 4 as the smallest compatible representation; this is documented and
does not create a new authorization role.

The seed was executed twice against a dedicated PostgreSQL 16 container
(`stockdashboard-task23-test-db`, loopback port 55432, disposable storage).
Both runs produced the same result: 29 users and 29 profiles, with roles
Admin=3, Inventory Manager=4, Collaborator=20 and Viewer=2. Reporting counts
were Nadia El Idrissi 5, Omar Alaoui 5, Salma Benjelloun 6 and Youssef Amrani
6. All 29 accounts were verified, normalized emails were unique, every Manager
had at least three reports, every password hash was bcrypt, and authentication
against every generated credential succeeded. The password-hash digest was
unchanged across the second run, and the isolated credentials file SHA-256 was
unchanged. `DEMO_CREDENTIALS_PATH` was used; the repository-root `users.txt`
was not created or overwritten.

## Validation

- Backend complete suite: 169 passed, 0 failed, 0 skipped.
- Focused workspace and office scenario tests: 17 passed.
- Frontend lint: passed with zero errors and warnings.
- Frontend production build: passed.
- Backend production build: passed.
- `git diff --check`: passed.
- No deployment, application-volume deletion or real-data change performed.

## Safe local population procedure

After a verified backup and read-only preflight of the intended local Compose
project, create a disposable PostgreSQL 16 database and run:

```text
cd backend
npm run build
$env:DB_HOST='localhost'; $env:DB_PORT='5432'; $env:DB_USERNAME='<isolated-user>';
$env:DB_PASSWORD='<isolated-password>'; $env:DB_DATABASE='<isolated-database>';
npm run migration:run
npm run demo:seed
npm run demo:seed
```

Verify 29 new accounts on the first run, zero duplicates on the second, stable
existing password hashes and reporting relationships, and successful login for
each generated credential in `users.txt`. Only after that isolated rehearsal,
and after user confirmation, use the same commands against the intended local
development database. Never run them against production.

The isolated seed rehearsal is complete. The requested commit may now be
created with message `feat(workspace): enable manager self-assignment and demo
employee hierarchy`; no push is authorized.

## Local development population (2026-12-03)

After read-only preflight (13 users, 5 profiles, zero ambiguous employee
emails, zero proposed-email collisions), a custom-format backup was created
outside the repository:

`C:\Users\ayman\Desktop\stockdashboard-backups\stockdashboard-pre-task23-20261203-110347.dump`

Size: 163,889 bytes. SHA-256:
`49881CBFB9C6D36CE75A03464A4C7C7426121FECAAE89C9F76EA6221A23FE30A`.

The authorized seed was then executed against the active Compose database and
rerun idempotently. Final counts are 42 users (5 Admin, 9 Inventory Manager,
25 Collaborator, 3 Viewer) and 34 employee profiles. The 29 generated accounts
authenticated successfully, and `users.txt` is ignored by Git. The backend
image was rebuilt successfully after one transient registry/npm failure; the
backend, frontend and PostgreSQL containers are running, readiness returns
`status=ready`, and the dashboard responds at `http://localhost/`.
