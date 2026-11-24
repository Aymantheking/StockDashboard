import { MigrationInterface, QueryRunner } from "typeorm"
import { inventoryDivisions } from "../../common/organization"

export class AddPartDivision1793404800000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // Fresh development databases are created by the existing schema sync.
    if (!await queryRunner.hasTable("parts")) return
    await queryRunner.query(`ALTER TABLE "parts" ADD COLUMN IF NOT EXISTS "assignedDivision" character varying DEFAULT NULL`)
    // Preserve a legacy ownership column if a deployment already has one.
    if (await queryRunner.hasColumn("parts", "division")) {
      await queryRunner.query(
        `UPDATE "parts" SET "assignedDivision" = "division"::text
         WHERE "assignedDivision" IS NULL AND "division"::text = ANY($1::text[])`,
        [inventoryDivisions]
      )
    }
    // All other existing rows remain shared. No stock or workflow data changes.
    await queryRunner.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CHK_parts_assigned_division' AND conrelid = 'parts'::regclass) THEN
        ALTER TABLE "parts" ADD CONSTRAINT "CHK_parts_assigned_division"
          CHECK ("assignedDivision" IS NULL OR "assignedDivision" IN (${inventoryDivisions.map(value => `'${value}'`).join(", ")}));
      END IF;
    END $$`)
  }

  async down(): Promise<void> {
    throw new Error("Ownership migration cannot be reverted automatically: preserve division assignments before rollback")
  }
}
