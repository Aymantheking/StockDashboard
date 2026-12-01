import type { Repository } from "typeorm"
import { type Purchase, PurchaseStatus } from "../purchases/purchase.entity"
import type { CreateNotificationInput } from "./notification-input"
import { NotificationType } from "./notification.entity"

// The caller acquires the shared stock lock and supplies scoped persistence.
export async function sendPendingPurchaseReminders(
  purchasesRepository: Repository<Purchase>,
  notifyAdmins: (input: CreateNotificationInput) => Promise<unknown>
): Promise<void> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const purchases = await purchasesRepository.find({
    where: { status: PurchaseStatus.Pending },
  })

  for (const purchase of purchases) {
    if (!isPurchaseReminderDue(purchase, cutoff)) {
      continue
    }

    await notifyAdmins({
      title: "Pending purchase reminder",
      message: `Purchase request for ${purchase.itemName} is still pending approval.`,
      type: NotificationType.PurchaseReminder,
      targetPage: "Purchase",
      targetSection: "PurchaseRequests",
      targetId: purchase.id,
      isActionable: true,
    })
    purchase.lastReminderAt = new Date()
    await purchasesRepository.save(purchase)
  }
}

export function isPurchaseReminderDue(
  purchase: Pick<Purchase, "createdAt" | "lastReminderAt">,
  cutoff: Date
) {
  return !(purchase.createdAt > cutoff ||
    (purchase.lastReminderAt && purchase.lastReminderAt > cutoff))
}
