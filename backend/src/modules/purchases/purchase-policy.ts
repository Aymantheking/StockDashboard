import { BadRequestException, ForbiddenException } from "@nestjs/common"
import type { AuthenticatedUser } from "../../common/authenticated-request"
import { userDivision } from "../../common/division-access"
import { Division } from "../collaborators/collaborator.entity"
import { UserRole } from "../users/user.entity"
import { type Purchase, PurchasePriority, PurchaseStatus } from "./purchase.entity"

export type PurchaseInput = {
  sourcePartId?: number | null
  sourceMissingItemRequestId?: number | null
  itemName: string
  category: string
  manufacturer?: string
  reference?: string
  quantity: number
  reason: string
  priority: PurchasePriority
  division?: Division
  supplierName?: string
  supplierContact?: string
  unitPrice?: number
  totalPrice?: number
  expectedArrivalDate?: string
  adminComment?: string
}

export function validatePurchaseInput(input: Partial<PurchaseInput | Purchase>) {
  if (input.division !== undefined && !Object.values(Division).includes(input.division)) {
    throw new BadRequestException("division is invalid")
  }
  if (!input.itemName?.trim()) {
    throw new BadRequestException("itemName is required")
  }

  if (!input.category?.trim()) {
    throw new BadRequestException("category is required")
  }

  if (!Number.isInteger(Number(input.quantity)) || Number(input.quantity) <= 0) {
    throw new BadRequestException("quantity must be greater than 0")
  }

  if (!input.reason?.trim()) {
    throw new BadRequestException("reason is required")
  }

  if (
    input.priority &&
    !Object.values(PurchasePriority).includes(input.priority as PurchasePriority)
  ) {
    throw new BadRequestException("priority is invalid")
  }

  if (isPastDate(input.expectedArrivalDate || undefined)) {
    throw new BadRequestException("Date cannot be in the past")
  }
}

export function getManagerDivision(user: AuthenticatedUser) {
  const division = userDivision(user)

  if (!division || division === Division.Admin) {
    throw new ForbiddenException("manager division is required")
  }

  return division as Division
}

export function assertCanViewPurchase(purchase: Purchase, user: AuthenticatedUser) {
  if (user.role === UserRole.Admin) {
    return
  }

  if (purchase.division !== getManagerDivision(user)) {
    throw new ForbiddenException("purchase is outside your managed division")
  }
}

export function assertCanUpdatePurchase(
  purchase: Purchase,
  input: Partial<PurchaseInput>,
  user: AuthenticatedUser
) {
  assertCanViewPurchase(purchase, user)

  if (
    purchase.status === PurchaseStatus.Received ||
    purchase.status === PurchaseStatus.Cancelled
  ) {
    throw new ForbiddenException(
      `Cannot edit a ${purchase.status.toLowerCase()} purchase`
    )
  }

  if (user.role === UserRole.Admin) {
    assertCoreFieldsUnchangedForInventoryPurchase(purchase, input)
    return
  }

  if (purchase.requestedById !== user.id) {
    throw new ForbiddenException("you can only edit your own purchase request")
  }

  if (purchase.status !== PurchaseStatus.Pending) {
    throw new ForbiddenException(
      "Managers can only edit pending purchase requests"
    )
  }

  const allowedFields = ["quantity", "reason", "priority"]
  const forbiddenFields = Object.keys(input).filter(
    (field) => !allowedFields.includes(field)
  )

  if (forbiddenFields.length > 0) {
    throw new ForbiddenException(
      `Managers cannot update: ${forbiddenFields.join(", ")}`
    )
  }

  assertCoreFieldsUnchangedForInventoryPurchase(purchase, input)
}

function assertCoreFieldsUnchangedForInventoryPurchase(
  purchase: Purchase,
  input: Partial<PurchaseInput>
) {
  if (
    input.sourcePartId !== undefined &&
    input.sourcePartId !== purchase.sourcePartId
  ) {
    throw new ForbiddenException("Purchase source cannot be changed")
  }
  if (
    input.sourceMissingItemRequestId !== undefined &&
    input.sourceMissingItemRequestId !== purchase.sourceMissingItemRequestId
  ) {
    throw new ForbiddenException("Purchase source cannot be changed")
  }

  if (!purchase.sourcePartId) {
    return
  }

  const coreFields: Array<keyof PurchaseInput> = [
    "itemName",
    "category",
    "manufacturer",
    "reference",
  ]
  if (
    coreFields.some(
      (field) =>
        input[field] !== undefined && input[field] !== purchase[field]
    )
  ) {
    throw new ForbiddenException(
      "Inventory-linked purchase identity fields are locked"
    )
  }
}

export function assertPurchaseStatus(
  purchase: Purchase,
  expectedStatus: PurchaseStatus,
  action: string
) {
  if (purchase.status !== expectedStatus) {
    throw new BadRequestException(
      `Cannot ${action} a purchase with status ${purchase.status}`
    )
  }
}

function isPastDate(value?: string) {
  if (!value) {
    return false
  }

  return value < new Date().toISOString().slice(0, 10)
}
