import { syncLegacyPartFields } from "../parts/legacy-stock-fields"
import { BadRequestException, NotFoundException } from "@nestjs/common"
import { IsNull, type Repository } from "typeorm"
import { assertPartForDivision } from "../../common/division-access"
import { Division } from "../collaborators/collaborator.entity"
import type { Part } from "../parts/part.entity"
import type { Purchase } from "./purchase.entity"

export function validateReceiveRequirements(purchase: Purchase) {
  const missingFields: string[] = []

  if (!purchase.supplierName.trim()) {
    missingFields.push("supplier")
  }
  if (!purchase.supplierContact.trim()) {
    missingFields.push("supplier contact")
  }
  if (Number(purchase.unitPrice) <= 0) {
    missingFields.push("unit price")
  }
  if (Number(purchase.totalPrice) <= 0) {
    missingFields.push("total price")
  }
  if (!purchase.expectedArrivalDate) {
    missingFields.push("arrival date")
  }
  if (Number(purchase.quantity) <= 0) {
    missingFields.push("quantity")
  }
  if (!purchase.reference.trim() && !purchase.itemName.trim()) {
    missingFields.push("reference or item name")
  }

  if (missingFields.length > 0) {
    throw new BadRequestException(
      `Purchase cannot be received. Missing: ${missingFields.join(", ")}`
    )
  }
}

// Persists the receipt using the caller's transaction-scoped parts repository.
export async function receivePurchaseStock(parts: Repository<Part>, purchase: Purchase): Promise<void> {
  const assignedDivision = purchase.division === Division.Admin ? null : purchase.division
  // A reference can exist in several divisions. Never merge stock across owners.
  const existingPart = purchase.sourcePartId
    ? await parts.findOne({ where: { id: purchase.sourcePartId } })
    : purchase.reference
      ? await parts.findOne({
          where: { reference: purchase.reference, assignedDivision: assignedDivision ?? IsNull() },
        })
      : null
  if (purchase.sourcePartId && !existingPart) throw new NotFoundException("Source inventory part no longer exists")
  if (existingPart) assertPartForDivision(existingPart, purchase.division)

  if (existingPart) {
    existingPart.totalQuantity += purchase.quantity
    existingPart.availableQuantity += purchase.quantity
    syncLegacyPartFields(existingPart)
    await parts.save(existingPart)
  } else {
    await parts.save(
      parts.create({
        name: purchase.itemName,
        category: purchase.category,
        assignedDivision,
        manufacturer: purchase.manufacturer,
        reference: purchase.reference || "",
        totalQuantity: purchase.quantity,
        availableQuantity: purchase.quantity,
        reservedQuantity: 0,
        borrowedQuantity: 0,
        damagedQuantity: 0,
        quantity: purchase.quantity,
        location: "Receiving Area",
        description: purchase.reason,
        stockAllocationNote: "",
        status: "Available",
      })
    )
  }
}
