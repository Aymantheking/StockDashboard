import { MigrationInterface, QueryRunner } from "typeorm"

export class AddOfficeWorkspaces1793577600000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE IF NOT EXISTS "office_workspaces" (
      "id" varchar(16) PRIMARY KEY,
      "enabled" boolean NOT NULL DEFAULT true,
      "assignable" boolean NOT NULL DEFAULT false,
      "version" integer NOT NULL DEFAULT 1
    )`)
    // Additive seed: existing configuration is never overwritten on restart.
    await queryRunner.query(`INSERT INTO "office_workspaces" ("id", "assignable")
      SELECT 'WS-' || lpad(n::text, 3, '0'), true FROM generate_series(1, 80) n
      ON CONFLICT ("id") DO NOTHING`)
    await queryRunner.query(`INSERT INTO "office_workspaces" ("id", "assignable")
      SELECT id, false FROM unnest(ARRAY['B.1','B.2','B.3','B.4','B.5','B.6','D.G']) id
      ON CONFLICT ("id") DO NOTHING`)
  }

  async down(): Promise<void> {
    throw new Error("Office configuration is retained. Export it before any manual rollback.")
  }
}
