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
import { Roles } from "../../common/roles.decorator"
import { AuthenticatedRequest } from "../../common/authenticated-request"
import { RolesGuard } from "../../common/roles.guard"
import { JwtAuthGuard } from "../auth/jwt-auth.guard"
import { UserRole } from "../users/user.entity"
import { Reservation } from "./reservation.entity"
import { ReservationsService } from "./reservations.service"

@UseGuards(JwtAuthGuard, RolesGuard)
@UsePipes(new LegacyBodyValidationPipe())
@Controller("reservations")
export class ReservationsController {
  constructor(private readonly reservationsService: ReservationsService) {}

  @Roles(UserRole.Admin, UserRole.InventoryManager, UserRole.Viewer)
  @Get()
  findAll(@Req() request: AuthenticatedRequest) {
    return this.reservationsService.findAll(request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager, UserRole.Viewer)
  @Get(":id")
  findOne(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.reservationsService.findOne(id, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Post()
  create(@Body() reservation: Omit<Reservation, "id">, @Req() request: AuthenticatedRequest) {
    return this.reservationsService.create(reservation, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Put(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() reservation: Partial<Omit<Reservation, "id">>,
    @Req() request: AuthenticatedRequest
  ) {
    return this.reservationsService.update(id, reservation, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Put(":id/mark-borrowed")
  markBorrowed(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.reservationsService.markBorrowed(id, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Put(":id/return")
  returnReservation(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.reservationsService.returnReservation(id, request.user)
  }

  @Roles(UserRole.Admin, UserRole.InventoryManager)
  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    return this.reservationsService.remove(id, request.user)
  }
}
