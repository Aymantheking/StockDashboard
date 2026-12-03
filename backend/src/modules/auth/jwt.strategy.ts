import { jwtConfiguration } from "./auth-configuration"
import { Injectable, UnauthorizedException } from "@nestjs/common"
import { ConfigService } from "@nestjs/config"
import { PassportStrategy } from "@nestjs/passport"
import { ExtractJwt, Strategy } from "passport-jwt"
import { AuthenticatedUser } from "../../common/authenticated-request"
import { UsersService } from "../users/users.service"
import { EmailVerificationStatus } from "../users/user.entity"

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(configService: ConfigService, private readonly usersService: UsersService) {
    const settings = jwtConfiguration(configService)
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: settings.secret,
      algorithms: [settings.algorithm],
    })
  }

  async validate(payload: AuthenticatedUser) {
    if (!Number.isInteger(payload.id) || payload.id <= 0) {
      throw new UnauthorizedException("Invalid account identity")
    }
    // A signed token identifies the account; current assignments come from DB.
    let user
    try {
      user = await this.usersService.findById(payload.id)
    } catch {
      throw new UnauthorizedException("Account no longer exists")
    }
    if (user.emailVerificationStatus !== EmailVerificationStatus.Verified) {
      throw new UnauthorizedException("Account is not verified")
    }
    return this.usersService.toPublicUser(user)
  }
}
