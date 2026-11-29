import { emailKey } from "../../common/email-identity"
import * as bcrypt from "bcryptjs"
import type { DataSource } from "typeorm"
import { CollaboratorGroup, Division } from "../../common/organization"
import { EmailVerificationStatus, User, UserRole } from "./user.entity"

export function adminInitializationInput(environment: Record<string, string | undefined>) {
  const email = emailKey(environment.BOOTSTRAP_ADMIN_EMAIL)
  const name = environment.BOOTSTRAP_ADMIN_NAME?.trim()
  const password = environment.BOOTSTRAP_ADMIN_PASSWORD
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name ||
      !password || password.length < 16 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Admin initialization requires BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_NAME and a BOOTSTRAP_ADMIN_PASSWORD of at least 16 characters and at most 72 UTF-8 bytes")
  }
  return { email, name, password }
}

/** Explicit first-install operation. Never called by application startup. */
export async function initializeFirstAdmin(db: DataSource, environment: Record<string, string | undefined>) {
  const input = adminInitializationInput(environment)
  return db.transaction(async manager => {
    await manager.query("SELECT pg_advisory_xact_lock(73424, 1)")
    // This command is not account recovery and must never overwrite an account.
    if (await manager.count(User)) return { created: false }
    const passwordHash = await bcrypt.hash(input.password, 10)
    await manager.save(User, manager.create(User, {
      email: input.email, name: input.name, passwordHash, role: UserRole.Admin,
      division: Division.Admin, group: CollaboratorGroup.Group1,
      managedDivision: null, emailVerificationStatus: EmailVerificationStatus.Verified,
    }))
    return { created: true }
  })
}
