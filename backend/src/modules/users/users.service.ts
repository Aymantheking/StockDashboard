import { emailKey, normalizedEmail, uniqueEmailMatch } from "../../common/email-identity"
import { inventoryTransaction } from "../../common/inventory-transaction"
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common"
import { InjectRepository } from "@nestjs/typeorm"
import * as bcrypt from "bcryptjs"
import { Repository } from "typeorm"
import {
  CollaboratorGroup,
  Division,
} from "../collaborators/collaborator.entity"
import { EmailVerificationStatus, User, UserRole } from "./user.entity"
import { NotificationType } from "../notifications/notification.entity"
import { NotificationsService } from "../notifications/notifications.service"

type CreateUserInput = {
  name: string
  email: string
  password: string
  role: UserRole
  division: Division
  group: CollaboratorGroup
  managedDivision?: Division | null
  emailVerificationStatus?: EmailVerificationStatus
}

type UpdateUserAssignmentInput = {
  role: UserRole
  managedDivision?: Division | null
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly notificationsService: NotificationsService
  ) {}

  findAll() {
    return this.usersRepository.find({ order: { id: "ASC" } })
  }

  async findByEmail(email: string) {
    return uniqueEmailMatch(this.usersRepository, emailKey(email))
  }

  async findById(id: number) {
    const user = await this.usersRepository.findOne({ where: { id } })

    if (!user) {
      throw new NotFoundException("User not found")
    }

    return user
  }

  async create(input: CreateUserInput): Promise<User> {
    if (!this.usersRepository.manager.queryRunner?.isTransactionActive) return inventoryTransaction(this.usersRepository.manager, manager => {
      const scoped = new UsersService(manager.getRepository(User), this.notificationsService.withManager(manager))
      return scoped.create(input)
    })
    this.validate(input)

    const email = normalizedEmail(input.email)
    const existingUser = await this.findByEmail(email)

    if (existingUser) {
      throw new BadRequestException("Email is already registered")
    }

    const passwordHash = await bcrypt.hash(input.password, 10)
    const user = this.usersRepository.create({
      name: input.name.trim(),
      email,
      passwordHash,
      role: input.role,
      division: input.division,
      group: input.group,
      managedDivision: input.managedDivision || null,
      emailVerificationStatus:
        input.emailVerificationStatus || EmailVerificationStatus.Verified,
    })

    let savedUser: User
    try { savedUser = await this.usersRepository.save(user) }
    catch (error) { if ((error as {code?:string}).code === "23505") throw new BadRequestException("Email is already registered"); throw error }
    if (
      savedUser.emailVerificationStatus === EmailVerificationStatus.Pending
    ) {
      await this.notificationsService.notifyAdmins({
        title: "New user verification required",
        message: `${savedUser.email} is waiting for verification.`,
        type: NotificationType.UserVerificationPending,
        targetPage: "Settings",
        targetSection: "UserVerification",
        targetId: savedUser.id,
        isActionable: true,
      })
    }
    return savedUser
  }

  async updateVerificationStatus(
    id: number,
    emailVerificationStatus: EmailVerificationStatus,
    verificationComment = ""
  ) {
    if (typeof verificationComment !== "string" || verificationComment.length > 2000) throw new BadRequestException("Verification comment is invalid")
    if (!Object.values(EmailVerificationStatus).includes(emailVerificationStatus)) {
      throw new BadRequestException("Email verification status is invalid")
    }

    const user = await this.findById(id)
    user.emailVerificationStatus = emailVerificationStatus
    user.verificationComment =
      emailVerificationStatus === EmailVerificationStatus.Rejected
        ? verificationComment.trim()
        : ""

    return this.usersRepository.save(user)
  }

  async updateAssignment(id: number, input: UpdateUserAssignmentInput) {
    const user = await this.findById(id)

    if (!Object.values(UserRole).includes(input.role)) {
      throw new BadRequestException("Role is invalid")
    }

    if (
      input.managedDivision &&
      !Object.values(Division).includes(input.managedDivision)
    ) {
      throw new BadRequestException("Managed division is invalid")
    }

    if (
      input.role === UserRole.InventoryManager &&
      (!input.managedDivision || input.managedDivision === Division.Admin)
    ) {
      throw new BadRequestException("Inventory Manager requires a division")
    }

    user.role = input.role
    user.managedDivision =
      input.role === UserRole.InventoryManager ? input.managedDivision || null : null

    return this.usersRepository.save(user)
  }

  toPublicUser(user: User) {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      division: user.division,
      group: user.group,
      managedDivision: user.managedDivision,
      emailVerificationStatus: user.emailVerificationStatus,
    }
  }

  private validate(input: CreateUserInput) {
    if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 200) {
      throw new BadRequestException("Name is required")
    }

    if (!emailKey(input.email)) {
      throw new BadRequestException("Email is required")
    }

    if (typeof input.password !== "string" || input.password.length < 6 || Buffer.byteLength(input.password, "utf8") > 72) {
      throw new BadRequestException("Password must be at least 6 characters")
    }

    if (!Object.values(UserRole).includes(input.role)) {
      throw new BadRequestException("Role is invalid")
    }

    if (!Object.values(Division).includes(input.division)) {
      throw new BadRequestException("Division is invalid")
    }

    if (!Object.values(CollaboratorGroup).includes(input.group)) {
      throw new BadRequestException("Group is invalid")
    }
  }
}
