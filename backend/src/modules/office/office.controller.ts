import { reportingDto } from "./workspace.dto"
import { WorkspaceService } from "./workspace.service"
import { AuthenticatedRequest } from "../../common/authenticated-request"
import { today } from "./workspace-schedule"
import { Body, Controller, Get, Param, Patch, Post, Query, Req, ParseIntPipe, UseGuards } from "@nestjs/common"
import { Roles } from "../../common/roles.decorator"
import { RolesGuard } from "../../common/roles.guard"
import { JwtAuthGuard } from "../auth/jwt-auth.guard"
import { UserRole } from "../users/user.entity"
import { OfficeService } from "./office.service"

@Controller("office")
@UseGuards(JwtAuthGuard, RolesGuard)
export class OfficeController {
  constructor(private readonly office: OfficeService, private readonly workspace: WorkspaceService) {}

  @Get("layout")
  @Roles(UserRole.Admin, UserRole.InventoryManager, UserRole.Collaborator, UserRole.Viewer)
  layout() { return this.office.getLayout() }

  @Get("availability") availability(@Query("date") value: string, @Query("week") week: string, @Req() req: AuthenticatedRequest) { return this.workspace.availability(value || today(), req.user, week === "true") }
  @Get("employees") employees(@Req() req: AuthenticatedRequest) { return this.workspace.employees(req.user) }
  @Get("managers") managers(@Req() req: AuthenticatedRequest) { return this.workspace.managers(req.user) }
  @Patch("employees/:id/manager") reporting(@Param("id", ParseIntPipe) id: number, @Body() body: unknown, @Req() req: AuthenticatedRequest) { return this.workspace.reporting(id, reportingDto(body), req.user) }
  @Get("profile") profile(@Req() req: AuthenticatedRequest) { return this.workspace.profile(undefined, req.user) }
  @Get("employees/:id/profile") employeeProfile(@Param("id", ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) { return this.workspace.profile(id, req.user) }
  @Get("assignments") assignments(@Req() req: AuthenticatedRequest) { return this.workspace.assignments(req.user) }
  @Post("assignments") assign(@Body() body: unknown, @Req() req: AuthenticatedRequest) { return this.workspace.assign(body, req.user) }
  @Patch("assignments/:id/cancel") cancel(@Param("id", ParseIntPipe) id: number, @Req() req: AuthenticatedRequest) { return this.workspace.cancel(id, req.user) }
  @Post("assignments/preview") assignmentPreview(@Body() body: unknown, @Req() req: AuthenticatedRequest) { return this.workspace.assignmentPreview(body, req.user) }
  @Post("requests/preview") requestPreview(@Body() body: unknown, @Req() req: AuthenticatedRequest) { return this.workspace.assignmentPreview(body, req.user, true) }
  @Post("preview") preview(@Body() body: unknown) { return this.workspace.preview(body) }
  @Get("requests") requests(@Req() req: AuthenticatedRequest) { return this.workspace.requests(req.user) }
  @Post("requests") request(@Body() body: unknown, @Req() req: AuthenticatedRequest) { return this.workspace.request(body, req.user) }
  @Patch("requests/:id") decide(@Param("id", ParseIntPipe) id: number, @Body() body: unknown, @Req() req: AuthenticatedRequest) { return this.workspace.decide(id, body, req.user) }
  @Get("history") history(@Req() req: AuthenticatedRequest) { return this.workspace.history(req.user) }

  @Patch("workspaces/:id")
  @Roles(UserRole.Admin)
  configure(@Param("id") id: string, @Body() body: unknown) {
    return this.office.configure(id, body)
  }
}
