import { MigrationInterface, QueryRunner } from "typeorm"

export class RepairWorkspaceIntegrity1795000000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    // ACCESS EXCLUSIVE closes the precheck/DDL race, including external writers.
    await q.query(`LOCK TABLE workspace_assignments, workspace_change_requests, workspace_assignment_audit, collaborators IN ACCESS EXCLUSIVE MODE`)
    const add = async (table: string, name: string, definition: string) => {
      const existing = await q.query(`SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=to_regclass($1)`, [table])
      const canonical = (value: string) => value.replace(/ NOT VALID$/, "").replace(/["\s]/g, "").replace(/public\./g, "")
      const named = existing.find((row: {conname:string}) => row.conname === name)
      if (named) {
        // Ask PostgreSQL to parse/canonicalize the expected expression, including
        // enum/text casts. Never trust a constraint solely because its name matches.
        const probe = `${name}_probe`
        await q.query(`ALTER TABLE "${table}" ADD CONSTRAINT "${probe}" ${definition} NOT VALID`)
        const parsed = await q.query(`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conrelid=to_regclass($1) AND conname=$2`, [table, probe])
        await q.query(`ALTER TABLE "${table}" DROP CONSTRAINT "${probe}"`)
        if (canonical(named.definition) !== canonical(parsed[0].definition)) throw new Error(`Incompatible workspace constraint ${name}; review required`)
        if (!named.convalidated) await q.query(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${name}"`)
        return
      }
      const equivalent = definition.startsWith("FOREIGN KEY") && existing.find((row: {definition:string}) => canonical(row.definition) === canonical(definition))
      if (equivalent) {
        if (!equivalent.convalidated) await q.query(`ALTER TABLE "${table}" VALIDATE CONSTRAINT "${equivalent.conname}"`)
        return
      }
      await q.query(`ALTER TABLE "${table}" ADD CONSTRAINT "${name}" ${definition}`)
    }
    for (const table of ["workspace_assignments", "workspace_change_requests"]) {
      await add(table, `${table}_employee_fk`, `FOREIGN KEY ("employeeId") REFERENCES collaborators(id)`)
      await add(table, `${table}_workspace_fk`, `FOREIGN KEY ("workspaceId") REFERENCES office_workspaces(id)`)
      await add(table, `${table}_creator_fk`, `FOREIGN KEY ("createdBy") REFERENCES users(id)`)
      await add(table, `${table}_mode_check`, `CHECK (mode IN ('FULL_ONSITE','HYBRID'))`)
      await add(table, `${table}_dates_check`, `CHECK ("endDate" IS NULL OR "endDate" >= "startDate")`)
      await add(table, `${table}_schedule_check`, `CHECK ((mode='FULL_ONSITE' AND "referenceMonday" IS NULL AND "officeWeek" IS NULL) OR (mode='HYBRID' AND "referenceMonday" IS NOT NULL AND EXTRACT(ISODOW FROM "referenceMonday")=1 AND "officeWeek" IS NOT NULL AND "officeWeek" IN ('A','B')))`)
    }
    await add("workspace_change_requests", "workspace_requests_current_fk", `FOREIGN KEY ("currentAssignmentId") REFERENCES workspace_assignments(id)`)
    await add("workspace_change_requests", "workspace_requests_approver_fk", `FOREIGN KEY ("approverId") REFERENCES users(id)`)
    await add("workspace_change_requests", "workspace_requests_status_check", `CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED'))`)
    await add("workspace_assignment_audit", "workspace_audit_assignment_fk", `FOREIGN KEY ("assignmentId") REFERENCES workspace_assignments(id)`)
    await add("workspace_assignment_audit", "workspace_audit_actor_fk", `FOREIGN KEY ("actorId") REFERENCES users(id)`)
    await add("collaborators", "collaborators_responsible_manager_fk", `FOREIGN KEY ("responsibleManagerId") REFERENCES users(id) ON DELETE SET NULL`)
    // Preserve an equivalent original partial index rather than duplicating it.
    const indexes = await q.query(`SELECT indexname, indexdef FROM pg_indexes WHERE schemaname=current_schema() AND tablename='workspace_assignments'`)
    if (!indexes.some((row: {indexdef:string}) => /\("workspaceId", "employeeId"\).*WHERE \(NOT cancelled\)/.test(row.indexdef))) {
      if (indexes.some((row: {indexname:string}) => row.indexname === "workspace_assignments_active_workspace_employee_idx")) throw new Error("Incompatible workspace index name; review required")
      await q.query(`CREATE INDEX workspace_assignments_active_workspace_employee_idx ON workspace_assignments ("workspaceId", "employeeId") WHERE NOT cancelled`)
    }
  }
  async down() { throw new Error("Workspace history and protections are retained; use reviewed forward repair") }
}
