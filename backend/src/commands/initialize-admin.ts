import database from "../database/data-source"
import { adminInitializationInput, initializeFirstAdmin } from "../modules/users/admin-initialization"

async function main() {
  // Validate before connecting. This DataSource never syncs or runs migrations.
  adminInitializationInput(process.env)
  await database.initialize()
  try {
    const result = await initializeFirstAdmin(database, process.env)
    process.stdout.write(result.created ? "First Admin created. Remove bootstrap credentials from the environment.\n" : "No changes: users already exist. Use the existing administrator.\n")
  } finally {
    await database.destroy()
  }
}

if (require.main === module) {
  main().catch(() => {
    // Driver exceptions can include query parameters. Never log them here.
    process.stderr.write("Admin initialization failed. Check required bootstrap configuration, database access and initialized users schema. No existing credentials are overwritten.\n")
    process.exitCode = 1
  })
}
