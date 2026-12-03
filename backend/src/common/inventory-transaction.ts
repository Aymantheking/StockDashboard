import { EntityManager } from "typeorm"

/** All cooperating stock/procurement/rating writers acquire this before any reads.
 * One transaction-scoped PostgreSQL lock avoids cross-part lock inversions and
 * serializes creation where no row exists yet. Deliberately favors correctness
 * over throughput; workspace/meeting lock namespaces remain separate.
 */
export function inventoryTransaction<T>(manager: EntityManager, work: (manager: EntityManager) => Promise<T>): Promise<T> {
  // A caller may already supply a transaction-scoped manager. Keep nested
  // service work on that connection rather than acquiring a second pool client.
  if (manager.queryRunner?.isTransactionActive) {
    return manager.query("SELECT pg_advisory_xact_lock(73424, 2)").then(() => work(manager))
  }
  return manager.transaction("READ COMMITTED", async transaction => {
    await transaction.query("SELECT pg_advisory_xact_lock(73424, 2)")
    return work(transaction)
  })
}
