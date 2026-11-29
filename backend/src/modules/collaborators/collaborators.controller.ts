import { LegacyBodyValidationPipe } from "../../common/legacy-body-validation"
import { UsePipes } from "@nestjs/common"
import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common"
import { AuthenticatedRequest } from "../../common/authenticated-request"
import { Roles } from "../../common/roles.decorator"
import { RolesGuard } from "../../common/roles.guard"
import { JwtAuthGuard } from "../auth/jwt-auth.guard"
import { UserRole } from "../users/user.entity"
import { Collaborator } from "./collaborator.entity"
import { CollaboratorsService } from "./collaborators.service"

@UseGuards(JwtAuthGuard, RolesGuard)
@UsePipes(new LegacyBodyValidationPipe())
@Controller("collaborators")
export class CollaboratorsController {
  constructor(private readonly collaboratorsService: CollaboratorsService) {}

  @Roles(UserRole.Admin, UserRole.InventoryManager, UserRole.Viewer)
  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.collaboratorsService.findAllForUser(request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager, UserRole.Viewer)
  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.collaboratorsService.findOneForUser(id, request.user)
  }

  @Roles(UserRole.Admin)
  @Post()
  create(@Body() collaborator: Omit<Collaborator, "id">) {
    return this.collaboratorsService.create(collaborator)
  }

  @Roles(UserRole.Admin)
  @Put(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() collaborator: Partial<Omit<Collaborator, "id">>
  ) {
    return this.collaboratorsService.update(id, collaborator)
  }

  @Roles(UserRole.Admin)
  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.collaboratorsService.remove(id)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Get(":id/rating-history")
  getRatingHistory(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.collaboratorsService.getRatingHistory(id, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Put(":id/rating")
  adjustRating(
    @Param("id", ParseIntPipe) id: number,
    @Body() body: { rating: number; reason: string },
    @Req() request: AuthenticatedRequest
  ) {
    return this.collaboratorsService.adjustRating(
      id,
      Number(body.rating),
      body.reason || "Manual rating adjustment",
      request.user.email,
      request.user
    )
  }
}
