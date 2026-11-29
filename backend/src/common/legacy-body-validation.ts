import { ArgumentMetadata, BadRequestException, PipeTransform } from "@nestjs/common"

/** Narrow validation for legacy JSON endpoints. Office DTOs keep their own rules. */
export class LegacyBodyValidationPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata) {
    if (metadata.type !== "body") return value
    if (value === undefined) return {}
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new BadRequestException("Request body must be an object")
    const body = value as Record<string, unknown>
    const texts = new Set(["name", "email", "password", "category", "manufacturer", "reference", "location", "description", "stockAllocationNote", "reason", "managerComment", "returnComment", "returnManagerComment", "comment", "adminComment", "verificationComment", "supplierName", "supplierContact", "contactPerson", "phone", "website", "country", "notes", "role", "division", "group", "priority"])
    const dates = new Set(["expectedReturnDate", "startDate", "endDate", "dueDate", "usageDate", "neededDate", "expectedArrivalDate"])
    for (const [key, item] of Object.entries(body)) {
      if (item == null) continue
      if (key === "imageData" && typeof item !== "string") throw new BadRequestException("imageData must be a string")
      if (texts.has(key) && (typeof item !== "string" || item.length > (key === "password" ? 1000 : 10000))) throw new BadRequestException(`${key} must be a bounded string`)
      if ((key === "id" || key.endsWith("Id")) && (!Number.isInteger(item) || Number(item) < 1)) throw new BadRequestException(`${key} must be a positive integer`)
      if ((key === "quantity" || key.endsWith("Quantity") || key === "quantityNeeded") && (typeof item !== "number" || !Number.isInteger(item) || item < 0)) throw new BadRequestException(`${key} must be a nonnegative integer`)
      if (dates.has(key) && item !== "" && (typeof item !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item) || !Number.isFinite(Date.parse(item + "T00:00:00Z")) || new Date(item + "T00:00:00Z").toISOString().slice(0,10) !== item)) throw new BadRequestException(`${key} must be a valid calendar date`)
    }
    return body
  }
}
