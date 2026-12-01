import { In, type Repository } from "typeorm"
import type { AuthenticatedUser } from "../../common/authenticated-request"
import { canViewDivision, canViewPart } from "../../common/division-access"
import { emailKey, uniqueEmailMatch } from "../../common/email-identity"
import { Collaborator } from "../collaborators/collaborator.entity"
import type { MissingItemRequest } from "../missing-item-requests/missing-item-request.entity"
import { type Purchase, PurchaseStatus } from "../purchases/purchase.entity"
import { type PartRequest, RequestStatus } from "../requests/part-request.entity"
import { EmailVerificationStatus, type User, UserRole } from "../users/user.entity"
import { type Notification, NotificationType } from "./notification.entity"

type WorkflowRepositories = {
  usersRepository: Repository<User>
  partRequestsRepository: Repository<PartRequest>
  missingItemRequestsRepository: Repository<MissingItemRequest>
  purchasesRepository: Repository<Purchase>
}

export async function visibleWorkflowNotifications(
  notifications: Notification[],
  user: AuthenticatedUser,
  repositories: WorkflowRepositories
) {
  if (user.role === UserRole.Admin) return notifications

  // Recipients may have changed division or role since delivery. Check the
  // current record as well as recipient ownership before returning messages.
  const partIds = notifications.filter(item => ["PartRequests", "MyPartRequests"].includes(item.targetSection || "")).map(item => item.targetId!)
  const missingIds = notifications.filter(item => ["MissingItemRequests", "MyMissingItemRequests"].includes(item.targetSection || "")).map(item => item.targetId!)
  const purchaseIds = notifications.filter(item => item.targetPage === "Purchase").map(item => item.targetId!)
  const [partRequests, missingRequests, purchases] = await Promise.all([
    partIds.length ? repositories.partRequestsRepository.find({ where: { id: In(partIds) }, relations: { collaborator: true, part: true } }) : [],
    missingIds.length ? repositories.missingItemRequestsRepository.find({ where: { id: In(missingIds) }, relations: { collaborator: true } }) : [],
    purchaseIds.length ? repositories.purchasesRepository.find({ where: { id: In(purchaseIds) } }) : [],
  ])
  if (user.role !== UserRole.InventoryManager && (partIds.length || missingIds.length)) {
    await uniqueEmailMatch(repositories.usersRepository.manager.getRepository(Collaborator), user.email)
  }
  const canViewRequest = (request: PartRequest | MissingItemRequest | undefined) => Boolean(request && (
    user.role === UserRole.InventoryManager
      ? canViewDivision(request.collaborator?.division, user)
      : emailKey(request.collaborator?.email) === emailKey(user.email)
  ))
  return notifications.filter(item => {
    if (["PartRequests", "MyPartRequests"].includes(item.targetSection || "")) {
      const request = partRequests.find(request => request.id === item.targetId)
      return canViewRequest(request) && Boolean(request && canViewPart(request.part, user))
    }
    if (["MissingItemRequests", "MyMissingItemRequests"].includes(item.targetSection || "")) {
      return canViewRequest(missingRequests.find(request => request.id === item.targetId))
    }
    if (item.targetPage === "Purchase") {
      const purchase = purchases.find(purchase => purchase.id === item.targetId)
      return user.role === UserRole.InventoryManager && Boolean(purchase && canViewDivision(purchase.division, user))
    }
    return item.type !== NotificationType.UserVerificationPending
  })
}

export async function getWorkflowCounts(user: AuthenticatedUser, repositories: WorkflowRepositories) {
  let pendingUserVerifications = 0
  let partRequests: PartRequest[] = []
  let missingRequests: MissingItemRequest[] = []
  let pendingPurchaseRequests = 0

  if (user.role === UserRole.Admin) {
    ;[pendingUserVerifications, partRequests, missingRequests, pendingPurchaseRequests] =
      await Promise.all([
        repositories.usersRepository.count({
          where: {
            emailVerificationStatus: EmailVerificationStatus.Pending,
          },
        }),
        repositories.partRequestsRepository.find({
          where: [
            { status: RequestStatus.Pending },
            { status: RequestStatus.ReturnPending },
          ],
          relations: { collaborator: true },
        }),
        repositories.missingItemRequestsRepository.find({
          where: { status: RequestStatus.Pending },
          relations: { collaborator: true },
        }),
        repositories.purchasesRepository.count({
          where: { status: PurchaseStatus.Pending },
        }),
      ])
  } else if (user.role === UserRole.InventoryManager) {
    ;[partRequests, missingRequests] = await Promise.all([
      repositories.partRequestsRepository.find({
        where: [
          { status: RequestStatus.Pending },
          { status: RequestStatus.ReturnPending },
        ],
        relations: { collaborator: true, part: true },
      }),
      repositories.missingItemRequestsRepository.find({
        where: { status: RequestStatus.Pending },
        relations: { collaborator: true },
      }),
    ])
    partRequests = partRequests.filter(
      (request) => canViewDivision(request.collaborator?.division, user) && canViewPart(request.part, user)
    )
    missingRequests = missingRequests.filter(
      (request) => canViewDivision(request.collaborator?.division, user)
    )
  }

  return {
    pendingUserVerifications,
    pendingPartRequests: partRequests.filter(
      (request) => request.status === RequestStatus.Pending
    ).length,
    pendingMissingItemRequests: missingRequests.length,
    pendingPurchaseRequests,
    pendingReturnConfirmations: partRequests.filter(
      (request) => request.status === RequestStatus.ReturnPending
    ).length,
  }
}

export function buildNotificationSummary(
  items: Notification[],
  counts: Awaited<ReturnType<typeof getWorkflowCounts>>
) {
  const unreadItems = items.filter((item) => !item.isRead)

  return {
    totalUnread: unreadItems.length,
    counts: {
      ...counts,
      unread: unreadItems.length,
      actionable: unreadItems.filter((item) => item.isActionable).length,
      pendingRequests:
        counts.pendingPartRequests + counts.pendingMissingItemRequests,
      pendingPurchases: counts.pendingPurchaseRequests,
      pendingReturns: counts.pendingReturnConfirmations,
      informationalUpdates: unreadItems.filter((item) => !item.isActionable)
        .length,
    },
    ...counts,
    informationalUpdates: unreadItems.filter((item) => !item.isActionable)
      .length,
    items: items.slice(0, 50).map((item) => toResponse(item)),
  }
}

function toResponse(notification: Notification) {
  return {
    ...notification,
    id: String(notification.id),
    description: notification.message,
    actionable: notification.isActionable,
  }
}
