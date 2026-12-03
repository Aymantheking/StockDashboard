# Task 23 — Workspace Permissions Report

## Root cause

The workspace service treated a Manager's own employee profile as non-manageable:
`canManage` explicitly excluded an identity whose normalized email matched the
Manager. As a result, the Manager could read a personal profile but could not
use the direct assignment path. Collaborator request visibility remains driven
by `responsibleManagerId` and the existing manager route; it does not depend on
the User row being absent.

## Corrected rules

- Admins can assign eligible workstations to any employee, including Admins,
  Managers and themselves.
- Managers can directly assign an eligible workstation to their own linked
  employee profile, without creating an approval request.
- Managers can manage only collaborators whose `responsibleManagerId` is their
  account ID; Admin/Manager employee identities are not managed as collaborators.
- Private offices remain Admin-only and require `FULL_ONSITE`.
- All writes retain the existing PostgreSQL advisory lock, transaction, date,
  recurrence, employee double-booking and workspace occupancy checks.
- Request approval routing, notification privacy, meeting-room policy and
  inventory policy are unchanged.

## Organization and demo seed

The existing organization enum has Division 1–4 and Admin, but no HR division.
The demo HR Manager therefore uses Division 4 as the smallest compatible
representation; this is a documented limitation and does not add an
authorization role or change the schema.

Run the seed only against an isolated or explicitly approved local database:

```text
cd backend
npm run build
npm run demo:seed
```

The command is transactional and idempotent: normalized email collisions are
preserved, existing passwords/roles/profiles are not overwritten, and new
passwords are bcrypt-hashed. New credentials are written only to the ignored
repository-root `users.txt`; passwords are never logged. The proposed dataset
contains 3 Admins, 4 Managers, 20 collaborators (five per manager, including
three directly assigned collaborators), and 2 Viewers: 29 new accounts total.

Before local population, inspect the target Compose project/database and take a
verified backup. The seed must not be run against production. The generated
`users.txt` is excluded from Git and Docker build contexts.

## Validation and limitations

The focused source correction compiles with the backend TypeScript build and
preserves all prior authorization, recurrence and concurrency tests. A complete
Task 23 regression suite should exercise manager request visibility, self-
assignment, opposite-week Hybrid compatibility, same-week conflicts, open-ended
periods, employee double-booking, concurrent writes, Admin selector coverage,
seed idempotency and reporting relationships before independent review.
