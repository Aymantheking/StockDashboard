import { MigrationInterface, QueryRunner } from "typeorm"

export class AddWorkspaceAssignments1794355200000 implements MigrationInterface {
  async up(q: QueryRunner) {
    if (await q.hasTable("collaborators")) await q.query(`ALTER TABLE collaborators ADD COLUMN IF NOT EXISTS "responsibleManagerId" integer REFERENCES users(id) ON DELETE SET NULL`)
    const enumExists = await q.query(`SELECT 1 FROM pg_type WHERE typname = 'notifications_type_enum'`)
    if (enumExists.length) await q.query(`ALTER TYPE notifications_type_enum ADD VALUE IF NOT EXISTS 'WorkspaceChanged'`)
    const employeeRef = await q.hasTable("collaborators") ? ' REFERENCES collaborators(id)' : ''
    const userRef = await q.hasTable("users") ? ' REFERENCES users(id)' : ''
    const columns = `id SERIAL PRIMARY KEY, "employeeId" integer NOT NULL${employeeRef}, "workspaceId" varchar NOT NULL REFERENCES office_workspaces(id), mode varchar NOT NULL CHECK (mode IN ('FULL_ONSITE','HYBRID')), "startDate" date NOT NULL, "endDate" date, "referenceMonday" date, "officeWeek" varchar, cancelled boolean NOT NULL DEFAULT false, "createdBy" integer NOT NULL${userRef}, "createdAt" timestamp NOT NULL DEFAULT now(), "updatedAt" timestamp NOT NULL DEFAULT now(), CHECK ("endDate" IS NULL OR "endDate" >= "startDate"), CHECK ((mode = 'FULL_ONSITE' AND "referenceMonday" IS NULL AND "officeWeek" IS NULL) OR (mode = 'HYBRID' AND "referenceMonday" IS NOT NULL AND EXTRACT(ISODOW FROM "referenceMonday") = 1 AND "officeWeek" IN ('A','B')))`
    await q.query(`CREATE TABLE workspace_assignments (${columns})`)
    await q.query(`CREATE INDEX ON workspace_assignments ("workspaceId", "employeeId") WHERE NOT cancelled`)
    await q.query(`CREATE TABLE workspace_change_requests (${columns}, "currentAssignmentId" integer REFERENCES workspace_assignments(id), "approverId" integer${userRef}, status varchar NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')), reason text NOT NULL DEFAULT '', "decisionComment" text NOT NULL DEFAULT '')`)
    await q.query(`CREATE TABLE workspace_assignment_audit (id SERIAL PRIMARY KEY, "assignmentId" integer NOT NULL REFERENCES workspace_assignments(id), "actorId" integer NOT NULL${userRef}, action varchar NOT NULL, snapshot jsonb NOT NULL, "createdAt" timestamp NOT NULL DEFAULT now())`)
  }
  async down() {
    throw new Error("Workspace history is retained. Export and review it before any manual rollback.")
  }
}
