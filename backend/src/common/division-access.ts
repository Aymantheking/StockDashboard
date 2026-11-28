import { BadRequestException, ForbiddenException } from "@nestjs/common"
import { AuthenticatedUser } from "./authenticated-request"
import { Division, inventoryDivisions } from "./organization"
import { UserRole } from "../modules/users/user.entity"

export { inventoryDivisions } from "./organization"

export function userDivision(user: AuthenticatedUser): Division | undefined {
  const division = user.role === UserRole.InventoryManager
    ? user.managedDivision || user.division
    : user.division
  return inventoryDivisions.includes(division as Division)
    ? division as Division
    : undefined
}

export function validateAssignedDivision(value: unknown): asserts value is Division | null {
  if (value !== null && !inventoryDivisions.includes(value as Division)) {
    throw new BadRequestException("assignedDivision must be a division or null (shared)")
  }
}

export function canViewPart(
  part: { assignedDivision: Division | null },
  user: AuthenticatedUser
) {
  return user.role === UserRole.Admin || part.assignedDivision === null ||
    (Boolean(userDivision(user)) && part.assignedDivision === userDivision(user))
}

export function assertCanViewPart(
  part: { assignedDivision: Division | null },
  user: AuthenticatedUser
) {
  if (!canViewPart(part, user)) {
    throw new ForbiddenException("Part is outside your division")
  }
}

export function assertCanManagePart(
  part: { assignedDivision: Division | null },
  user: AuthenticatedUser
) {
  if (user.role === UserRole.Admin) return
  if (user.role !== UserRole.InventoryManager || !userDivision(user) ||
      part.assignedDivision !== userDivision(user)) {
    throw new ForbiddenException("Only Admin can manage shared inventory; managers can manage their own division only")
  }
}

export function canViewDivision(division: string | undefined, user: AuthenticatedUser) {
  return user.role === UserRole.Admin ||
    (Boolean(userDivision(user)) && division === userDivision(user))
}

export function assertCanManageDivision(division: string | undefined, user: AuthenticatedUser) {
  if (user.role === UserRole.Admin) return
  if (user.role !== UserRole.InventoryManager || !canViewDivision(division, user)) {
    throw new ForbiddenException("Record is outside your managed division")
  }
}

// Shared stock can be allocated through the request/reservation workflow by the
// requester's manager. Direct stock edits still require assertCanManagePart.
export function assertPartForDivision(
  part: { assignedDivision: Division | null },
  division: string
) {
  if (part.assignedDivision !== null && part.assignedDivision !== division) {
    throw new ForbiddenException("Part is not available to the requesting division")
  }
}
