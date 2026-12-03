import { syncLegacyPartFields } from "../parts/legacy-stock-fields"
import { BadRequestException } from "@nestjs/common"
import type { Part } from "../parts/part.entity"

export function releaseTrackedQuantity(
  part: Part,
  field: "reservedQuantity" | "borrowedQuantity",
  quantity: number
) {
  if (part[field] < quantity) {
    throw new BadRequestException(
      `${field} cannot be reduced below zero for this return`
    )
  }

  part[field] -= quantity
}

export function recalculateTotalQuantity(part: Part) {
  part.totalQuantity =
    part.availableQuantity +
    part.reservedQuantity +
    part.borrowedQuantity +
    part.damagedQuantity
  syncLegacyPartFields(part)
}
