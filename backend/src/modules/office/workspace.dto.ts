import { BadRequestException } from "@nestjs/common"
import { schedule, Schedule } from "./workspace-schedule"

// This project validates request bodies explicitly rather than using class-validator.
// Keep the accepted API fields here so clients cannot write IDs, status or audit fields.
function body(value: unknown, allowed: string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new BadRequestException("Expected an object")
  const input = value as Record<string, unknown>
  if (Object.keys(input).some(key => !allowed.includes(key))) throw new BadRequestException("Unexpected workspace field")
  return input
}
export function positiveId(value: unknown, label = "Employee"): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1) throw new BadRequestException(`${label} ID must be a positive integer`)
  return value
}
export type WorkspaceInput = Schedule & { workspaceId: string }
const scheduleFields = ["workspaceId", "mode", "startDate", "endDate", "referenceMonday", "officeWeek"]
export function workspaceInput(value: unknown, extra: string[] = []): WorkspaceInput {
  const input = body(value, [...scheduleFields, ...extra])
  if (typeof input.workspaceId !== "string" || !input.workspaceId.trim() || input.workspaceId.length > 16) throw new BadRequestException("Choose a valid workspace")
  return { ...schedule(input), workspaceId: input.workspaceId }
}
export function assignmentDto(value: unknown) {
  const input = body(value, [...scheduleFields, "employeeId"])
  return { ...workspaceInput(input, ["employeeId"]), employeeId: positiveId(input.employeeId) }
}
export function requestDto(value: unknown) {
  const input = body(value, [...scheduleFields, "reason", "employeeId"])
  if (typeof input.reason !== "string" || !input.reason.trim() || input.reason.length > 4000) throw new BadRequestException("Provide a reason (up to 4000 characters)")
  return { ...workspaceInput(input, ["reason", "employeeId"]), reason: input.reason.trim(), employeeId: input.employeeId === undefined ? undefined : positiveId(input.employeeId) }
}
export function decisionDto(value: unknown) {
  const input = body(value, ["status", "decisionComment"])
  if (!["APPROVED", "REJECTED", "CANCELLED"].includes(input.status as string)) throw new BadRequestException("Invalid decision")
  if (input.decisionComment !== undefined && (typeof input.decisionComment !== "string" || input.decisionComment.length > 4000)) throw new BadRequestException("Decision comment must be text, up to 4000 characters")
  const decisionComment = typeof input.decisionComment === "string" ? input.decisionComment.trim() : ""
  if (input.status === "REJECTED" && !decisionComment) throw new BadRequestException("Provide a rejection reason")
  return { status: input.status as "APPROVED" | "REJECTED" | "CANCELLED", decisionComment }
}
export function reportingDto(value: unknown): number | null {
  const input = body(value, ["managerId"])
  return input.managerId === null ? null : positiveId(input.managerId, "Manager")
}
