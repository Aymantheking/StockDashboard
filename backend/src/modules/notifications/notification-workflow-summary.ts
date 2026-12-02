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
  const partIds = [...new Set(notifications.filter(item => ["PartRequests", "MyPartRequests"].includes(item.targetSection || "")).map(item => item.targetId!))]
  const missingIds = [...new Set(notifications.filter(item => ["MissingItemRequests", "MyMissingItemRequests"].includes(item.targetSection || "")).map(item => item.targetId!))]
  const purchaseIds = [...new Set(notifications.filter(item => item.targetPage === "Purchase").map(item => item.targetId!))]
  const [partRequests, missingRequests, purchases] = await Promise.all([
    partIds.length ? repositories.partRequestsRepository.find({
      where: { id: In(partIds) }, relations: { collaborator: true, part: true },
      select: { id: true, collaborator: { id: true, email: true, division: true }, part: { id: true, assignedDivision: true } },
    }) : [],
    missingIds.length ? repositories.missingItemRequestsRepository.find({
      where: { id: In(missingIds) }, relations: { collaborator: true },
      select: { id: true, collaborator: { id: true, email: true, division: true } },
    }) : [],
    purchaseIds.length ? repositories.purchasesRepository.find({ where: { id: In(purchaseIds) }, select: { id: true, division: true } }) : [],
  ])
  if (user.role !== UserRole.InventoryManager && (partIds.length || missingIds.length)) {
    await uniqueEmailMatch(repositories.usersRepository.manager.getRepository(Collaborator), user.email)
  }
  const canViewRequest = (request: PartRequest | MissingItemRequest | undefined) => Boolean(request && (
    user.role === UserRole.InventoryManager
      ? canViewDivision(request.collaborator?.division, user)
      : emailKey(request.collaborator?.email) === emailKey(user.email)
  ))
  const partsById = new Map(partRequests.map(request => [request.id, request]))
  const missingById = new Map(missingRequests.map(request => [request.id, request]))
  const purchasesById = new Map(purchases.map(purchase => [purchase.id, purchase]))
  return notifications.filter(item => {
    if (["PartRequests", "MyPartRequests"].includes(item.targetSection || "")) {
      const request = partsById.get(item.targetId!)
      return canViewRequest(request) && Boolean(request && canViewPart(request.part, user))
    }
    if (["MissingItemRequests", "MyMissingItemRequests"].includes(item.targetSection || "")) {
      return canViewRequest(missingById.get(item.targetId!))
    }
    if (item.targetPage === "Purchase") {
      const purchase = purchasesById.get(item.targetId!)
      return user.role === UserRole.InventoryManager && Boolean(purchase && canViewDivision(purchase.division, user))
    }
    return item.type !== NotificationType.UserVerificationPending
  })
}

export async function getWorkflowCounts(user: AuthenticatedUser, repositories: WorkflowRepositories) {
  let partRequests: PartRequest[] = []
  let missingRequests: MissingItemRequest[] = []

  if (user.role === UserRole.Admin) {
    // These counts have no per-record authorization predicate for Admin.
    const [verifications, requestCounts, missing, pending] = await Promise.all([
      repositories.usersRepository.countBy({ emailVerificationStatus: EmailVerificationStatus.Pending }),
      repositories.partRequestsRepository.createQueryBuilder("request")
        .select('COUNT(*) FILTER (WHERE request.status = :pending)', "pending")
        .addSelect('COUNT(*) FILTER (WHERE request.status = :returnPending)', "returns")
        .where("request.status IN (:...statuses)", { statuses: [RequestStatus.Pending, RequestStatus.ReturnPending] })
        .setParameters({ pending: RequestStatus.Pending, returnPending: RequestStatus.ReturnPending })
        .getRawOne<{ pending: string; returns: string }>(),
      repositories.missingItemRequestsRepository.countBy({ status: RequestStatus.Pending }),
      repositories.purchasesRepository.countBy({ status: PurchaseStatus.Pending }),
    ])
    return {
      pendingUserVerifications: verifications,
      pendingPartRequests: Number(requestCounts?.pending ?? 0),
      pendingMissingItemRequests: missing,
      pendingPurchaseRequests: pending,
      pendingReturnConfirmations: Number(requestCounts?.returns ?? 0),
    }
  } else if (user.role === UserRole.InventoryManager) {
    ;[partRequests, missingRequests] = await Promise.all([
      repositories.partRequestsRepository.find({
        where: [
          { status: RequestStatus.Pending },
          { status: RequestStatus.ReturnPending },
        ],
        relations: { collaborator: true, part: true },
        select: { id: true, status: true, collaborator: { id: true, division: true }, part: { id: true, assignedDivision: true } },
      }),
      repositories.missingItemRequestsRepository.find({
        where: { status: RequestStatus.Pending },
        relations: { collaborator: true },
        select: { id: true, collaborator: { id: true, division: true } },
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
    pendingUserVerifications: 0,
    pendingPartRequests: partRequests.filter(
      (request) => request.status === RequestStatus.Pending
    ).length,
    pendingMissingItemRequests: missingRequests.length,
    pendingPurchaseRequests: 0,
    pendingReturnConfirmations: partRequests.filter(
      (request) => request.status === RequestStatus.ReturnPending
    ).length,
  }
}

export function buildNotificationSummary(
  items: Notification[],
  counts: Awaited<ReturnType<typeof getWorkflowCounts>>,
  unreadCounts?: { total: number; actionable: number }
) {
  const unreadItems = unreadCounts ? [] : items.filter((item) => !item.isRead)
  const totalUnread = unreadCounts?.total ?? unreadItems.length
  const actionable = unreadCounts?.actionable ?? unreadItems.filter(item => item.isActionable).length
  const informationalUpdates = totalUnread - actionable

  return {
    totalUnread,
    counts: {
      ...counts,
      unread: totalUnread,
      actionable,
      pendingRequests:
        counts.pendingPartRequests + counts.pendingMissingItemRequests,
      pendingPurchases: counts.pendingPurchaseRequests,
      pendingReturns: counts.pendingReturnConfirmations,
      informationalUpdates,
    },
    ...counts,
    informationalUpdates,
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
