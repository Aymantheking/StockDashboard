import { emailKey, uniqueEmailMatch } from "../../common/email-identity"
import { inventoryTransaction } from "../../common/inventory-transaction"
import { Injectable, NotFoundException } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { EntityManager, In, Repository } from "typeorm"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { canViewDivision, canViewPart } from "../../common/division-access"
import { Collaborator, Division } from "../collaborators/collaborator.entity"
import { MissingItemRequest } from "../missing-item-requests/missing-item-request.entity"
import { Purchase, PurchaseStatus } from "../purchases/purchase.entity"
import { PartRequest, RequestStatus } from "../requests/part-request.entity"
import {
  EmailVerificationStatus,
  User,
  UserRole,
} from "../users/user.entity"
import { Notification, NotificationType } from "./notification.entity"

export type CreateNotificationInput = {
  title: string
  message: string
  type: NotificationType
  targetPage: string
  targetSection?: string | null
  targetId?: number | null
  isActionable?: boolean
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationsRepository: Repository<Notification>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(PartRequest)
    private readonly partRequestsRepository: Repository<PartRequest>,
    @InjectRepository(MissingItemRequest)
    private readonly missingItemRequestsRepository: Repository<MissingItemRequest>,
    @InjectRepository(Purchase)
    private readonly purchasesRepository: Repository<Purchase>
  ) {}

  withManager(manager: EntityManager) {
    return new NotificationsService(manager.getRepository(Notification), manager.getRepository(User), manager.getRepository(PartRequest), manager.getRepository(MissingItemRequest), manager.getRepository(Purchase))
  }

  async findAll(user: AuthenticatedUser) {
    const notifications = await this.notificationsRepository.find({
      where: { recipientUserId: user.id },
      order: { isRead: "ASC", createdAt: "DESC" },
    })
    if (user.role === UserRole.Admin) return notifications

    // Recipients may have changed division or role since delivery. Check the
    // current record as well as recipient ownership before returning messages.
    const partIds = notifications.filter(item => ["PartRequests", "MyPartRequests"].includes(item.targetSection || "")).map(item => item.targetId!)
    const missingIds = notifications.filter(item => ["MissingItemRequests", "MyMissingItemRequests"].includes(item.targetSection || "")).map(item => item.targetId!)
    const purchaseIds = notifications.filter(item => item.targetPage === "Purchase").map(item => item.targetId!)
    const [partRequests, missingRequests, purchases] = await Promise.all([
      partIds.length ? this.partRequestsRepository.find({ where: { id: In(partIds) }, relations: { collaborator: true, part: true } }) : [],
      missingIds.length ? this.missingItemRequestsRepository.find({ where: { id: In(missingIds) }, relations: { collaborator: true } }) : [],
      purchaseIds.length ? this.purchasesRepository.find({ where: { id: In(purchaseIds) } }) : [],
    ])
    if (user.role !== UserRole.InventoryManager && (partIds.length || missingIds.length)) {
      await uniqueEmailMatch(this.usersRepository.manager.getRepository(Collaborator), user.email)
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

  async getSummary(user: AuthenticatedUser) {
    if (user.role === UserRole.Admin) {
      await this.createPendingPurchaseReminders()
    }

    const [items, counts] = await Promise.all([
      this.findAll(user),
      this.getWorkflowCounts(user),
    ])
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
      items: items.slice(0, 50).map((item) => this.toResponse(item)),
    }
  }

  async markRead(id: number, user: AuthenticatedUser) {
    const notification = await this.findOwned(id, user.id)
    notification.isRead = true
    await this.notificationsRepository.save(notification)
    return this.getSummary(user)
  }

  async markAllRead(user: AuthenticatedUser) {
    await this.notificationsRepository.update(
      { recipientUserId: user.id, isRead: false },
      { isRead: true }
    )
    return this.getSummary(user)
  }

  async remove(id: number, user: AuthenticatedUser) {
    const notification = await this.findOwned(id, user.id)
    await this.notificationsRepository.remove(notification)
    return this.getSummary(user)
  }

  async clearRead(user: AuthenticatedUser) {
    await this.notificationsRepository.delete({
      recipientUserId: user.id,
      isRead: true,
    })
    return this.getSummary(user)
  }

  async notifyAdmins(input: CreateNotificationInput, excludeUserId?: number) {
    const admins = await this.usersRepository.find({
      where: { role: UserRole.Admin },
    })
    return this.createForUsers(
      admins.filter((admin) => admin.id !== excludeUserId).map((admin) => admin.id),
      input
    )
  }

  async notifyManagersAndAdmins(
    division: Division,
    input: CreateNotificationInput
  ) {
    const users = await this.usersRepository.find()
    const recipientIds = users
      .filter(
        (user) =>
          user.role === UserRole.Admin ||
          (user.role === UserRole.InventoryManager &&
            (user.managedDivision || user.division) === division)
      )
      .map((user) => user.id)

    return this.createForUsers(recipientIds, input)
  }

  async notifyUser(userId: number, input: CreateNotificationInput) {
    return this.createForUsers([userId], input)
  }

  async notifyCollaboratorEmail(
    email: string | undefined,
    input: CreateNotificationInput
  ) {
    if (!email) {
      return []
    }

    await uniqueEmailMatch(this.usersRepository.manager.getRepository(Collaborator), email)
    const user = await uniqueEmailMatch(this.usersRepository, email)

    return user ? this.createForUsers([user.id], input) : []
  }

  async notifyCollaboratorForReceivedPurchase(purchase: Purchase) {
    const requests = await this.missingItemRequestsRepository.find({
      relations: { collaborator: true },
    })
    const reference = purchase.reference.trim().toLowerCase()
    const itemName = purchase.itemName.trim().toLowerCase()
    const matches = requests.filter(
      (request) =>
        request.status === RequestStatus.Approved &&
        request.collaborator?.division === purchase.division &&
        ((reference &&
          request.reference?.trim().toLowerCase() === reference) ||
          request.itemName.trim().toLowerCase() === itemName)
    )

    for (const request of matches) {
      await this.notifyCollaboratorEmail(request.collaborator?.email, {
        title: "Requested item received",
        message: `${purchase.itemName} has been received and is available.`,
        type: NotificationType.PurchaseRequestReceived,
        targetPage: "My Requests",
        targetSection: "MyMissingItemRequests",
        targetId: request.id,
      })
    }
  }

  async resolveActionable(targetPage: string, targetId: number) {
    await this.notificationsRepository.update(
      { targetPage, targetId, isActionable: true },
      { isActionable: false }
    )
  }

  private async createForUsers(
    userIds: number[],
    input: CreateNotificationInput
  ) {
    const uniqueIds = [...new Set(userIds)]
    if (uniqueIds.length === 0) {
      return []
    }

    return this.notificationsRepository.save(
      uniqueIds.map((recipientUserId) =>
        this.notificationsRepository.create({
          recipientUserId,
          title: input.title,
          message: input.message,
          type: input.type,
          targetPage: input.targetPage,
          targetSection: input.targetSection || null,
          targetId: input.targetId || null,
          isActionable: input.isActionable || false,
        })
      )
    )
  }

  private inInventoryTransaction = false

  private async createPendingPurchaseReminders(): Promise<void> {
    if (!this.inInventoryTransaction) return inventoryTransaction(this.purchasesRepository.manager, async manager => {
      const service = this.withManager(manager)
      service.inInventoryTransaction = true
      return service.createPendingPurchaseReminders()
    })
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000)
    const purchases = await this.purchasesRepository.find({
      where: { status: PurchaseStatus.Pending },
    })

    for (const purchase of purchases) {
      if (
        purchase.createdAt > cutoff ||
        (purchase.lastReminderAt && purchase.lastReminderAt > cutoff)
      ) {
        continue
      }

      await this.notifyAdmins({
        title: "Pending purchase reminder",
        message: `Purchase request for ${purchase.itemName} is still pending approval.`,
        type: NotificationType.PurchaseReminder,
        targetPage: "Purchase",
        targetSection: "PurchaseRequests",
        targetId: purchase.id,
        isActionable: true,
      })
      purchase.lastReminderAt = new Date()
      await this.purchasesRepository.save(purchase)
    }
  }

  private async getWorkflowCounts(user: AuthenticatedUser) {
    let pendingUserVerifications = 0
    let partRequests: PartRequest[] = []
    let missingRequests: MissingItemRequest[] = []
    let pendingPurchaseRequests = 0

    if (user.role === UserRole.Admin) {
      ;[pendingUserVerifications, partRequests, missingRequests, pendingPurchaseRequests] =
        await Promise.all([
          this.usersRepository.count({
            where: {
              emailVerificationStatus: EmailVerificationStatus.Pending,
            },
          }),
          this.partRequestsRepository.find({
            where: [
              { status: RequestStatus.Pending },
              { status: RequestStatus.ReturnPending },
            ],
            relations: { collaborator: true },
          }),
          this.missingItemRequestsRepository.find({
            where: { status: RequestStatus.Pending },
            relations: { collaborator: true },
          }),
          this.purchasesRepository.count({
            where: { status: PurchaseStatus.Pending },
          }),
        ])
    } else if (user.role === UserRole.InventoryManager) {
      ;[partRequests, missingRequests] = await Promise.all([
        this.partRequestsRepository.find({
          where: [
            { status: RequestStatus.Pending },
            { status: RequestStatus.ReturnPending },
          ],
          relations: { collaborator: true, part: true },
        }),
        this.missingItemRequestsRepository.find({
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

  private async findOwned(id: number, userId: number) {
    const notification = await this.notificationsRepository.findOne({
      where: { id, recipientUserId: userId },
    })
    if (!notification) {
      throw new NotFoundException("Notification not found")
    }
    return notification
  }

  private toResponse(notification: Notification) {
    return {
      ...notification,
      id: String(notification.id),
      description: notification.message,
      actionable: notification.isActionable,
    }
  }
}
