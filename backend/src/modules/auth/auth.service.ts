import { randomBytes } from "node:crypto"
import { normalizedEmail } from "../../common/email-identity"
import { BadRequestException, Injectable, UnauthorizedException } from "@nestjs/common"
import { JwtService } from "@nestjs/jwt"
import * as bcrypt from "bcryptjs"
import { UsersService } from "../users/users.service"
import { EmailVerificationStatus, UserRole } from "../users/user.entity"
import {
  CollaboratorGroup,
  Division,
} from "../collaborators/collaborator.entity"

const missingUserHash = bcrypt.hashSync(randomBytes(32).toString("hex"), 10)

type RegisterInput = {
  name: string
  email: string
  password: string
  division: Division
  group: CollaboratorGroup
}

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService
  ) {}

  async register(input: RegisterInput) {
    const email = normalizedEmail(input.email)
    if (!email.endsWith("@scalian.com")) {
      throw new BadRequestException("Email must end with @scalian.com")
    }

    const user = await this.usersService.create({
      name: input.name, email, password: input.password, division: input.division, group: input.group,
      role: UserRole.Collaborator,
      managedDivision: null,
      emailVerificationStatus: EmailVerificationStatus.Pending,
    }).catch(error => {
      if (error instanceof BadRequestException && error.message === "Email is already registered") throw new BadRequestException("Unable to create an account with the provided details")
      throw error
    })

    return {
      accessToken: "",
      user: this.usersService.toPublicUser(user),
      message:
        "Your account was created. Please wait for administrator verification.",
    }
  }

  async login(email: string, password: string) {
    if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
      throw new BadRequestException("Email and password are required")
    }

    const user = await this.usersService.findByEmail(email)

    if (!user) {
      await bcrypt.compare(password, missingUserHash)
      throw new UnauthorizedException("Invalid email or password")
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash)
    if (!isPasswordValid) throw new UnauthorizedException("Invalid email or password")
    if (user.emailVerificationStatus !== EmailVerificationStatus.Verified) {
      throw new UnauthorizedException("Your account is pending administrator verification")
    }

    return this.createAuthResponse(user.id)
  }

  async getProfile(userId: number) {
    const user = await this.usersService.findById(userId)

    return this.usersService.toPublicUser(user)
  }

  private async createAuthResponse(userId: number) {
    const user = await this.usersService.findById(userId)
    const publicUser = this.usersService.toPublicUser(user)
    const accessToken = await this.jwtService.signAsync({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      division: user.division,
      group: user.group,
      managedDivision: user.managedDivision,
    })

    return {
      accessToken,
      user: publicUser,
    }
  }
}
