import type { Part } from "./part.entity"

export function syncLegacyPartFields(part: Part) {
  part.quantity = part.availableQuantity
  part.status = part.availableQuantity > 0 ? "Available" : "Not Available"
}
