import { inventoryTransaction } from "../../common/inventory-transaction"
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import { Repository } from "typeorm"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { assertCanManageDivision, assertCanViewPart, assertPartForDivision, canViewDivision, canViewPart } from "../../common/division-access"
import { UserRole } from "../users/user.entity"
import { Collaborator } from "../collaborators/collaborator.entity"
import { Part } from "../parts/part.entity"
import { Reservation, ReservationStatus } from "./reservation.entity"

type ReservationInput = Omit<
  Reservation,
  "id" | "createdAt" | "updatedAt" | "collaborator" | "part"
>

@Injectable()
export class ReservationsService implements OnModuleInit {
  private inInventoryTransaction = false

  private transaction<T>(work: (service: ReservationsService) => Promise<T>): Promise<T> {
    return inventoryTransaction(this.reservationsRepository.manager, async manager => {
      const service = new ReservationsService(manager.getRepository(Reservation), manager.getRepository(Part), manager.getRepository(Collaborator))
      service.inInventoryTransaction = true
      return work(service)
    })
  }

  constructor(
    @InjectRepository(Reservation)
    private readonly reservationsRepository: Repository<Reservation>,
    @InjectRepository(Part)
    private readonly partsRepository: Repository<Part>,
    @InjectRepository(Collaborator)
    private readonly collaboratorsRepository: Repository<Collaborator>
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.onModuleInit())
    const seedUser: AuthenticatedUser = { id: 0, email: "", role: UserRole.Admin }
    const count = await this.reservationsRepository.count()

    if (count > 0) {
      return
    }

    const raspberryPi = await this.partsRepository.findOne({
      where: { reference: "RPi-4B" },
    })
    const fallbackPart = await this.partsRepository.findOne({
      where: { reference: "NUCLEO-F446RE" },
    })
    const ahmed = await this.collaboratorsRepository.findOne({
      where: { email: "ahmed.b@scalian.com" },
    })
    const sara = await this.collaboratorsRepository.findOne({
      where: { email: "sara.m@scalian.com" },
    })

    if (raspberryPi && ahmed && raspberryPi.availableQuantity >= 1) {
      await this.create({
        collaboratorId: ahmed.id,
        partId: raspberryPi.id,
        quantity: 1,
        expectedReturnDate: "2026-06-10",
        status: ReservationStatus.Borrowed,
      }, seedUser)
    }

    if (fallbackPart && sara && fallbackPart.availableQuantity >= 1) {
      await this.create({
        collaboratorId: sara.id,
        partId: fallbackPart.id,
        quantity: 1,
        expectedReturnDate: "2026-06-07",
        status: ReservationStatus.Reserved,
      }, seedUser)
    }
  }

  async findAll(user: AuthenticatedUser) {
    const reservations = await this.reservationsRepository.find({
      relations: { collaborator: true, part: true },
      order: { id: "ASC" },
    })
    return reservations.filter(reservation => canViewDivision(reservation.collaborator?.division, user) && canViewPart(reservation.part, user))
  }

  async findOne(id: number, user: AuthenticatedUser) {
    const reservation = await this.reservationsRepository.findOne({
      where: { id },
      relations: { collaborator: true, part: true },
    })

    if (!reservation) {
      throw new NotFoundException(`Reservation with id ${id} not found`)
    }

    if (!canViewDivision(reservation.collaborator?.division, user)) {
      throw new ForbiddenException("Reservation is outside your division")
    }
    assertCanViewPart(reservation.part, user)
    return reservation
  }

  async create(input: ReservationInput, user: AuthenticatedUser): Promise<Reservation> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.create(input, user))
    input = this.safeInput(input) as ReservationInput
    this.validateReservationInput(input)

    const [part, collaborator] = await Promise.all([
      this.findPart(input.partId),
      this.findCollaborator(input.collaboratorId),
    ])
    assertCanManageDivision(collaborator.division, user)
    assertCanViewPart(part, user)
    assertPartForDivision(part, collaborator.division)

    if (this.shouldHoldQuantity(input.status)) {
      await this.applyHeldQuantity(part, input.status, input.quantity)
    }

    const reservation = this.reservationsRepository.create({
      ...input,
      collaboratorId: collaborator.id,
      partId: part.id,
    })

    return this.reservationsRepository.save(reservation)
  }

  async update(id: number, input: Partial<ReservationInput>, user: AuthenticatedUser): Promise<Reservation> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.update(id, input, user))
    const reservation = await this.findOne(id, user)
    assertCanManageDivision(reservation.collaborator.division, user)
    input = this.safeInput(input)
    const updatedReservation = { ...reservation, ...input }

    this.validateReservationInput(updatedReservation)
    if (reservation.status === ReservationStatus.Returned && updatedReservation.status !== ReservationStatus.Returned) {
      throw new BadRequestException("returned reservation cannot be reactivated")
    }

    const [part, collaborator] = await Promise.all([
      this.findPart(updatedReservation.partId),
      this.findCollaborator(updatedReservation.collaboratorId),
    ])
    assertCanManageDivision(collaborator.division, user)
    assertCanViewPart(part, user)
    assertPartForDivision(part, collaborator.division)
    if (this.shouldHoldQuantity(reservation.status)) {
      const previousPart = reservation.partId === part.id ? part : await this.findPart(reservation.partId)
      await this.releaseHeldQuantity(
        previousPart,
        reservation.status,
        reservation.quantity
      )
    }

    if (this.shouldHoldQuantity(updatedReservation.status)) {
      await this.applyHeldQuantity(
        part,
        updatedReservation.status,
        updatedReservation.quantity
      )
    }

    Object.assign(reservation, {
      ...updatedReservation,
      collaboratorId: collaborator.id,
      partId: part.id,
      collaborator,
      part,
    })

    return this.reservationsRepository.save(reservation)
  }

  async remove(id: number, user: AuthenticatedUser): Promise<{ deleted: boolean }> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.remove(id, user))
    const reservation = await this.findOne(id, user)
    assertCanManageDivision(reservation.collaborator.division, user)

    if (this.shouldHoldQuantity(reservation.status)) {
      const part = await this.findPart(reservation.partId)
      await this.releaseHeldQuantity(part, reservation.status, reservation.quantity)
    }

    await this.reservationsRepository.remove(reservation)
    return { deleted: true }
  }

  async markBorrowed(id: number, user: AuthenticatedUser): Promise<Reservation> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.markBorrowed(id, user))
    const reservation = await this.findOne(id, user)
    assertCanManageDivision(reservation.collaborator.division, user)

    if (reservation.status === ReservationStatus.Returned) {
      throw new BadRequestException("returned reservation cannot be borrowed")
    }

    if (reservation.status === ReservationStatus.Borrowed) {
      return reservation
    }

    const part = await this.findPart(reservation.partId)
    if (reservation.status === ReservationStatus.Reserved) {
      if (part.reservedQuantity < reservation.quantity) throw new BadRequestException("reserved stock is inconsistent; review required")
      part.reservedQuantity -= reservation.quantity
      part.borrowedQuantity += reservation.quantity
      this.syncLegacyPartFields(part)
      await this.partsRepository.save(part)
    }

    reservation.status = ReservationStatus.Borrowed
    return this.reservationsRepository.save(reservation)
  }

  async returnReservation(id: number, user: AuthenticatedUser): Promise<Reservation> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.returnReservation(id, user))
    const reservation = await this.findOne(id, user)
    assertCanManageDivision(reservation.collaborator.division, user)

    if (reservation.status === ReservationStatus.Returned) {
      throw new BadRequestException("returned reservation cannot be returned twice")
    }

    const part = await this.findPart(reservation.partId)
    await this.releaseHeldQuantity(part, reservation.status, reservation.quantity)

    reservation.status = ReservationStatus.Returned
    return this.reservationsRepository.save(reservation)
  }

  private validateReservationInput(input: Partial<ReservationInput>) {
    if (!Number.isInteger(input.collaboratorId)) {
      throw new BadRequestException("collaboratorId is required")
    }

    if (!Number.isInteger(input.partId)) {
      throw new BadRequestException("partId is required")
    }

    if (!Number.isInteger(input.quantity) || Number(input.quantity) <= 0) {
      throw new BadRequestException("quantity must be greater than 0")
    }

    if (!input.expectedReturnDate || typeof input.expectedReturnDate !== "string") {
      throw new BadRequestException("expectedReturnDate is required")
    }

    if (
      !Object.values(ReservationStatus).includes(input.status as ReservationStatus)
    ) {
      throw new BadRequestException("status is invalid")
    }
  }

  private safeInput(input: Partial<ReservationInput>): Partial<ReservationInput> {
    const fields: (keyof ReservationInput)[] = ["collaboratorId", "partId", "quantity", "expectedReturnDate", "status"]
    return Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]]))
  }

  private shouldHoldQuantity(status: ReservationStatus) {
    return status === ReservationStatus.Reserved || status === ReservationStatus.Borrowed
  }

  private async findPart(id: number) {
    const part = await this.partsRepository.findOne({ where: { id } })

    if (!part) {
      throw new NotFoundException(`Part with id ${id} not found`)
    }

    return part
  }

  private async findCollaborator(id: number) {
    const collaborator = await this.collaboratorsRepository.findOne({
      where: { id },
    })

    if (!collaborator) {
      throw new NotFoundException(`Collaborator with id ${id} not found`)
    }

    return collaborator
  }

  private async applyHeldQuantity(
    part: Part,
    status: ReservationStatus,
    quantity: number
  ) {
    if (quantity > part.availableQuantity) {
      throw new BadRequestException("cannot reserve more than available part quantity")
    }

    part.availableQuantity -= quantity
    if (status === ReservationStatus.Reserved) {
      part.reservedQuantity += quantity
    }
    if (status === ReservationStatus.Borrowed) {
      part.borrowedQuantity += quantity
    }
    this.syncLegacyPartFields(part)
    await this.partsRepository.save(part)
  }

  private async releaseHeldQuantity(
    part: Part,
    status: ReservationStatus,
    quantity: number
  ) {
    if (!this.shouldHoldQuantity(status)) throw new BadRequestException("reservation holds no stock")
    const field = status === ReservationStatus.Reserved ? "reservedQuantity" : "borrowedQuantity"
    if (part[field] < quantity) throw new BadRequestException("held stock is inconsistent; review required")
    part[field] -= quantity
    part.availableQuantity += quantity
    this.syncLegacyPartFields(part)
    await this.partsRepository.save(part)
  }

  private syncLegacyPartFields(part: Part) {
    part.quantity = part.availableQuantity
    part.status = part.availableQuantity > 0 ? "Available" : "Not Available"
  }
}
