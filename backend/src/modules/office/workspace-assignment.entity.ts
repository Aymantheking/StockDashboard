import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm"
import { Schedule } from "./workspace-schedule"

@Entity({ name: "workspace_assignments", synchronize: false })
export class WorkspaceAssignment implements Schedule {
  @PrimaryGeneratedColumn() id: number
  @Column({ type: "int" }) employeeId: number
  @Column() workspaceId: string
  @Column({ type: "varchar" }) mode: "FULL_ONSITE" | "HYBRID"
  @Column({ type: "date" }) startDate: string
  @Column({ type: "date", nullable: true }) endDate: string | null
  @Column({ type: "date", nullable: true }) referenceMonday: string | null
  @Column({ type: "varchar", nullable: true }) officeWeek: "A" | "B" | null
  @Column({ default: false }) cancelled: boolean
  @Column({ type: "int" }) createdBy: number
  @CreateDateColumn() createdAt: Date
  @UpdateDateColumn() updatedAt: Date
}

@Entity({ name: "workspace_change_requests", synchronize: false })
export class WorkspaceChangeRequest extends WorkspaceAssignment {
  @Column({ type: "int", nullable: true }) currentAssignmentId: number | null
  @Column({ type: "int", nullable: true }) approverId: number | null
  @Column({ type: "varchar", default: "PENDING" }) status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"
  @Column({ type: "text", default: "" }) reason: string
  @Column({ type: "text", default: "" }) decisionComment: string
}

@Entity({ name: "workspace_assignment_audit", synchronize: false })
export class AssignmentAudit {
  @PrimaryGeneratedColumn() id: number
  @Column({ type: "int" }) assignmentId: number
  @Column({ type: "int" }) actorId: number
  @Column() action: string
  @Column({ type: "jsonb" }) snapshot: object
  @CreateDateColumn() createdAt: Date
}
