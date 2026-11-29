import { emailKey, normalizedEmail, uniqueEmailMatch } from "../../common/email-identity"
import { User } from "../users/user.entity"
import { ConflictException } from "@nestjs/common"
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
import { canViewDivision } from "../../common/division-access"
import {
  Collaborator,
  CollaboratorGroup,
  Division,
} from "./collaborator.entity"
import { RatingHistory } from "./rating-history.entity"

type CollaboratorInput = Omit<
  Collaborator,
  "id" | "createdAt" | "updatedAt" | "reservations"
>


@Injectable()
export class CollaboratorsService implements OnModuleInit {
  private inInventoryTransaction = false

  private transaction<T>(work: (service: CollaboratorsService) => Promise<T>): Promise<T> {
    return inventoryTransaction(this.collaboratorsRepository.manager, async manager => {
      const service = new CollaboratorsService(manager.getRepository(Collaborator), manager.getRepository(RatingHistory))
      service.inInventoryTransaction = true
      return work(service)
    })
  }

  constructor(
    @InjectRepository(Collaborator)
    private readonly collaboratorsRepository: Repository<Collaborator>,
    @InjectRepository(RatingHistory)
    private readonly ratingHistoryRepository: Repository<RatingHistory>
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.onModuleInit())
    const count = await this.collaboratorsRepository.count()

    if (count > 0) {
      return
    }

    await this.collaboratorsRepository.save([
      this.collaboratorsRepository.create({
        name: "Ayman Douah",
        email: "ayman.douah@scalian.com",
        division: Division.Admin,
        group: CollaboratorGroup.Group1,
        role: "Inventory Manager",
      }),
      this.collaboratorsRepository.create({
        name: "Ahmed B.",
        email: "ahmed.b@scalian.com",
        division: Division.Division1,
        group: CollaboratorGroup.Group2,
        role: "Embedded Engineer",
      }),
      this.collaboratorsRepository.create({
        name: "Sara M.",
        email: "sara.m@scalian.com",
        division: Division.Division2,
        group: CollaboratorGroup.Group3,
        role: "Validation Engineer",
      }),
      this.collaboratorsRepository.create({
        name: "Youssef A.",
        email: "youssef.a@scalian.com",
        division: Division.Division3,
        group: CollaboratorGroup.Group4,
        role: "Hardware Technician",
      }),
    ])
  }

  findAll() {
    return this.collaboratorsRepository.find({ order: { id: "ASC" } })
  }

  async findAllForUser(user: AuthenticatedUser) {
    const collaborators = await this.findAll()
    return collaborators.filter(collaborator => canViewDivision(collaborator.division, user))
  }

  async findOneForUser(id: number, user: AuthenticatedUser) {
    const collaborator = await this.findOne(id)
    if (!canViewDivision(collaborator.division, user)) {
      throw new ForbiddenException("Collaborator is outside your division")
    }
    return collaborator
  }

  async findOne(id: number) {
    const collaborator = await this.collaboratorsRepository.findOne({
      where: { id },
    })

    if (!collaborator) {
      throw new NotFoundException(`Collaborator with id ${id} not found`)
    }

    return collaborator
  }

  async create(input: CollaboratorInput): Promise<Collaborator> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.create(input))
    input = this.safeInput(input) as CollaboratorInput
    input.email = normalizedEmail(input.email)
    this.validateCollaboratorInput(input)
    if (await uniqueEmailMatch(this.collaboratorsRepository, input.email)) throw new ConflictException("Employee email is already in use")

    const collaborator = this.collaboratorsRepository.create(input)
    return this.collaboratorsRepository.save(collaborator)
  }

  async update(id: number, input: Partial<CollaboratorInput>): Promise<Collaborator> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.update(id, input))
    const collaborator = await this.findOne(id)
    input = this.safeInput(input)
    if (input.email !== undefined) {
      input.email = normalizedEmail(input.email)
      if (emailKey(collaborator.email) !== input.email) {
        const duplicate = await uniqueEmailMatch(this.collaboratorsRepository, input.email)
        if (duplicate && duplicate.id !== id) throw new ConflictException("Employee email is already in use")
        if (await uniqueEmailMatch(this.collaboratorsRepository.manager.getRepository(User), collaborator.email) ||
            await uniqueEmailMatch(this.collaboratorsRepository.manager.getRepository(User), input.email)) {
          throw new ConflictException("Linked identity email changes require a reviewed maintenance procedure")
        }
      }
    }
    const updatedCollaborator = { ...collaborator, ...input }

    this.validateCollaboratorInput(updatedCollaborator)

    return this.collaboratorsRepository.save(updatedCollaborator)
  }

  async remove(id: number): Promise<{ deleted: boolean }> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.remove(id))
    const collaborator = await this.findOne(id)
    await this.collaboratorsRepository.remove(collaborator)
    return { deleted: true }
  }

  async getRatingHistory(collaboratorId: number, user: AuthenticatedUser) {
    await this.findOneForUser(collaboratorId, user)
    return this.ratingHistoryRepository.find({
      where: { collaboratorId },
      order: { createdAt: "DESC" },
    })
  }

  async adjustRating(
    collaboratorId: number,
    newRating: number,
    reason: string,
    changedBy: string,
    user: AuthenticatedUser
  ): Promise<Collaborator> {
    if (!this.inInventoryTransaction) return this.transaction(service => service.adjustRating(collaboratorId, newRating, reason, changedBy, user))
    if (!Number.isFinite(newRating) || newRating < 1 || newRating > 5) {
      throw new BadRequestException("rating must be between 1 and 5")
    }

    const collaborator = await this.findOneForUser(collaboratorId, user)
    const previousRating = collaborator.rating || 5
    collaborator.rating = Math.max(1, Math.min(5, newRating))
    await this.collaboratorsRepository.save(collaborator)

    await this.ratingHistoryRepository.save({
      collaboratorId,
      previousRating,
      newRating: collaborator.rating,
      reason,
      changedBy,
    })

    return collaborator
  }

  private safeInput(input: Partial<CollaboratorInput>): Partial<CollaboratorInput> {
    const fields: (keyof CollaboratorInput)[] = ["name", "email", "division", "group", "role", "rating", "responsibleManagerId"]
    return Object.fromEntries(fields.filter(key => input[key] !== undefined).map(key => [key, input[key]]))
  }

  private validateCollaboratorInput(input: Partial<CollaboratorInput>) {
    if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 200) {
      throw new BadRequestException("name is required")
    }

    if (!emailKey(input.email)) {
      throw new BadRequestException("email is required")
    }

    if (input.rating !== undefined && (!Number.isFinite(input.rating) || input.rating < 1 || input.rating > 5)) throw new BadRequestException("rating must be between 1 and 5")
    if (input.responsibleManagerId !== undefined && input.responsibleManagerId !== null && (!Number.isInteger(input.responsibleManagerId) || input.responsibleManagerId < 1)) throw new BadRequestException("Invalid Manager")

    if (!Object.values(Division).includes(input.division as Division)) {
      throw new BadRequestException("division is invalid")
    }

    if (
      !Object.values(CollaboratorGroup).includes(
        input.group as CollaboratorGroup
      )
    ) {
      throw new BadRequestException("group is invalid")
    }

    if (typeof input.role !== "string" || !input.role.trim() || input.role.length > 200) {
      throw new BadRequestException("role is required")
    }
  }
}
