import { buildNotificationSummary, getWorkflowCounts, visibleWorkflowNotifications } from "./notification-workflow-summary"
import { sendPendingPurchaseReminders } from "./purchase-reminders"
import { notificationEntities, CreateNotificationInput } from "./notification-input"
import { uniqueEmailMatch } from "../../common/email-identity"
import { inventoryTransaction } from "../../common/inventory-transaction"
import { Injectable, NotFoundException } from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { EntityManager, Repository } from "typeorm"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { Collaborator, Division } from "../collaborators/collaborator.entity"
import { MissingItemRequest } from "../missing-item-requests/missing-item-request.entity"
import { Purchase } from "../purchases/purchase.entity"
import { PartRequest, RequestStatus } from "../requests/part-request.entity"
import {
  User,
  UserRole,
} from "../users/user.entity"
import { Notification, NotificationType } from "./notification.entity"

export type { CreateNotificationInput } from "./notification-input"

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
      order: { isRead: "ASC", createdAt: "DESC", id: "ASC" },
    })
    return visibleWorkflowNotifications(notifications, user, {
      usersRepository: this.usersRepository,
      partRequestsRepository: this.partRequestsRepository,
      missingItemRequestsRepository: this.missingItemRequestsRepository,
      purchasesRepository: this.purchasesRepository,
    })
  }

  async getSummary(user: AuthenticatedUser) {
    const admin = user.role === UserRole.Admin
    if (admin) await this.createPendingPurchaseReminders()

    const [summaryItems, counts] = await Promise.all([
      admin ? this.readAdminSummaryItems(user.id) : this.findAll(user).then(items => ({ items, unreadCounts: undefined })),
      getWorkflowCounts(user, {
        usersRepository: this.usersRepository,
        partRequestsRepository: this.partRequestsRepository,
        missingItemRequestsRepository: this.missingItemRequestsRepository,
        purchasesRepository: this.purchasesRepository,
      }),
    ])
    return buildNotificationSummary(summaryItems.items, counts, summaryItems.unreadCounts)
  }

  private async readAdminSummaryItems(userId: number) {
    // Window counts and the limited page use the same PostgreSQL statement snapshot.
    const { raw, entities } = await this.notificationsRepository.createQueryBuilder("notification")
      .addSelect('COUNT(*) FILTER (WHERE notification."isRead" = false) OVER ()', "unread_total")
      .addSelect('COUNT(*) FILTER (WHERE notification."isRead" = false AND notification."isActionable" = true) OVER ()', "unread_actionable")
      .where({ recipientUserId: userId })
      .orderBy("notification.isRead", "ASC")
      .addOrderBy("notification.createdAt", "DESC")
      .addOrderBy("notification.id", "ASC")
      .limit(50)
      .getRawAndEntities<{ unread_total: string; unread_actionable: string }>()
    return {
      items: entities,
      unreadCounts: { total: Number(raw[0]?.unread_total ?? 0), actionable: Number(raw[0]?.unread_actionable ?? 0) },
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
    const notifications = notificationEntities(this.notificationsRepository, userIds, input)
    if (!notifications.length) return []
    return this.notificationsRepository.save(notifications)
  }

  private inInventoryTransaction = false

  private async createPendingPurchaseReminders(): Promise<void> {
    if (!this.inInventoryTransaction) return inventoryTransaction(this.purchasesRepository.manager, async manager => {
      const service = this.withManager(manager)
      service.inInventoryTransaction = true
      return service.createPendingPurchaseReminders()
    })
    await sendPendingPurchaseReminders(this.purchasesRepository, input => this.notifyAdmins(input))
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
}
