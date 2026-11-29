import { emailKeySql } from "../../common/email-identity"
import { MigrationInterface, QueryRunner } from "typeorm"

/** Account-only protection. Employee uniqueness is blocked by existing duplicates. */
export class UniqueNormalizedUserEmail1795100000000 implements MigrationInterface {
  async up(q: QueryRunner) {
    await q.query('LOCK TABLE users IN SHARE ROW EXCLUSIVE MODE')
    const invalid = await q.query(`SELECT 1 FROM users WHERE ${emailKeySql('email')}='' OR ${emailKeySql('email')} !~ '^[^[:space:]@]+@[^[:space:]@]+\\.[^[:space:]@]+$' LIMIT 1`)
    const duplicate = await q.query(`SELECT 1 FROM users GROUP BY ${emailKeySql("email")} HAVING count(*)>1 LIMIT 1`)
    if (invalid.length || duplicate.length) throw new Error("Account email compatibility review required; no automatic identity repair")
    await q.query(`CREATE UNIQUE INDEX "UQ_users_normalized_email" ON users ((${emailKeySql("email")}))`)
  }
  async down() { throw new Error("Identity safeguards are retained; use a reviewed forward migration") }
}
