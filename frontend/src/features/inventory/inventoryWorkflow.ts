import type { Part } from "./inventoryTypes"

export const sharedDivisionLabel = "All Divisions (Shared)"

export const emptyPart: Part = {
  id: 0,
  name: "",
  category: "",
  assignedDivision: null,
  manufacturer: "",
  reference: "",
  quantity: 1,
  totalQuantity: 1,
  availableQuantity: 1,
  reservedQuantity: 0,
  borrowedQuantity: 0,
  damagedQuantity: 0,
  location: "",
  description: "",
  imageData: "",
  stockAllocationNote: "",
  status: "",
}

export function getInventoryStatus(part: Part, lowStockThreshold: number) {
  if (part.availableQuantity <= 0) {
    return "Not Available"
  }
  if (part.availableQuantity <= lowStockThreshold) {
    return "Low Stock"
  }
  return part.status || "Available"
}

export function getApiErrorMessage(error: unknown, fallback: string) {
  if (
    typeof error === "object" &&
    error !== null &&
    "response" in error &&
    typeof (error as { response?: unknown }).response === "object" &&
    (error as { response?: unknown }).response !== null
  ) {
    const status = (error as { response?: { status?: number } }).response?.status
    if (status === 413) {
      return `${fallback} (${status})`
    }
    const data = (
      error as {
        response?: { data?: { message?: string | string[]; error?: string } }
      }
    ).response?.data
    if (Array.isArray(data?.message)) {
      return data.message.join(", ")
    }
    if (data?.message) {
      return data.message
    }
    if (data?.error) {
      return data.error
    }
  }

  return fallback
}
