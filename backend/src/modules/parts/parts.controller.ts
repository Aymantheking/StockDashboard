import { LegacyBodyValidationPipe } from "../../common/legacy-body-validation"
import { UsePipes } from "@nestjs/common"
import { Body, Controller, Delete, Get, Param, ParseIntPipe, Post, Put, Req } from "@nestjs/common"
import { AuthenticatedRequest } from "../../common/authenticated-request"
import { inventoryDivisions } from "../../common/division-access"
import { UseGuards } from "@nestjs/common"
import { Roles } from "../../common/roles.decorator"
import { RolesGuard } from "../../common/roles.guard"
import { JwtAuthGuard } from "../auth/jwt-auth.guard"
import { UserRole } from "../users/user.entity"
import { Part } from "./part.entity"
import { PartsService } from "./parts.service"

@UseGuards(JwtAuthGuard, RolesGuard)
@UsePipes(new LegacyBodyValidationPipe())
@Controller("parts")
export class PartsController {
  constructor(private readonly partsService: PartsService) {}

  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.partsService.findAll(request.user)
  }

  @Get("divisions")
  divisions() {
    return inventoryDivisions
  }

  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.partsService.findOne(id, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Post()
  create(@Body() part: Omit<Part, "id">, @Req() request: AuthenticatedRequest) {
    return this.partsService.create(part, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Put(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() part: Partial<Omit<Part, "id">>,
    @Req() request: AuthenticatedRequest
  ) {
    return this.partsService.update(id, part, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.partsService.remove(id, request.user)
  }
}
