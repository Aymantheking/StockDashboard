import { WorkspaceService } from "./workspace.service"
import { WorkspaceAssignment, WorkspaceChangeRequest, AssignmentAudit } from "./workspace-assignment.entity"
import { Module } from "@nestjs/common"
import { TypeOrmModule } from "@nestjs/typeorm"
import { OfficeWorkspace } from "./office-workspace.entity"
import { OfficeController } from "./office.controller"
import { OfficeService } from "./office.service"

@Module({
  imports: [TypeOrmModule.forFeature([OfficeWorkspace, WorkspaceAssignment, WorkspaceChangeRequest, AssignmentAudit])],
  controllers: [OfficeController],
  providers: [OfficeService, WorkspaceService],
})
export class OfficeModule {}
