import { uniqueEmailMatch, emailKey } from "../../common/email-identity"
import { inventoryTransaction } from "../../common/inventory-transaction"
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { Repository } from "typeorm"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { assertCanManageDivision, assertCanViewPart, assertPartForDivision, canViewDivision, userDivision } from "../../common/division-access"
import { Part } from "../parts/part.entity"
import {
  Collaborator,
  CollaboratorGroup,
  Division,
} from "../collaborators/collaborator.entity"
import { RequestStatus } from "../requests/part-request.entity"
import { NotificationType } from "../notifications/notification.entity"
import { NotificationsService } from "../notifications/notifications.service"
import { UserRole } from "../users/user.entity"
import {
  Purchase,
  PurchasePriority,
  PurchaseStatus,
} from "../purchases/purchase.entity"
import { MissingItemRequest } from "./missing-item-request.entity"

type CreateMissingItemRequestInput = {
  partId?: number
  itemName: string
  category: string
  manufacturer?: string
  reference?: string
  quantityNeeded: number
  reason: string
  neededDate: string
}

@Injectable()
export class MissingItemRequestsService {
  private inInventoryTransaction = false

  private transaction<T>(work: (service: MissingItemRequestsService) => Promise<T>): Promise<T> {
    return inventoryTransaction(this.missingItemRequestsRepository.manager, async manager => {
      const service = new MissingItemRequestsService(manager.getRepository(MissingItemRequest), manager.getRepository(Collaborator), manager.getRepository(Purchase), this.notificationsService.withManager(manager), manager.getRepository(Part))
      service.inInventoryTransaction = true
      return work(service)
    })
  }

  constructor(
    @InjectRepository(MissingItemRequest)
    private readonly missingItemRequestsRepository: Repository<MissingItemRequest>,
    @InjectRepository(Collaborator)
    private readonly collaboratorsRepository: Repository<Collaborator>,
    @InjectRepository(Purchase)
    private readonly purchasesRepository: Repository<Purchase>,
    private readonly notificationsService: NotificationsService,
    @InjectRepository(Part)
    private readonly partsRepository: Repository<Part>
  ) {}

  async findAll(user: AuthenticatedUser) {
    const requests = await this.missingItemRequestsRepository.find({
      relations: { collaborator: true },
      order: { id: "DESC" },
    })

    if (user.role === UserRole.Admin) {
      return requests
    }

    return requests.filter((request) => this.isInManagedDivision(request, user))
  }

  async findMyRequests(user: AuthenticatedUser): Promise<MissingItemRequest[]> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.findMyRequests(user))
    const collaborator = await this.findOrCreateCollaboratorForUser(user)

    return this.missingItemRequestsRepository.find({
      where: { collaboratorId: collaborator.id },
      relations: { collaborator: true },
      order: { id: "DESC" },
    })
  }

  async create(input: CreateMissingItemRequestInput, user: AuthenticatedUser): Promise<MissingItemRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.create(input, user))
    this.validateCreateInput(input)
    const collaborator = await this.findOrCreateCollaboratorForUser(user)
    if (input.partId !== undefined && input.partId !== null) {
      await this.assertAccessiblePart(input.partId, collaborator.division, user)
    }
    const request = this.missingItemRequestsRepository.create({
      collaboratorId: collaborator.id,
      partId: input.partId || null,
      itemName: input.itemName.trim(),
      category: input.category,
      manufacturer: input.manufacturer?.trim() || "",
      reference: input.reference?.trim() || "",
      quantityNeeded: input.quantityNeeded,
      reason: input.reason.trim(),
      neededDate: input.neededDate,
      status: RequestStatus.Pending,
      managerComment: "",
    })

    const savedRequest = await this.missingItemRequestsRepository.save(request)
    await this.notificationsService.notifyManagersAndAdmins(
      collaborator.division,
      {
        title: "New missing item request",
        message: `${collaborator.name} requested ${savedRequest.itemName}.`,
        type: NotificationType.MissingItemRequestCreated,
        targetPage: "Requests",
        targetSection: "MissingItemRequests",
        targetId: savedRequest.id,
        isActionable: true,
      }
    )
    return savedRequest
  }

  async approve(id: number, managerComment = "", user: AuthenticatedUser): Promise<MissingItemRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.approve(id, managerComment, user))
    const request = await this.findOne(id)
    this.assertCanManageRequest(request, user)
    if (request.partId) {
      await this.assertAccessiblePart(request.partId, request.collaborator.division, user)
    }

    if (request.status !== RequestStatus.Pending) {
      throw new BadRequestException("only pending requests can be approved")
    }

    request.status = RequestStatus.Approved
    request.managerComment = managerComment

    const savedRequest = await this.missingItemRequestsRepository.save(request)
    const purchase = await this.createPurchaseFromApprovedMissingItem(
      savedRequest,
      user
    )
    await this.notificationsService.resolveActionable("Requests", request.id)
    await this.notificationsService.notifyAdmins(
      {
        title: "New purchase request",
        message: `New purchase request from ${user.name || user.email}`,
        type: NotificationType.PurchaseRequestCreated,
        targetPage: "Purchase",
        targetSection: "PurchaseRequests",
        targetId: purchase.id,
        isActionable: true,
      },
      user.id
    )
    await this.notificationsService.notifyCollaboratorEmail(
      request.collaborator?.email,
      {
        title: "Missing item request approved",
        message: "Your missing item request was approved",
        type: NotificationType.MissingItemRequestApproved,
        targetPage: "My Requests",
        targetSection: "MyMissingItemRequests",
        targetId: request.id,
      }
    )
    return savedRequest
  }

  async reject(id: number, managerComment = "", user: AuthenticatedUser): Promise<MissingItemRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.reject(id, managerComment, user))
    const request = await this.findOne(id)
    this.assertCanManageRequest(request, user)

    if (request.status !== RequestStatus.Pending) {
      throw new BadRequestException("only pending requests can be rejected")
    }

    request.status = RequestStatus.Rejected
    request.managerComment = managerComment

    const savedRequest = await this.missingItemRequestsRepository.save(request)
    await this.notificationsService.resolveActionable("Requests", request.id)
    await this.notificationsService.notifyCollaboratorEmail(
      request.collaborator?.email,
      {
        title: "Missing item request rejected",
        message: "Your missing item request was rejected",
        type: NotificationType.MissingItemRequestRejected,
        targetPage: "My Requests",
        targetSection: "MyMissingItemRequests",
        targetId: request.id,
      }
    )
    return savedRequest
  }

  private async createPurchaseFromApprovedMissingItem(
    request: MissingItemRequest,
    user: AuthenticatedUser
  ) {
    const purchase = this.purchasesRepository.create({
      itemName: request.itemName,
      category: request.category,
      manufacturer: request.manufacturer || "",
      reference: request.reference || "",
      quantity: request.quantityNeeded,
      reason: request.reason,
      priority: PurchasePriority.Medium,
      status: PurchaseStatus.Pending,
      requestedById: user.id,
      sourcePartId: request.partId || null,
      sourceMissingItemRequestId: request.id,
      division: request.collaborator.division,
      supplierName: "",
      supplierContact: "",
      unitPrice: 0,
      totalPrice: 0,
      expectedArrivalDate: null,
      receivedDate: null,
      adminComment: "",
      lastReminderAt: null,
    })

    return this.purchasesRepository.save(purchase)
  }

  private async findOne(id: number) {
    const request = await this.missingItemRequestsRepository.findOne({
      where: { id },
      relations: { collaborator: true },
    })

    if (!request) {
      throw new NotFoundException(`Missing item request with id ${id} not found`)
    }

    return request
  }

  private assertCanManageRequest(
    request: MissingItemRequest,
    user: AuthenticatedUser
  ) {
    assertCanManageDivision(request.collaborator?.division, user)
  }

  private isInManagedDivision(
    request: MissingItemRequest,
    user: AuthenticatedUser
  ) {
    return user.role === UserRole.InventoryManager && canViewDivision(request.collaborator?.division, user)
  }

  private validateCreateInput(input: CreateMissingItemRequestInput) {
    if (!input.itemName?.trim()) {
      throw new BadRequestException("itemName is required")
    }

    if (!input.category?.trim()) {
      throw new BadRequestException("category is required")
    }

    if (!Number.isInteger(input.quantityNeeded) || input.quantityNeeded <= 0) {
      throw new BadRequestException("quantityNeeded must be greater than 0")
    }

    if (!input.reason?.trim()) {
      throw new BadRequestException("reason is required")
    }

    if (!input.neededDate) {
      throw new BadRequestException("neededDate is required")
    }

    if (this.isPastDate(input.neededDate)) {
      throw new BadRequestException("Date cannot be in the past")
    }
  }

  private isPastDate(value?: string) {
    if (!value) {
      return false
    }

    return value < new Date().toISOString().slice(0, 10)
  }

  private async findOrCreateCollaboratorForUser(user: AuthenticatedUser) {
    const division = this.requireDivision(user)
    const existingCollaborator = await uniqueEmailMatch(this.collaboratorsRepository, user.email)

    if (existingCollaborator) {
      if (existingCollaborator.division !== division) throw new ForbiddenException("Account and employee division differ; contact Admin")
      return existingCollaborator
    }

    const collaborator = this.collaboratorsRepository.create({
      name: user.name || user.email,
      email: emailKey(user.email),
      division,
      group: (user.group as CollaboratorGroup) || CollaboratorGroup.Group1,
      role: user.role || UserRole.Collaborator,
    })

    return this.collaboratorsRepository.save(collaborator)
  }

  private requireDivision(user: AuthenticatedUser): Division {
    if (user.role === UserRole.Admin) return Division.Admin
    const division = userDivision(user)
    if (!division) throw new ForbiddenException("A valid division assignment is required")
    return division
  }

  private async assertAccessiblePart(id: number, division: Division, user: AuthenticatedUser) {
    if (!Number.isInteger(id)) throw new BadRequestException("partId must be an integer")
    const part = await this.partsRepository.findOne({ where: { id } })
    if (!part) throw new NotFoundException("Inventory part not found")
    assertCanViewPart(part, user)
    assertPartForDivision(part, division)
  }
}
