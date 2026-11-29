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
import { assertCanManageDivision, assertCanViewPart, assertPartForDivision, canViewDivision, canViewPart, userDivision } from "../../common/division-access"
import {
  Collaborator,
  CollaboratorGroup,
  Division,
} from "../collaborators/collaborator.entity"
import { RatingHistory } from "../collaborators/rating-history.entity"
import { Part } from "../parts/part.entity"
import { NotificationType } from "../notifications/notification.entity"
import { NotificationsService } from "../notifications/notifications.service"
import { SettingsService } from "../settings/settings.service"
import { UserRole } from "../users/user.entity"
import { PartRequest, RequestStatus, RequestType } from "./part-request.entity"

type CreateRequestInput = {
  collaboratorId?: number
  partId: number
  quantity: number
  requestType: RequestType
  reason: string
  expectedReturnDate?: string
  usageDate?: string
  startDate?: string
  dueDate?: string
}

type DeclareReturnInput = {
  goodQuantity: number
  damagedQuantity: number
  comment?: string
}

type ConfirmReturnInput = {
  confirmedGoodQuantity: number
  confirmedDamagedQuantity: number
  managerComment?: string
}

@Injectable()
export class RequestsService {
  private inInventoryTransaction = false

  private transaction<T>(work: (service: RequestsService) => Promise<T>): Promise<T> {
    return inventoryTransaction(this.requestsRepository.manager, async manager => {
      const service = new RequestsService(manager.getRepository(PartRequest), manager.getRepository(Part), manager.getRepository(Collaborator), manager.getRepository(RatingHistory), this.notificationsService.withManager(manager), this.settingsService.withManager(manager))
      service.inInventoryTransaction = true
      return work(service)
    })
  }

  constructor(
    @InjectRepository(PartRequest)
    private readonly requestsRepository: Repository<PartRequest>,
    @InjectRepository(Part)
    private readonly partsRepository: Repository<Part>,
    @InjectRepository(Collaborator)
    private readonly collaboratorsRepository: Repository<Collaborator>,
    @InjectRepository(RatingHistory)
    private readonly ratingHistoryRepository: Repository<RatingHistory>,
    private readonly notificationsService: NotificationsService,
    private readonly settingsService: SettingsService
  ) {}

  async findAll(user: AuthenticatedUser) {
    const requests = await this.requestsRepository.find({
      relations: { collaborator: true, part: true },
      order: { id: "DESC" },
    })

    if (user.role === UserRole.Admin) {
      return requests
    }

    return requests.filter((request) => this.isInManagedDivision(request, user) && canViewPart(request.part, user))
  }

  async findMyRequests(user: AuthenticatedUser): Promise<(Omit<PartRequest, "part"> & { part?: Part })[]> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.findMyRequests(user))
    const collaborator = await this.findOrCreateCollaboratorForUser(user)

    const requests = await this.requestsRepository.find({
      where: { collaboratorId: collaborator.id },
      relations: { collaborator: true, part: true },
      order: { id: "DESC" },
    })
    return requests.map(request => canViewPart(request.part, user) ? request : { ...request, part: undefined })
  }

  async create(input: CreateRequestInput, user: AuthenticatedUser): Promise<PartRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.create(input, user))
    this.validateCreateInput(input)

    const collaborator = await this.resolveCollaborator(input, user)
    const part = await this.findPart(input.partId)
    assertCanViewPart(part, user)
    if (user.role !== UserRole.Collaborator) {
      assertCanManageDivision(collaborator.division, user)
    }
    assertPartForDivision(part, collaborator.division)

    if (input.quantity > part.availableQuantity) {
      throw new BadRequestException("cannot request more than available quantity")
    }

    const request = this.requestsRepository.create({
      collaboratorId: collaborator.id,
      partId: part.id,
      quantity: input.quantity,
      requestType: input.requestType,
      reason: input.reason.trim(),
      expectedReturnDate: this.getExpectedReturnDate(input),
      usageDate: input.requestType === RequestType.Reservation ? input.usageDate : null,
      startDate: input.requestType === RequestType.Borrow ? input.startDate : null,
      dueDate: input.requestType === RequestType.Borrow ? input.dueDate : null,
      status: RequestStatus.Pending,
      managerComment: "",
    })

    const savedRequest = await this.requestsRepository.save(request)
    await this.notificationsService.notifyManagersAndAdmins(
      collaborator.division,
      {
        title: "New part request",
        message: `${collaborator.name} requested ${part.name}.`,
        type: NotificationType.PartRequestCreated,
        targetPage: "Requests",
        targetSection: "PartRequests",
        targetId: savedRequest.id,
        isActionable: true,
      }
    )
    return savedRequest
  }

  async approve(id: number, managerComment = "", user: AuthenticatedUser): Promise<PartRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.approve(id, managerComment, user))
    const request = await this.findOne(id)
    this.assertCanManageRequest(request, user)

    if (request.status !== RequestStatus.Pending) {
      throw new BadRequestException("only pending requests can be approved")
    }

    const part = await this.findPart(request.partId)
    assertCanViewPart(part, user)
    assertPartForDivision(part, request.collaborator.division)

    if (request.quantity > part.availableQuantity) {
      throw new BadRequestException("cannot approve more than available quantity")
    }

    part.availableQuantity -= request.quantity
    if (request.requestType === RequestType.Reservation) {
      part.reservedQuantity += request.quantity
    } else {
      part.borrowedQuantity += request.quantity
    }
    this.syncLegacyPartFields(part)
    await this.partsRepository.save(part)

    request.status =
      request.requestType === RequestType.Reservation
        ? RequestStatus.Reserved
        : RequestStatus.Borrowed
    request.managerComment = managerComment

    const savedRequest = await this.requestsRepository.save(request)
    await this.notificationsService.resolveActionable("Requests", request.id)
    await this.notificationsService.notifyCollaboratorEmail(
      request.collaborator?.email,
      {
        title: "Request approved",
        message: `Your request for ${request.part?.name || "a part"} was approved.`,
        type: NotificationType.PartRequestApproved,
        targetPage: "My Requests",
        targetSection: "MyPartRequests",
        targetId: request.id,
      }
    )
    return savedRequest
  }

  async reject(id: number, managerComment = "", user: AuthenticatedUser): Promise<PartRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.reject(id, managerComment, user))
    const request = await this.findOne(id)
    this.assertCanManageRequest(request, user)

    if (request.status !== RequestStatus.Pending) {
      throw new BadRequestException("only pending requests can be rejected")
    }

    request.status = RequestStatus.Rejected
    request.managerComment = managerComment

    const savedRequest = await this.requestsRepository.save(request)
    await this.notificationsService.resolveActionable("Requests", request.id)
    await this.notificationsService.notifyCollaboratorEmail(
      request.collaborator?.email,
      {
        title: "Request rejected",
        message: `Your request for ${request.part?.name || "a part"} was rejected.${managerComment ? ` ${managerComment}` : ""}`,
        type: NotificationType.PartRequestRejected,
        targetPage: "My Requests",
        targetSection: "MyPartRequests",
        targetId: request.id,
      }
    )
    return savedRequest
  }

  async returnRequest(id: number, managerComment = "", user: AuthenticatedUser): Promise<PartRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.returnRequest(id, managerComment, user))
    const request = await this.findOne(id)
    this.assertCanManageRequest(request, user)

    if (
      request.status === RequestStatus.Returned ||
      request.status === RequestStatus.Damaged
    ) {
      throw new BadRequestException("request has already been returned")
    }

    if (
      request.status !== RequestStatus.Reserved &&
      request.status !== RequestStatus.Borrowed
    ) {
      throw new BadRequestException("only reserved or borrowed requests can be returned")
    }

    const part = await this.findPart(request.partId)
    if (request.status === RequestStatus.Reserved) {
      this.releaseTrackedQuantity(part, "reservedQuantity", request.quantity)
    } else {
      this.releaseTrackedQuantity(part, "borrowedQuantity", request.quantity)
    }
    part.availableQuantity += request.quantity
    this.recalculateTotalQuantity(part)
    await this.partsRepository.save(part)

    request.status = RequestStatus.Returned
    request.managerComment = managerComment || request.managerComment
    request.returnDeclaredAt = request.returnDeclaredAt || new Date()
    request.returnConfirmedAt = new Date()
    request.confirmedGoodQuantity = request.quantity
    request.confirmedDamagedQuantity = 0
    await this.applyReturnRatingRule(request, user)

    const savedRequest = await this.requestsRepository.save(request)
    await this.notificationsService.notifyCollaboratorEmail(
      request.collaborator?.email,
      {
        title: "Return confirmed",
        message: `Your return for ${request.part?.name || "a part"} was confirmed.`,
        type: NotificationType.ReturnConfirmed,
        targetPage: "My Requests",
        targetSection: "MyPartRequests",
        targetId: request.id,
      }
    )
    return savedRequest
  }

  async declareReturn(
    id: number,
    input: DeclareReturnInput,
    user: AuthenticatedUser
  ): Promise<PartRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.declareReturn(id, input, user))
    const request = await this.findOne(id)
    assertCanViewPart(request.part, user)

    if (user.role === UserRole.Collaborator) {
      const collaborator = await this.findOrCreateCollaboratorForUser(user)
      if (request.collaboratorId !== collaborator.id) {
        throw new ForbiddenException("you can only declare your own returns")
      }
    } else {
      this.assertCanManageRequest(request, user)
    }

    if (
      request.status !== RequestStatus.Reserved &&
      request.status !== RequestStatus.Borrowed
    ) {
      throw new BadRequestException("only active requests can be declared returned")
    }

    this.validateReturnQuantities(
      input.goodQuantity,
      input.damagedQuantity,
      request.quantity,
      input.comment
    )

    request.status = RequestStatus.ReturnPending
    request.returnDeclaredAt = new Date()
    request.returnGoodQuantity = input.goodQuantity
    request.returnDamagedQuantity = input.damagedQuantity
    request.returnComment = input.comment?.trim() || ""

    const savedRequest = await this.requestsRepository.save(request)
    await this.notificationsService.notifyManagersAndAdmins(
      request.collaborator.division,
      {
        title: "Return confirmation required",
        message: `${request.collaborator.name} declared ${request.part?.name || "a part"} returned.`,
        type: NotificationType.ReturnDeclared,
        targetPage: "Requests",
        targetSection: "PartRequests",
        targetId: request.id,
        isActionable: true,
      }
    )
    return savedRequest
  }

  async confirmReturn(
    id: number,
    input: ConfirmReturnInput,
    user: AuthenticatedUser
  ): Promise<PartRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.confirmReturn(id, input, user))
    const request = await this.findOne(id)
    this.assertCanManageRequest(request, user)

    if (request.status !== RequestStatus.ReturnPending) {
      throw new BadRequestException("only return pending requests can be confirmed")
    }

    this.validateReturnQuantities(
      input.confirmedGoodQuantity,
      input.confirmedDamagedQuantity,
      request.quantity,
      input.managerComment
    )

    const part = await this.findPart(request.partId)
    if (request.requestType === RequestType.Reservation) {
      this.releaseTrackedQuantity(part, "reservedQuantity", request.quantity)
    } else {
      this.releaseTrackedQuantity(part, "borrowedQuantity", request.quantity)
    }
    part.availableQuantity += input.confirmedGoodQuantity
    part.damagedQuantity += input.confirmedDamagedQuantity
    this.recalculateTotalQuantity(part)
    await this.partsRepository.save(part)

    request.returnConfirmedAt = new Date()
    request.confirmedGoodQuantity = input.confirmedGoodQuantity
    request.confirmedDamagedQuantity = input.confirmedDamagedQuantity
    request.returnManagerComment = input.managerComment?.trim() || ""
    request.managerComment =
      request.returnManagerComment || request.managerComment || ""
    request.status =
      input.confirmedDamagedQuantity > 0
        ? RequestStatus.Damaged
        : RequestStatus.Returned

    await this.applyReturnRatingRule(request, user)

    const savedRequest = await this.requestsRepository.save(request)
    await this.notificationsService.resolveActionable("Requests", request.id)
    await this.notificationsService.notifyCollaboratorEmail(
      request.collaborator?.email,
      {
        title: "Return confirmed",
        message: `Your return for ${request.part?.name || "a part"} was confirmed${input.confirmedDamagedQuantity > 0 ? " with damaged items" : ""}.`,
        type: NotificationType.ReturnConfirmed,
        targetPage: "My Requests",
        targetSection: "MyPartRequests",
        targetId: request.id,
      }
    )
    return savedRequest
  }

  async markDamaged(id: number, managerComment = "", user: AuthenticatedUser): Promise<PartRequest> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.markDamaged(id, managerComment, user))
    const request = await this.findOne(id)
    this.assertCanManageRequest(request, user)

    if (
      request.status !== RequestStatus.Reserved &&
      request.status !== RequestStatus.Borrowed
    ) {
      throw new BadRequestException("only active requests can be marked damaged")
    }

    request.managerComment =
      managerComment || "Item marked damaged or lost by manager"

    const part = await this.findPart(request.partId)
    if (request.status === RequestStatus.Reserved) {
      this.releaseTrackedQuantity(part, "reservedQuantity", request.quantity)
    } else {
      this.releaseTrackedQuantity(part, "borrowedQuantity", request.quantity)
    }
    part.damagedQuantity += request.quantity
    this.recalculateTotalQuantity(part)
    await this.partsRepository.save(part)

    await this.adjustCollaboratorRating(
      request.collaborator,
      -1,
      "Damaged return: -1",
      user.email,
      request.id
    )

    request.status = RequestStatus.Damaged

    return this.requestsRepository.save(request)
  }

  private async findOne(id: number) {
    const request = await this.requestsRepository.findOne({
      where: { id },
      relations: { collaborator: true, part: true },
    })

    if (!request) {
      throw new NotFoundException(`Request with id ${id} not found`)
    }

    return request
  }

  private assertCanManageRequest(request: PartRequest, user: AuthenticatedUser) {
    assertCanManageDivision(request.collaborator?.division, user)
    assertCanViewPart(request.part, user)
  }

  private isInManagedDivision(request: PartRequest, user: AuthenticatedUser) {
    return user.role === UserRole.InventoryManager && canViewDivision(request.collaborator?.division, user)
  }

  private validateCreateInput(input: CreateRequestInput) {
    if (!Number.isInteger(input.partId)) {
      throw new BadRequestException("partId is required")
    }

    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new BadRequestException("quantity must be greater than 0")
    }

    if (!Object.values(RequestType).includes(input.requestType)) {
      throw new BadRequestException("requestType is invalid")
    }

    if (!input.reason?.trim()) {
      throw new BadRequestException("reason is required")
    }

    if (input.requestType === RequestType.Reservation && !input.usageDate) {
      throw new BadRequestException("usageDate is required for reservations")
    }

    if (input.requestType === RequestType.Reservation && this.isPastDate(input.usageDate)) {
      throw new BadRequestException("Date cannot be in the past")
    }

    if (input.requestType === RequestType.Borrow) {
      if (!input.startDate) {
        throw new BadRequestException("startDate is required for borrowing")
      }

      if (!input.dueDate) {
        throw new BadRequestException("dueDate is required for borrowing")
      }

      if (input.dueDate < input.startDate) {
        throw new BadRequestException("dueDate must be after or equal startDate")
      }

      if (this.isPastDate(input.startDate) || this.isPastDate(input.dueDate)) {
        throw new BadRequestException("Date cannot be in the past")
      }
    }
  }

  private validateReturnQuantities(
    goodQuantity: number,
    damagedQuantity: number,
    totalQuantity: number,
    comment?: string
  ) {
    if (
      !Number.isInteger(Number(goodQuantity)) ||
      !Number.isInteger(Number(damagedQuantity)) ||
      goodQuantity < 0 ||
      damagedQuantity < 0
    ) {
      throw new BadRequestException("return quantities must be zero or greater")
    }

    if (goodQuantity + damagedQuantity !== totalQuantity) {
      throw new BadRequestException(
        "good and damaged quantities must equal original quantity"
      )
    }

    if (damagedQuantity > 0 && !comment?.trim()) {
      throw new BadRequestException("comment is required for damaged returns")
    }
  }

  private isPastDate(value?: string) {
    if (!value) {
      return false
    }

    return value < new Date().toISOString().slice(0, 10)
  }

  private getExpectedReturnDate(input: CreateRequestInput) {
    if (input.requestType === RequestType.Reservation) {
      return input.usageDate
    }

    return input.dueDate
  }

  private async resolveCollaborator(
    input: CreateRequestInput,
    user: AuthenticatedUser
  ) {
    if (user.role === UserRole.Collaborator) {
      return this.findOrCreateCollaboratorForUser(user)
    }

    if (Number.isInteger(input.collaboratorId)) {
      const collaborator = await this.collaboratorsRepository.findOne({
        where: { id: input.collaboratorId },
      })

      if (!collaborator) {
        throw new NotFoundException("collaborator not found")
      }

      return collaborator
    }

    return this.findOrCreateCollaboratorForUser(user)
  }

  private async findOrCreateCollaboratorForUser(user: AuthenticatedUser) {
    const division = user.role === UserRole.Admin ? Division.Admin : this.requireDivision(user)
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
      role: user.role,
    })

    return this.collaboratorsRepository.save(collaborator)
  }

  private requireDivision(user: AuthenticatedUser): Division {
    const division = userDivision(user)
    if (!division) throw new ForbiddenException("A valid division assignment is required")
    return division
  }

  private async findPart(id: number) {
    const part = await this.partsRepository.findOne({ where: { id } })

    if (!part) {
      throw new NotFoundException(`Part with id ${id} not found`)
    }

    return part
  }

  private syncLegacyPartFields(part: Part) {
    part.quantity = part.availableQuantity
    part.status = part.availableQuantity > 0 ? "Available" : "Not Available"
  }

  private releaseTrackedQuantity(
    part: Part,
    field: "reservedQuantity" | "borrowedQuantity",
    quantity: number
  ) {
    if (part[field] < quantity) {
      throw new BadRequestException(
        `${field} cannot be reduced below zero for this return`
      )
    }

    part[field] -= quantity
  }

  private recalculateTotalQuantity(part: Part) {
    part.totalQuantity =
      part.availableQuantity +
      part.reservedQuantity +
      part.borrowedQuantity +
      part.damagedQuantity
    this.syncLegacyPartFields(part)
  }

  private async applyReturnRatingRule(
    request: PartRequest,
    user: AuthenticatedUser
  ) {
    const hasDamage = (request.confirmedDamagedQuantity || 0) > 0
    const isLate =
      request.requestType === RequestType.Borrow &&
      Boolean(request.dueDate && request.returnDeclaredAt) &&
      request.returnDeclaredAt!.getTime() >
        new Date(`${request.dueDate}T23:59:59.999`).getTime()

    if (!hasDamage && !isLate) {
      return
    }

    const ratingRules = await this.settingsService.getRatingRules()
    const damagedPenalty =
      (request.confirmedDamagedQuantity || 0) *
      ratingRules.damagedItemPenaltyStars
    const latePenalty = isLate ? ratingRules.lateReturnPenaltyStars : 0
    const totalPenalty = damagedPenalty + latePenalty
    const penalty = -totalPenalty
    const reason =
      hasDamage && isLate
        ? `Damaged and late return: -${totalPenalty}`
        : hasDamage
          ? `Damaged return: -${damagedPenalty}`
          : `Late return: -${latePenalty}`

    await this.adjustCollaboratorRating(
      request.collaborator,
      penalty,
      reason,
      user.email,
      request.id
    )
  }

  private async adjustCollaboratorRating(
    collaborator: Collaborator | undefined,
    delta: number,
    reason: string,
    changedBy: string,
    requestId?: number
  ) {
    if (!collaborator) {
      return
    }

    if (requestId) {
      const existingHistory = await this.ratingHistoryRepository.findOne({
        where: { requestId },
      })
      if (existingHistory) {
        return
      }
    }

    const previousRating = collaborator.rating || 5
    const nextRating = Math.max(1, Math.min(5, previousRating + delta))

    if (nextRating === previousRating && !requestId) {
      return
    }

    if (nextRating !== previousRating) {
      collaborator.rating = nextRating
      await this.collaboratorsRepository.update(collaborator.id, { rating: nextRating })
    }

    await this.ratingHistoryRepository.save({
      requestId: requestId || null,
      collaboratorId: collaborator.id,
      previousRating,
      newRating: nextRating,
      reason,
      changedBy,
    })
  }
}
